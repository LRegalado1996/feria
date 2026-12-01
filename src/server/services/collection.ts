import { ORPCError } from "@orpc/server";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { isOwnBlobUrl } from "@/lib/blob/paths";
import { type CoverImage, imageOf } from "@/lib/catalog/cover";
import type { Locale } from "@/lib/i18n/config";
import {
  COLLECTION_ARTICLE_NOT_FOUND,
  COLLECTION_NOT_FOUND,
  COLLECTION_PRODUCTS_MAX,
  type CreateCollectionValues,
  type UpdateCollectionValues,
} from "@/lib/schemas/collection";
import { firstFreeSlug, slugify } from "@/lib/utils/slugify";
import type { DatabaseClient } from "@/server/db";
import {
  collection,
  collectionProduct,
  collectionTranslation,
  product,
  productImage,
  productTranslation,
} from "@/server/db/schema";
import {
  assertAddressFree,
  takenAddresses,
} from "@/server/services/address-space";
import { lockStoreCategories } from "@/server/services/category";
import type { BlobStore } from "@/server/services/upload";

/** What names a list whose Spanish name has nothing readable in it. */
const COLLECTION_SLUG_FALLBACK = "lista";

interface StoreScope {
  storeId: number;
}

function notFound() {
  return new ORPCError("NOT_FOUND", { message: COLLECTION_NOT_FOUND });
}

/**
 * Every write to a store's lists takes this lock first, held to the end of
 * its transaction: the lists' order (a new list's place, a reorder that
 * names every list once) and each list's save are decided by one writer at
 * a time. A write that sets an address takes the categories' lock after it
 * (`lockStoreCategories`), the one the store's address space is decided
 * under; nothing takes the two the other way round, so they never wait on
 * each other.
 */
async function lockStoreCollections(tx: DatabaseClient, storeId: number) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`collection:${storeId}`}))`
  );
}

/** A list's words in one language, as its forms read them. */
interface CollectionTexts {
  coverAlt: string | null;
  description: string | null;
  name: string;
  seoDescription: string | null;
  seoTitle: string | null;
}

/** No words in a language: how a list without that language's row reads. */
const NO_TEXTS = {
  coverAlt: null,
  description: null,
  name: null,
  seoDescription: null,
  seoTitle: null,
} as const;

/** The lists' words, by list and language. */
async function readTexts(db: DatabaseClient, collectionIds: readonly number[]) {
  const rows =
    collectionIds.length === 0
      ? []
      : await db
          .select({
            collectionId: collectionTranslation.collectionId,
            coverAlt: collectionTranslation.coverAlt,
            description: collectionTranslation.description,
            locale: collectionTranslation.locale,
            name: collectionTranslation.name,
            seoDescription: collectionTranslation.seoDescription,
            seoTitle: collectionTranslation.seoTitle,
          })
          .from(collectionTranslation)
          .where(inArray(collectionTranslation.collectionId, collectionIds));

  function textOf(
    collectionId: number,
    locale: Locale
  ): CollectionTexts | null {
    return (
      rows.find(
        (row) => row.collectionId === collectionId && row.locale === locale
      ) ?? null
    );
  }

  return textOf;
}

/**
 * The store's lists in the admin's order (FER-095), each with its address,
 * its names (English `null` when it has none), whether it is published and
 * how many articles it holds: what the admin's list shows.
 */
export async function listCollections(
  db: DatabaseClient,
  { storeId }: StoreScope
) {
  // One statement, so the counts and the list come from the same snapshot.
  const rows = await db
    .select({
      id: collection.id,
      isPublished: collection.isPublished,
      position: collection.position,
      productCount: count(collectionProduct.id),
      slug: collection.slug,
    })
    .from(collection)
    .leftJoin(
      collectionProduct,
      eq(collectionProduct.collectionId, collection.id)
    )
    .where(eq(collection.storeId, storeId))
    .groupBy(collection.id)
    .orderBy(asc(collection.position), asc(collection.id));
  const textOf = await readTexts(
    db,
    rows.map((row) => row.id)
  );

  return rows.map((row) => ({
    ...row,
    nameEn: textOf(row.id, "en")?.name ?? null,
    nameEs: textOf(row.id, "es")?.name ?? "",
  }));
}

export type StoreCollection = Awaited<
  ReturnType<typeof listCollections>
>[number];

/** One of the store's articles, as a list's editor shows and offers it. */
export interface CollectionArticle {
  /** The article's first photo, for the eye. */
  image: CoverImage | null;
  isAvailable: boolean;
  productId: number;
  status: "draft" | "published";
  /** `null` when the article has no English row. */
  titleEn: string | null;
  titleEs: string;
}

// The English row of the same article, beside the Spanish one.
const englishTitle = alias(productTranslation, "english_title");

/**
 * Every article of the store, by its Spanish title (the id breaking ties),
 * with both titles, its first photo and what a list's editor warns about
 * (a draft, a sold-out article): the ones a list may hold.
 */
async function readCatalog(
  db: DatabaseClient,
  storeId: number
): Promise<CollectionArticle[]> {
  const rows = await db
    .select({
      isAvailable: product.isAvailable,
      productId: product.id,
      status: product.status,
      titleEn: englishTitle.title,
      titleEs: productTranslation.title,
    })
    .from(product)
    .leftJoin(
      productTranslation,
      and(
        eq(productTranslation.productId, product.id),
        eq(productTranslation.locale, "es")
      )
    )
    .leftJoin(
      englishTitle,
      and(eq(englishTitle.productId, product.id), eq(englishTitle.locale, "en"))
    )
    .where(eq(product.storeId, storeId))
    .orderBy(asc(productTranslation.title), asc(product.id));
  // Each article's first photo, by its place (the id breaking ties).
  const images =
    rows.length === 0
      ? []
      : await db
          .selectDistinctOn([productImage.productId], {
            height: productImage.height,
            productId: productImage.productId,
            url: productImage.url,
            width: productImage.width,
          })
          .from(productImage)
          .innerJoin(product, eq(product.id, productImage.productId))
          .where(eq(product.storeId, storeId))
          .orderBy(
            asc(productImage.productId),
            asc(productImage.position),
            asc(productImage.id)
          );
  const firstImage = new Map(
    images.map((image) => [
      image.productId,
      imageOf(image.url, image.width, image.height),
    ])
  );

  return rows.map((row) => ({
    image: firstImage.get(row.productId) ?? null,
    isAvailable: row.isAvailable,
    productId: row.productId,
    status: row.status,
    titleEn: row.titleEn,
    titleEs: row.titleEs ?? "",
  }));
}

/**
 * One of the store's lists, whole, for its editor (FER-095): its address,
 * whether it is published, its texts in both languages, its cover, its
 * articles' ids in its order and every article of the store with what the
 * editor shows of it (`catalog`). Another store's id, or one that is gone,
 * is NOT_FOUND.
 */
export async function getCollection(
  db: DatabaseClient,
  { id, storeId }: StoreScope & { id: number }
) {
  // One snapshot: the list, its texts and its articles from the same
  // moment, or a save committing between two reads would show its new
  // name beside the old articles, which the editor's next save sends back.
  return await db.transaction(
    async (tx) => await readCollection(tx, { id, storeId }),
    { accessMode: "read only", isolationLevel: "repeatable read" }
  );
}

/** `getCollection`'s reads, inside its snapshot. */
async function readCollection(
  db: DatabaseClient,
  { id, storeId }: StoreScope & { id: number }
) {
  const [found] = await db
    .select({
      coverHeight: collection.coverHeight,
      coverPhoneHeight: collection.coverPhoneHeight,
      coverPhoneUrl: collection.coverPhoneUrl,
      coverPhoneWidth: collection.coverPhoneWidth,
      coverUrl: collection.coverUrl,
      coverWidth: collection.coverWidth,
      id: collection.id,
      isPublished: collection.isPublished,
      slug: collection.slug,
    })
    .from(collection)
    .where(and(eq(collection.id, id), eq(collection.storeId, storeId)));

  if (!found) {
    throw notFound();
  }

  const textOf = await readTexts(db, [found.id]);
  const es = textOf(found.id, "es") ?? NO_TEXTS;
  const en = textOf(found.id, "en") ?? NO_TEXTS;
  const members = await db
    .select({ productId: collectionProduct.productId })
    .from(collectionProduct)
    .where(eq(collectionProduct.collectionId, found.id))
    .orderBy(asc(collectionProduct.position));

  return {
    catalog: await readCatalog(db, storeId),
    cover: {
      computer: imageOf(found.coverUrl, found.coverWidth, found.coverHeight),
      phone: imageOf(
        found.coverPhoneUrl,
        found.coverPhoneWidth,
        found.coverPhoneHeight
      ),
    },
    coverAltEn: en.coverAlt,
    coverAltEs: es.coverAlt,
    descriptionEn: en.description,
    descriptionEs: es.description,
    id: found.id,
    isPublished: found.isPublished,
    nameEn: en.name,
    nameEs: es.name ?? "",
    productIds: members.map((member) => member.productId),
    seoDescriptionEn: en.seoDescription,
    seoDescriptionEs: es.seoDescription,
    seoTitleEn: en.seoTitle,
    seoTitleEs: es.seoTitle,
    slug: found.slug,
  };
}

/**
 * Writes a list's words: Spanish always, English while it has a name
 * (dropping its row once the name is cleared, its other texts with it).
 */
async function writeTexts(
  tx: DatabaseClient,
  collectionId: number,
  texts: { en: CollectionTexts | null; es: CollectionTexts }
) {
  const rows = [
    { ...texts.es, collectionId, locale: "es" as const },
    ...(texts.en ? [{ ...texts.en, collectionId, locale: "en" as const }] : []),
  ];

  await tx
    .insert(collectionTranslation)
    .values(rows)
    .onConflictDoUpdate({
      set: {
        coverAlt: sql`excluded."coverAlt"`,
        description: sql`excluded."description"`,
        name: sql`excluded."name"`,
        seoDescription: sql`excluded."seoDescription"`,
        seoTitle: sql`excluded."seoTitle"`,
        updatedAt: sql`excluded."updatedAt"`,
      },
      target: [
        collectionTranslation.collectionId,
        collectionTranslation.locale,
      ],
    });

  if (!texts.en) {
    await tx
      .delete(collectionTranslation)
      .where(
        and(
          eq(collectionTranslation.collectionId, collectionId),
          eq(collectionTranslation.locale, "en")
        )
      );
  }
}

/**
 * Creates a list of the store (FER-095): a draft with no articles, texts
 * or cover, last in the store's lists, its address the first free one made
 * from its Spanish name in the address space it shares with the categories
 * and the pages, picked under the lists' lock and the categories'.
 */
export async function createCollection(
  tx: DatabaseClient,
  { storeId, values }: StoreScope & { values: CreateCollectionValues }
) {
  await lockStoreCollections(tx, storeId);
  await lockStoreCategories(tx, storeId);
  const existing = await tx
    .select({ position: collection.position })
    .from(collection)
    .where(eq(collection.storeId, storeId));
  const slug = firstFreeSlug(
    slugify(values.nameEs, COLLECTION_SLUG_FALLBACK),
    await takenAddresses(tx, { owner: null, storeId })
  );
  // Under the lists' lock, so two creations never take the same place.
  const position = Math.max(-1, ...existing.map((row) => row.position)) + 1;
  const [created] = await tx
    .insert(collection)
    .values({ position, slug, storeId })
    .returning({ id: collection.id, slug: collection.slug });

  if (!created) {
    throw new Error("Inserting a list returned no row");
  }

  const blank = {
    coverAlt: null,
    description: null,
    seoDescription: null,
    seoTitle: null,
  };

  await writeTexts(tx, created.id, {
    en: values.nameEn === null ? null : { ...blank, name: values.nameEn },
    es: { ...blank, name: values.nameEs },
  });

  return created;
}

type CoverImageValue = UpdateCollectionValues["cover"];

/**
 * Where one of the cover's images points after an update: the stored one
 * when it is left out, none when it is removed, else the given one, which
 * must be the one stored or this deployment's upload for covers, so no
 * address from anywhere else is ever saved.
 */
function nextImageUrl(
  image: CoverImageValue,
  storedUrl: string | null,
  blobStore: BlobStore | null
): string | null {
  if (image === undefined || image === null) {
    return image === undefined ? storedUrl : null;
  }

  const uploaded =
    blobStore !== null &&
    isOwnBlobUrl(image.url, { ...blobStore, purpose: "cover" });

  if (image.url !== storedUrl && !uploaded) {
    throw new ORPCError("BAD_REQUEST", {
      message: "A cover image must be one uploaded to this store",
    });
  }

  return image.url;
}

/** An image's three columns, all `null` for none. */
function imageColumns(image: NonNullable<CoverImageValue> | null) {
  return {
    height: image?.height ?? null,
    url: image?.url ?? null,
    width: image?.width ?? null,
  };
}

/**
 * The cover columns an update writes, and the addresses it drops. A phone
 * image needs a computer one, as the table's check says, refused here with
 * a reason instead.
 */
function resolveCover(
  stored: { coverPhoneUrl: string | null; coverUrl: string | null },
  { cover, coverPhone }: Pick<UpdateCollectionValues, "cover" | "coverPhone">,
  blobStore: BlobStore | null
) {
  const computerUrl = nextImageUrl(cover, stored.coverUrl, blobStore);
  const phoneUrl = nextImageUrl(coverPhone, stored.coverPhoneUrl, blobStore);

  if (phoneUrl !== null && computerUrl === null) {
    throw new ORPCError("BAD_REQUEST", {
      message: "A phone cover needs a computer cover",
    });
  }

  const kept = new Set([computerUrl, phoneUrl]);
  const dropped = [stored.coverUrl, stored.coverPhoneUrl].filter(
    (url): url is string => url !== null && !kept.has(url)
  );
  const computer = imageColumns(cover ?? null);
  const phone = imageColumns(coverPhone ?? null);

  return {
    columns: {
      ...(cover === undefined
        ? {}
        : {
            coverHeight: computer.height,
            coverUrl: computer.url,
            coverWidth: computer.width,
          }),
      ...(coverPhone === undefined
        ? {}
        : {
            coverPhoneHeight: phone.height,
            coverPhoneUrl: phone.url,
            coverPhoneWidth: phone.width,
          }),
    },
    discarded: [...new Set(dropped)],
  };
}

/**
 * Saves a list's whole edit (FER-095): its names and texts, its address
 * (free in the store's address space, checked under the categories' lock:
 * CONFLICT when taken), whether it is published, its cover and its
 * articles, in the order given, which replace the ones it held. Every
 * article must be the store's (NOT_FOUND otherwise, and nothing changes),
 * each once, `COLLECTION_PRODUCTS_MAX` at most; a new cover image must be
 * an upload of this deployment for covers. Answers the addresses the list
 * no longer shows, for the caller to delete once this commits.
 */
export async function updateCollection(
  tx: DatabaseClient,
  {
    blobStore,
    storeId,
    values,
  }: StoreScope & {
    blobStore: BlobStore | null;
    values: UpdateCollectionValues;
  }
) {
  // The procedure's schema holds both; a caller that skipped it is refused
  // here, never by a constraint's failure.
  if (
    values.productIds.length > COLLECTION_PRODUCTS_MAX ||
    new Set(values.productIds).size !== values.productIds.length
  ) {
    throw new ORPCError("BAD_REQUEST", {
      message: `Give each article once, ${COLLECTION_PRODUCTS_MAX} at most`,
    });
  }

  await lockStoreCollections(tx, storeId);
  await lockStoreCategories(tx, storeId);
  const [found] = await tx
    .select({
      coverPhoneUrl: collection.coverPhoneUrl,
      coverUrl: collection.coverUrl,
      id: collection.id,
      slug: collection.slug,
    })
    .from(collection)
    .where(and(eq(collection.id, values.id), eq(collection.storeId, storeId)))
    // Held against a deletion until this commits. A page's row of the list
    // (FER-097) holds it FOR KEY SHARE and does not wait, unless the save
    // gives it a new address, which its unique index makes a key update.
    .for("no key update");

  if (!found) {
    throw notFound();
  }

  if (values.slug !== found.slug) {
    await assertAddressFree(tx, {
      owner: { id: found.id, kind: "collection" },
      slug: values.slug,
      storeId,
    });
  }

  const cover = resolveCover(found, values, blobStore);
  // The articles it names, the store's alone, held until this commits (FOR
  // KEY SHARE: only a deletion waits), in id order as every writer holding
  // articles takes them: one deleted meanwhile is NOT_FOUND, never a
  // foreign key's failure.
  const articles =
    values.productIds.length === 0
      ? []
      : await tx
          .select({ id: product.id })
          .from(product)
          .where(
            and(
              eq(product.storeId, storeId),
              inArray(product.id, values.productIds)
            )
          )
          .orderBy(asc(product.id))
          .for("key share");

  if (articles.length !== values.productIds.length) {
    throw new ORPCError("NOT_FOUND", {
      message: COLLECTION_ARTICLE_NOT_FOUND,
    });
  }

  await tx
    .update(collection)
    .set({
      isPublished: values.isPublished,
      slug: values.slug,
      ...cover.columns,
    })
    .where(and(eq(collection.id, found.id), eq(collection.storeId, storeId)));
  await writeTexts(tx, found.id, {
    en:
      values.nameEn === null
        ? null
        : {
            coverAlt: values.coverAltEn,
            description: values.descriptionEn,
            name: values.nameEn,
            seoDescription: values.seoDescriptionEn,
            seoTitle: values.seoTitleEn,
          },
    es: {
      coverAlt: values.coverAltEs,
      description: values.descriptionEs,
      name: values.nameEs,
      seoDescription: values.seoDescriptionEs,
      seoTitle: values.seoTitleEs,
    },
  });
  await tx
    .delete(collectionProduct)
    .where(eq(collectionProduct.collectionId, found.id));

  if (values.productIds.length > 0) {
    await tx.insert(collectionProduct).values(
      values.productIds.map((productId, position) => ({
        collectionId: found.id,
        position,
        productId,
      }))
    );
  }

  return {
    discardedImageUrls: cover.discarded,
    id: found.id,
    slug: values.slug,
  };
}

/**
 * Deletes a list, its words and its articles' places with it; the articles
 * stay. Answers its cover's addresses, for the caller to delete once this
 * commits.
 */
export async function deleteCollection(
  tx: DatabaseClient,
  { id, storeId }: StoreScope & { id: number }
) {
  await lockStoreCollections(tx, storeId);
  const [deleted] = await tx
    .delete(collection)
    .where(and(eq(collection.id, id), eq(collection.storeId, storeId)))
    .returning({
      coverPhoneUrl: collection.coverPhoneUrl,
      coverUrl: collection.coverUrl,
      id: collection.id,
    });

  if (!deleted) {
    throw notFound();
  }

  return {
    discardedImageUrls: [deleted.coverUrl, deleted.coverPhoneUrl].filter(
      (url): url is string => url !== null
    ),
    id: deleted.id,
  };
}

/**
 * Puts the store's lists in the order given, which must name each of them
 * exactly once: a partial list (one another tab added or deleted since) is
 * refused, never applied in part. One UPDATE for all of them, under the
 * lists' lock.
 */
export async function reorderCollections(
  tx: DatabaseClient,
  { ids, storeId }: StoreScope & { ids: readonly number[] }
) {
  await lockStoreCollections(tx, storeId);
  const rows = await tx
    .select({ id: collection.id })
    .from(collection)
    .where(eq(collection.storeId, storeId));
  const own = new Set(rows.map((row) => row.id));

  if (
    ids.length !== own.size ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !own.has(id))
  ) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Give every list of the store, once each",
    });
  }

  const positions = sql.join(
    ids.map((id, index) => sql`when ${id} then ${index}::int`),
    sql` `
  );

  await tx
    .update(collection)
    .set({ position: sql`case ${collection.id} ${positions} end` })
    .where(and(eq(collection.storeId, storeId), inArray(collection.id, ids)));

  return { ids: [...ids] };
}
