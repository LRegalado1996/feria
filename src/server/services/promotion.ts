import { ORPCError } from "@orpc/server";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { isOwnBlobUrl } from "@/lib/blob/paths";
import { type CoverImage, imageOf } from "@/lib/catalog/cover";
import type { Locale } from "@/lib/i18n/config";
import {
  type CreatePromotionValues,
  promotionState,
  type UpdatePromotionValues,
} from "@/lib/schemas/promotion";
import { firstFreeSlug, slugify } from "@/lib/utils/slugify";
import type { DatabaseClient } from "@/server/db";
import {
  category,
  product,
  productImage,
  productTranslation,
  promotion,
  promotionProduct,
  promotionTranslation,
  store,
} from "@/server/db/schema";
import type { BlobStore } from "@/server/services/upload";

/** What names a promotion whose Spanish name has nothing readable in it. */
const PROMOTION_SLUG_FALLBACK = "promo";

interface StoreScope {
  storeId: number;
}

function notFound() {
  return new ORPCError("NOT_FOUND", { message: "Promotion not found" });
}

/**
 * The store's promotion lock: whoever picks a promotion's address holds
 * it, so two admins naming two promotions alike never both read the
 * address as free and collide on the unique index instead.
 */
async function lockStorePromotions(tx: DatabaseClient, storeId: number) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`promotion:${storeId}`}))`
  );
}

/** A promotion's texts in one language, as its forms read them. */
interface PromotionTexts {
  coverAlt: string | null;
  description: string | null;
  name: string;
  terms: string | null;
}

/** The store's promotions' texts, by promotion and language. */
async function readTexts(db: DatabaseClient, promotionIds: readonly number[]) {
  const rows =
    promotionIds.length === 0
      ? []
      : await db
          .select({
            coverAlt: promotionTranslation.coverAlt,
            description: promotionTranslation.description,
            locale: promotionTranslation.locale,
            name: promotionTranslation.name,
            promotionId: promotionTranslation.promotionId,
            terms: promotionTranslation.terms,
          })
          .from(promotionTranslation)
          .where(inArray(promotionTranslation.promotionId, promotionIds));

  function textOf(promotionId: number, locale: Locale): PromotionTexts | null {
    return (
      rows.find(
        (row) => row.promotionId === promotionId && row.locale === locale
      ) ?? null
    );
  }

  return textOf;
}

/** The store's currency, which every price of its articles is in. */
async function storeCurrency(db: DatabaseClient, storeId: number) {
  const [found] = await db
    .select({ currencyCode: store.currencyCode })
    .from(store)
    .where(eq(store.id, storeId));

  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Store not found" });
  }

  return found.currencyCode;
}

/**
 * The store's promotions, newest first, each with its names (English `null`
 * when it has none), its rule, its switch and days, where it stands on
 * `today` (the store's business day) and how many articles it holds, and
 * the currency their prices are in: what the admin's list shows (FER-090).
 */
export async function listPromotions(
  db: DatabaseClient,
  { storeId, today }: StoreScope & { today: string }
) {
  // One statement, so the counts and the list come from the same snapshot.
  const rows = await db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      endsOn: promotion.endsOn,
      id: promotion.id,
      isActive: promotion.isActive,
      kind: promotion.kind,
      productCount: count(promotionProduct.id),
      slug: promotion.slug,
      startsOn: promotion.startsOn,
    })
    .from(promotion)
    .leftJoin(promotionProduct, eq(promotionProduct.promotionId, promotion.id))
    .where(eq(promotion.storeId, storeId))
    .groupBy(promotion.id)
    .orderBy(desc(promotion.id));
  const textOf = await readTexts(
    db,
    rows.map((row) => row.id)
  );

  return {
    currencyCode: await storeCurrency(db, storeId),
    promotions: rows.map((row) => ({
      ...row,
      nameEn: textOf(row.id, "en")?.name ?? null,
      nameEs: textOf(row.id, "es")?.name ?? "",
      state: promotionState(row, today),
    })),
  };
}

/** One of the store's articles, as a promotion's editor offers it. */
export interface PromotionCandidate {
  productId: number;
  status: "draft" | "published";
  /** `null` when the article has no English row. */
  titleEn: string | null;
  titleEs: string;
}

/** One article of a promotion, as its editor lists it. */
export interface PromotionArticle extends PromotionCandidate {
  categoryId: number | null;
  /** The article's first photo, for the eye. */
  image: CoverImage | null;
  isAvailable: boolean;
  priceAmount: number | null;
}

/**
 * Every article of the store, by its Spanish title (the id breaking ties),
 * with both titles and what a promotion's editor warns about: a draft, a
 * sold-out article, a price.
 */
async function readStoreArticles(db: DatabaseClient, storeId: number) {
  const rows = await db
    .select({
      categoryId: product.categoryId,
      isAvailable: product.isAvailable,
      priceAmount: product.priceAmount,
      productId: product.id,
      status: product.status,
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
    .where(eq(product.storeId, storeId))
    .orderBy(asc(productTranslation.title), asc(product.id));
  const english =
    rows.length === 0
      ? []
      : await db
          .select({
            productId: productTranslation.productId,
            title: productTranslation.title,
          })
          .from(productTranslation)
          .where(
            and(
              eq(productTranslation.locale, "en"),
              inArray(
                productTranslation.productId,
                rows.map((row) => row.productId)
              )
            )
          );

  const englishOf = new Map(
    english.map((title) => [title.productId, title.title])
  );

  return rows.map((row) => ({
    ...row,
    titleEn: englishOf.get(row.productId) ?? null,
    titleEs: row.titleEs ?? "",
  }));
}

/**
 * A promotion's articles, each with its first photo, and the rest of the
 * store's, which its editor offers to add, both by Spanish title.
 */
async function readPromotionArticles(
  db: DatabaseClient,
  { promotionId, storeId }: StoreScope & { promotionId: number }
): Promise<{ articles: PromotionArticle[]; candidates: PromotionCandidate[] }> {
  const members = await db
    .select({ productId: promotionProduct.productId })
    .from(promotionProduct)
    .where(eq(promotionProduct.promotionId, promotionId));
  const memberIds = new Set(members.map((row) => row.productId));
  const storeArticles = await readStoreArticles(db, storeId);
  const images =
    memberIds.size === 0
      ? []
      : await db
          .select({
            height: productImage.height,
            productId: productImage.productId,
            url: productImage.url,
            width: productImage.width,
          })
          .from(productImage)
          .where(inArray(productImage.productId, [...memberIds]))
          .orderBy(asc(productImage.position), asc(productImage.id));

  // Each article's first photo, in the read's order (position, then id).
  const firstImage = new Map<number, (typeof images)[number]>();

  for (const image of images) {
    if (!firstImage.has(image.productId)) {
      firstImage.set(image.productId, image);
    }
  }

  return {
    articles: storeArticles
      .filter((article) => memberIds.has(article.productId))
      .map((article) => {
        const first = firstImage.get(article.productId);

        return {
          ...article,
          image: first ? imageOf(first.url, first.width, first.height) : null,
        };
      }),
    candidates: storeArticles
      .filter((article) => !memberIds.has(article.productId))
      .map(({ productId, status, titleEn, titleEs }) => ({
        productId,
        status,
        titleEn,
        titleEs,
      })),
  };
}

/**
 * One of the store's promotions, whole, for its editor (FER-090): its rule,
 * switch, days and address, where it stands on `today`, its texts in both
 * languages, its cover, its articles and the store's others it can add,
 * and the currency its prices are in. Another store's id, or one that is
 * gone, is NOT_FOUND.
 */
export async function getPromotion(
  db: DatabaseClient,
  { id, storeId, today }: StoreScope & { id: number; today: string }
) {
  // One snapshot: the rule, the texts and the articles from the same
  // moment, or an edit committing between two reads would show its new
  // name beside the old rule, which the editor's next save would send back.
  return await db.transaction(
    async (tx) => await readPromotion(tx, { id, storeId, today }),
    { accessMode: "read only", isolationLevel: "repeatable read" }
  );
}

/** `getPromotion`'s reads, inside its snapshot. */
async function readPromotion(
  db: DatabaseClient,
  { id, storeId, today }: StoreScope & { id: number; today: string }
) {
  const [found] = await db
    .select()
    .from(promotion)
    .where(and(eq(promotion.id, id), eq(promotion.storeId, storeId)));

  if (!found) {
    throw notFound();
  }

  const textOf = await readTexts(db, [found.id]);
  const es = textOf(found.id, "es");
  const en = textOf(found.id, "en");

  return {
    ...(await readPromotionArticles(db, { promotionId: found.id, storeId })),
    bundlePriceAmount: found.bundlePriceAmount,
    bundleQuantity: found.bundleQuantity,
    cover: {
      computer: imageOf(found.coverUrl, found.coverWidth, found.coverHeight),
      phone: imageOf(
        found.coverPhoneUrl,
        found.coverPhoneWidth,
        found.coverPhoneHeight
      ),
    },
    coverAltEn: en?.coverAlt ?? null,
    coverAltEs: es?.coverAlt ?? null,
    currencyCode: await storeCurrency(db, storeId),
    descriptionEn: en?.description ?? null,
    descriptionEs: es?.description ?? null,
    endsOn: found.endsOn,
    id: found.id,
    isActive: found.isActive,
    kind: found.kind,
    markColor: found.markColor,
    markTextColor: found.markTextColor,
    nameEn: en?.name ?? null,
    nameEs: es?.name ?? "",
    slug: found.slug,
    startsOn: found.startsOn,
    state: promotionState(found, today),
    termsEn: en?.terms ?? null,
    termsEs: es?.terms ?? null,
  };
}

/**
 * Writes a promotion's texts: Spanish always, English while it has a name
 * (dropping its row once the name is cleared, its other texts with it).
 */
async function writeTexts(
  tx: DatabaseClient,
  promotionId: number,
  texts: { en: PromotionTexts | null; es: PromotionTexts }
) {
  const rows = [
    { ...texts.es, locale: "es" as const, promotionId },
    ...(texts.en ? [{ ...texts.en, locale: "en" as const, promotionId }] : []),
  ];

  await tx
    .insert(promotionTranslation)
    .values(rows)
    .onConflictDoUpdate({
      set: {
        coverAlt: sql`excluded."coverAlt"`,
        description: sql`excluded."description"`,
        name: sql`excluded."name"`,
        terms: sql`excluded."terms"`,
        updatedAt: sql`excluded."updatedAt"`,
      },
      target: [promotionTranslation.promotionId, promotionTranslation.locale],
    });

  if (!texts.en) {
    await tx
      .delete(promotionTranslation)
      .where(
        and(
          eq(promotionTranslation.promotionId, promotionId),
          eq(promotionTranslation.locale, "en")
        )
      );
  }
}

/** The addresses the store's promotions hold, but `excludeId`'s. */
async function takenSlugs(
  tx: DatabaseClient,
  { excludeId, storeId }: StoreScope & { excludeId: number | null }
) {
  const rows = await tx
    .select({ slug: promotion.slug })
    .from(promotion)
    .where(
      and(
        eq(promotion.storeId, storeId),
        excludeId === null ? undefined : ne(promotion.id, excludeId)
      )
    );

  return new Set(rows.map((row) => row.slug));
}

/**
 * Creates a promotion of the store (FER-090): paused, with no days, no
 * articles and no page texts yet, its address the first free one made from
 * its Spanish name, picked under the store's promotion lock.
 */
export async function createPromotion(
  tx: DatabaseClient,
  { storeId, values }: StoreScope & { values: CreatePromotionValues }
) {
  await lockStorePromotions(tx, storeId);
  const slug = firstFreeSlug(
    slugify(values.nameEs, PROMOTION_SLUG_FALLBACK),
    await takenSlugs(tx, { excludeId: null, storeId })
  );
  const [created] = await tx
    .insert(promotion)
    .values({
      bundlePriceAmount: values.bundlePriceAmount,
      bundleQuantity: values.bundleQuantity,
      kind: "bundle_price",
      slug,
      storeId,
    })
    .returning({ id: promotion.id, slug: promotion.slug });

  if (!created) {
    throw new Error("Inserting a promotion returned no row");
  }

  const blank = { coverAlt: null, description: null, terms: null };

  await writeTexts(tx, created.id, {
    en: values.nameEn === null ? null : { ...blank, name: values.nameEn },
    es: { ...blank, name: values.nameEs },
  });

  return created;
}

type CoverImageValue = UpdatePromotionValues["cover"];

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
  { cover, coverPhone }: Pick<UpdatePromotionValues, "cover" | "coverPhone">,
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
 * Saves a promotion's whole edit (FER-090): names, rule, address (free
 * among the store's promotions, checked under their lock: CONFLICT when
 * taken), switch, days, page texts and cover. A new cover image must be an
 * upload of this deployment for covers. Answers the addresses the
 * promotion no longer shows, for the caller to delete once this commits.
 */
export async function updatePromotion(
  tx: DatabaseClient,
  {
    blobStore,
    storeId,
    values,
  }: StoreScope & { blobStore: BlobStore | null; values: UpdatePromotionValues }
) {
  await lockStorePromotions(tx, storeId);
  const [found] = await tx
    .select({
      coverPhoneUrl: promotion.coverPhoneUrl,
      coverUrl: promotion.coverUrl,
      id: promotion.id,
      slug: promotion.slug,
    })
    .from(promotion)
    .where(and(eq(promotion.id, values.id), eq(promotion.storeId, storeId)))
    // Another save or a delete waits; an add holding the promotion (FOR
    // KEY SHARE) does not, unless the save gives it a new address, which
    // the address's unique index makes a key update.
    .for("no key update");

  if (!found) {
    throw notFound();
  }

  if (
    values.slug !== found.slug &&
    (await takenSlugs(tx, { excludeId: found.id, storeId })).has(values.slug)
  ) {
    throw new ORPCError("CONFLICT", {
      message: "Another promotion has that address",
    });
  }

  const cover = resolveCover(found, values, blobStore);

  await tx
    .update(promotion)
    .set({
      bundlePriceAmount: values.bundlePriceAmount,
      bundleQuantity: values.bundleQuantity,
      endsOn: values.endsOn,
      isActive: values.isActive,
      // Each left out by a tab older than it: the stored color stays.
      ...(values.markColor === undefined
        ? {}
        : { markColor: values.markColor }),
      ...(values.markTextColor === undefined
        ? {}
        : { markTextColor: values.markTextColor }),
      slug: values.slug,
      startsOn: values.startsOn,
      ...cover.columns,
    })
    .where(and(eq(promotion.id, found.id), eq(promotion.storeId, storeId)));
  await writeTexts(tx, found.id, {
    en:
      values.nameEn === null
        ? null
        : {
            coverAlt: values.coverAltEn,
            description: values.descriptionEn,
            name: values.nameEn,
            terms: values.termsEn,
          },
    es: {
      coverAlt: values.coverAltEs,
      description: values.descriptionEs,
      name: values.nameEs,
      terms: values.termsEs,
    },
  });

  return {
    discardedImageUrls: cover.discarded,
    id: found.id,
    slug: values.slug,
  };
}

/**
 * Deletes a promotion, its texts and its list of articles with it; the
 * orders it priced keep what they were charged. Answers its cover's
 * addresses, for the caller to delete once this commits.
 */
export async function deletePromotion(
  tx: DatabaseClient,
  { id, storeId }: StoreScope & { id: number }
) {
  const [deleted] = await tx
    .delete(promotion)
    .where(and(eq(promotion.id, id), eq(promotion.storeId, storeId)))
    .returning({
      coverPhoneUrl: promotion.coverPhoneUrl,
      coverUrl: promotion.coverUrl,
      id: promotion.id,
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
 * The promotion `id` of the store, held against its deletion until the
 * write that adds to it commits (FOR KEY SHARE: the edits of its own
 * columns go on): a promotion deleted first is NOT_FOUND, not a foreign
 * key's failure.
 */
async function holdPromotion(
  tx: DatabaseClient,
  { id, storeId }: StoreScope & { id: number }
) {
  const [found] = await tx
    .select({ id: promotion.id })
    .from(promotion)
    .where(and(eq(promotion.id, id), eq(promotion.storeId, storeId)))
    .for("key share");

  if (!found) {
    throw notFound();
  }

  return found;
}

/**
 * Pairs articles with promotions in one statement, skipping the pairs that
 * exist already. Answers how many were new.
 */
async function insertPairs(
  tx: DatabaseClient,
  pairs: readonly { productId: number; promotionId: number }[]
) {
  if (pairs.length === 0) {
    return 0;
  }

  const added = await tx
    .insert(promotionProduct)
    .values([...pairs])
    .onConflictDoNothing({
      target: [promotionProduct.promotionId, promotionProduct.productId],
    })
    .returning({ id: promotionProduct.id });

  return added.length;
}

/**
 * Adds articles of the store to a promotion (FER-090). The promotion is
 * held first, then the articles, in id order, as every writer pairing the
 * two does, so two never wait on each other; an id that is not one of the
 * store's articles is NOT_FOUND, and nothing is added. Answers how many
 * were new to it.
 */
export async function addPromotionProducts(
  tx: DatabaseClient,
  {
    id,
    productIds,
    storeId,
  }: StoreScope & { id: number; productIds: readonly number[] }
) {
  const found = await holdPromotion(tx, { id, storeId });
  const articles = await tx
    .select({ id: product.id })
    .from(product)
    .where(and(eq(product.storeId, storeId), inArray(product.id, productIds)))
    .orderBy(asc(product.id))
    .for("key share");

  if (articles.length !== new Set(productIds).size) {
    throw new ORPCError("NOT_FOUND", { message: "Article not found" });
  }

  return {
    added: await insertPairs(
      tx,
      articles.map((article) => ({
        productId: article.id,
        promotionId: found.id,
      }))
    ),
  };
}

/**
 * Adds to a promotion every article a category of the store holds now,
 * drafts included (the shortcut Lucas asked for, 2026-11-26): a group's
 * are those of its categories. An article added to the category later does
 * not join by itself. A category of another store, or one that is gone, is
 * NOT_FOUND. Answers how many were new to the promotion.
 */
export async function addPromotionCategory(
  tx: DatabaseClient,
  { categoryId, id, storeId }: StoreScope & { categoryId: number; id: number }
) {
  const found = await holdPromotion(tx, { id, storeId });
  const [held] = await tx
    .select({ id: category.id })
    .from(category)
    .where(and(eq(category.id, categoryId), eq(category.storeId, storeId)))
    .for("key share");

  if (!held) {
    throw new ORPCError("NOT_FOUND", { message: "Category not found" });
  }

  const articles = await tx
    .select({ id: product.id })
    .from(product)
    .innerJoin(category, eq(category.id, product.categoryId))
    .where(
      and(
        eq(product.storeId, storeId),
        or(eq(category.id, held.id), eq(category.parentId, held.id))
      )
    )
    .orderBy(asc(product.id))
    .for("key share", { of: product });

  return {
    added: await insertPairs(
      tx,
      articles.map((article) => ({
        productId: article.id,
        promotionId: found.id,
      }))
    ),
  };
}

/**
 * Takes an article out of a promotion; one it does not hold, or a
 * promotion of another store, is NOT_FOUND.
 */
export async function removePromotionProduct(
  tx: DatabaseClient,
  { id, productId, storeId }: StoreScope & { id: number; productId: number }
) {
  const found = await holdPromotion(tx, { id, storeId });
  const [removed] = await tx
    .delete(promotionProduct)
    .where(
      and(
        eq(promotionProduct.promotionId, found.id),
        eq(promotionProduct.productId, productId),
        // The article too is the store's, in the statement that uses it.
        sql`${promotionProduct.productId} in (select ${product.id} from ${product} where ${product.storeId} = ${storeId})`
      )
    )
    .returning({ productId: promotionProduct.productId });

  if (!removed) {
    throw new ORPCError("NOT_FOUND", {
      message: "The promotion does not hold that article",
    });
  }

  return { id: found.id, productId: removed.productId };
}

/**
 * Every promotion of the store, newest first, for an article's form
 * (FER-090): its names, rule and where it stands on `today`, and whether
 * the article is in it, with the currency their prices are in. An article
 * of another store, or one that is gone, is NOT_FOUND.
 */
export async function listArticlePromotions(
  db: DatabaseClient,
  {
    productId,
    storeId,
    today,
  }: StoreScope & { productId: number; today: string }
) {
  const [article] = await db
    .select({ id: product.id })
    .from(product)
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)));

  if (!article) {
    throw new ORPCError("NOT_FOUND", { message: "Article not found" });
  }

  const rows = await db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      endsOn: promotion.endsOn,
      id: promotion.id,
      includedId: promotionProduct.id,
      isActive: promotion.isActive,
      kind: promotion.kind,
      startsOn: promotion.startsOn,
    })
    .from(promotion)
    .leftJoin(
      promotionProduct,
      and(
        eq(promotionProduct.promotionId, promotion.id),
        eq(promotionProduct.productId, article.id)
      )
    )
    .where(eq(promotion.storeId, storeId))
    .orderBy(desc(promotion.id));
  const textOf = await readTexts(
    db,
    rows.map((row) => row.id)
  );

  return {
    currencyCode: await storeCurrency(db, storeId),
    promotions: rows.map(({ includedId, ...row }) => ({
      ...row,
      included: includedId !== null,
      nameEn: textOf(row.id, "en")?.name ?? null,
      nameEs: textOf(row.id, "es")?.name ?? "",
      state: promotionState(row, today),
    })),
  };
}

/**
 * Puts an article in exactly the promotions named, from its form (FER-090):
 * the ones named are added, every other promotion of the store lets it go.
 * The promotions are held first, in id order, then the article, as
 * `addPromotionProducts` holds them; a promotion or an article that is not
 * the store's is NOT_FOUND, and nothing changes. The article is held
 * `FOR NO KEY UPDATE`, which two of these take only one at a time: the
 * second reads what the first wrote, so two tabs saving two sets leave the
 * last one, never both merged. Pairing writers hold it `FOR KEY SHARE`,
 * which that lock lets through.
 */
export async function setArticlePromotions(
  tx: DatabaseClient,
  {
    productId,
    promotionIds,
    storeId,
  }: StoreScope & { productId: number; promotionIds: readonly number[] }
) {
  const held =
    promotionIds.length === 0
      ? []
      : await tx
          .select({ id: promotion.id })
          .from(promotion)
          .where(
            and(
              eq(promotion.storeId, storeId),
              inArray(promotion.id, promotionIds)
            )
          )
          .orderBy(asc(promotion.id))
          .for("key share");

  if (held.length !== new Set(promotionIds).size) {
    throw notFound();
  }

  const [article] = await tx
    .select({ id: product.id })
    .from(product)
    .where(and(eq(product.id, productId), eq(product.storeId, storeId)))
    .for("no key update");

  if (!article) {
    throw new ORPCError("NOT_FOUND", { message: "Article not found" });
  }

  const keep = held.map((row) => row.id);

  // Every row of the article is with a promotion of its own store (only
  // the store's are ever paired with it), so the others are all of them
  // but the ones kept.
  await tx
    .delete(promotionProduct)
    .where(
      and(
        eq(promotionProduct.productId, article.id),
        keep.length === 0
          ? undefined
          : notInArray(promotionProduct.promotionId, keep)
      )
    );

  await insertPairs(
    tx,
    keep.map((promotionId) => ({ productId: article.id, promotionId }))
  );

  return { productId: article.id, promotionIds: keep };
}

/** A promotion that runs on `today`: switched on, between its days. */
export function runsOn(today: string) {
  return and(
    eq(promotion.isActive, true),
    or(isNull(promotion.startsOn), lte(promotion.startsOn, today)),
    or(isNull(promotion.endsOn), gte(promotion.endsOn, today))
  );
}

/**
 * The store's promotions that run on `today` (the business day in the
 * store's time zone) and hold any of `productIds` (FER-091): each with its
 * rule, its address, its name in `locale` (Spanish when it has none) and
 * which of those articles it holds, in id order. With `lock`, each is held
 * `FOR SHARE` until the caller's transaction ends, so an order is priced
 * by rules no edit changes before it is written, and which articles each
 * holds is read again once they are held.
 */
export async function findRunningPromotions(
  db: DatabaseClient,
  {
    lock = false,
    locale,
    productIds,
    storeId,
    today,
  }: StoreScope & {
    lock?: boolean;
    locale: Locale;
    productIds: readonly number[];
    today: string;
  }
) {
  const members =
    productIds.length === 0
      ? []
      : await db
          .select({
            productId: promotionProduct.productId,
            promotionId: promotionProduct.promotionId,
          })
          .from(promotionProduct)
          .innerJoin(promotion, eq(promotion.id, promotionProduct.promotionId))
          .where(
            and(
              eq(promotion.storeId, storeId),
              inArray(promotionProduct.productId, productIds),
              runsOn(today)
            )
          );
  const ids = [...new Set(members.map((member) => member.promotionId))];

  if (ids.length === 0) {
    return [];
  }

  const query = db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      id: promotion.id,
      kind: promotion.kind,
      slug: promotion.slug,
    })
    .from(promotion)
    // Read again under the lock: an edit committed meanwhile is the one that
    // counts, and one that stopped it running leaves it out.
    .where(and(inArray(promotion.id, ids), runsOn(today)))
    .orderBy(asc(promotion.id));
  const rows = lock ? await query.for("share") : await query;
  // Under the lock, which of the articles each holds is read again: read
  // only before it, an edit committing between the two reads would pair
  // the articles it took out with the rule it saved. The rules cannot
  // change now until the order is written; an article added or taken out
  // meanwhile counts as this read finds it.
  const held =
    lock && rows.length > 0
      ? await db
          .select({
            productId: promotionProduct.productId,
            promotionId: promotionProduct.promotionId,
          })
          .from(promotionProduct)
          .where(
            and(
              inArray(
                promotionProduct.promotionId,
                rows.map((row) => row.id)
              ),
              inArray(promotionProduct.productId, productIds)
            )
          )
      : members;
  const textOf = await readTexts(
    db,
    rows.map((row) => row.id)
  );

  return rows.flatMap((row) => {
    const articles = held
      .filter((member) => member.promotionId === row.id)
      .map((member) => member.productId);

    // Only the combo kind runs today; another would be priced its own way.
    // One that holds none of the articles any more prices nothing.
    return row.kind === "bundle_price" &&
      row.bundleQuantity !== null &&
      row.bundlePriceAmount !== null &&
      articles.length > 0
      ? [
          {
            bundlePriceAmount: row.bundlePriceAmount,
            bundleQuantity: row.bundleQuantity,
            id: row.id,
            kind: row.kind,
            name: (
              textOf(row.id, locale) ??
              textOf(row.id, "es") ?? { name: "" }
            ).name,
            productIds: articles,
            slug: row.slug,
          },
        ]
      : [];
  });
}

export type RunningPromotion = Awaited<
  ReturnType<typeof findRunningPromotions>
>[number];

/**
 * What an article's card and page show of a promotion it is in (FER-092):
 * its rule, and its address to lead to its page.
 */
export type PromotionMark = Pick<
  RunningPromotion,
  "bundlePriceAmount" | "bundleQuantity" | "slug"
> & {
  /** The mark's fill and its words' color, chosen in its editor. */
  markColor: string;
  markTextColor: string;
};

/** Whether `mark` leaves each of its articles cheaper than `kept` does. */
function cheaperPerArticle(mark: PromotionMark, kept: PromotionMark): boolean {
  // Price over quantity, cross-multiplied: no fraction is ever rounded.
  return (
    mark.bundlePriceAmount * kept.bundleQuantity <
    kept.bundlePriceAmount * mark.bundleQuantity
  );
}

/**
 * The mark each of `productIds` shows (FER-092), by article: of the
 * store's promotions running on `today` (the business day in the store's
 * time zone) that hold it, the one that leaves each of its articles
 * cheapest, its price over its quantity, the oldest on a tie. An article in
 * none has no entry.
 */
export async function findPromotionMarks(
  db: DatabaseClient,
  {
    productIds,
    storeId,
    today,
  }: StoreScope & { productIds: readonly number[]; today: string }
): Promise<Map<number, PromotionMark>> {
  const marks = new Map<number, PromotionMark>();

  if (productIds.length === 0) {
    return marks;
  }

  const rows = await db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      markColor: promotion.markColor,
      markTextColor: promotion.markTextColor,
      productId: promotionProduct.productId,
      slug: promotion.slug,
    })
    .from(promotionProduct)
    .innerJoin(promotion, eq(promotion.id, promotionProduct.promotionId))
    .where(
      and(
        eq(promotion.storeId, storeId),
        inArray(promotionProduct.productId, productIds),
        // Only the combo kind runs today; another would mark its own way.
        eq(promotion.kind, "bundle_price"),
        runsOn(today)
      )
    )
    // The oldest first, so it keeps a tie.
    .orderBy(asc(promotion.id));

  for (const row of rows) {
    // Set on every combo row (`promotion_bundle_price_rule`).
    if (row.bundleQuantity !== null && row.bundlePriceAmount !== null) {
      const mark = {
        bundlePriceAmount: row.bundlePriceAmount,
        bundleQuantity: row.bundleQuantity,
        markColor: row.markColor,
        markTextColor: row.markTextColor,
        slug: row.slug,
      };
      const kept = marks.get(row.productId);

      if (!kept || cheaperPerArticle(mark, kept)) {
        marks.set(row.productId, mark);
      }
    }
  }

  return marks;
}
