import { and, asc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";

import { type CoverImage, coverOf, imageOf } from "@/lib/catalog/cover";
import type { Locale } from "@/lib/i18n/config";
import { pickTranslation } from "@/lib/i18n/pick-translation";
import { PAGE_ROW_MAX } from "@/lib/page/content";
import type { Currency } from "@/lib/utils/format";
import type { DatabaseClient } from "@/server/db";
import {
  collection,
  collectionProduct,
  collectionTranslation,
  product,
  productImage,
} from "@/server/db/schema";
import { loadCards } from "@/server/services/catalog";

interface StoreScope {
  storeId: number;
}

/**
 * How many other lists a list's page suggests at its end, under "Seguí
 * recorriendo" (FER-096, Lucas, 2026-11-30): six fill a computer's row and
 * a half, and a phone pages through them.
 */
export const OTHER_COLLECTIONS_MAX = 6;

// A snapshot: the list, its articles and the lists it suggests from the
// same commit, so a list saved meanwhile never shows its old articles under
// its new name. Only on the top-level client, as `getPageContent`'s.
const SNAPSHOT = {
  accessMode: "read only",
  isolationLevel: "repeatable read",
} as const;

/**
 * Whether the list holds an article the storefront shows, a published one
 * of its own store: a list with none is suggested nowhere and told to no
 * search engine, as a category with none (FER-079), since a link to an
 * empty page tells a visitor nothing.
 */
function holdsPublishedArticle(): SQL {
  return sql`exists (select 1 from ${collectionProduct} inner join ${product} on ${eq(product.id, collectionProduct.productId)} where ${and(
    eq(collectionProduct.collectionId, collection.id),
    eq(product.storeId, collection.storeId),
    eq(product.status, "published")
  )})`;
}

/** A list's words in one language, as its page reads them. */
interface CollectionWords {
  collectionId: number;
  coverAlt: string | null;
  description: string | null;
  locale: Locale;
  name: string;
  seoDescription: string | null;
  seoTitle: string | null;
}

/**
 * The intro text in `locale`, else in the language that has one, with the
 * language it is in: it falls back on its own, as a promotion's lead does
 * (FER-093), so an English name over no English intro still shows the
 * Spanish one, marked so.
 */
function introIn(
  words: readonly Pick<CollectionWords, "description" | "locale">[],
  locale: Locale
): { lang: Locale; text: string } | null {
  const written = words.filter((row) => row.description !== null);
  const found =
    written.find((row) => row.locale === locale) ?? written[0] ?? null;

  return found?.description
    ? { lang: found.locale, text: found.description }
    : null;
}

/** A suggested list's picture: its phone cover, its cover, or a photo. */
function pictureOf(
  row: {
    coverHeight: number | null;
    coverPhoneHeight: number | null;
    coverPhoneUrl: string | null;
    coverPhoneWidth: number | null;
    coverUrl: string | null;
    coverWidth: number | null;
  },
  photo: CoverImage | null
): CoverImage | null {
  // The card's tile is square, as the phone's cover is: the computer's
  // wide one is cropped to its middle when there is no phone one.
  return (
    imageOf(row.coverPhoneUrl, row.coverPhoneWidth, row.coverPhoneHeight) ??
    imageOf(row.coverUrl, row.coverWidth, row.coverHeight) ??
    photo
  );
}

/**
 * The store's published list at `slug` (FER-096), as its page shows it, or
 * `null`: a draft has no page. Its name in `locale`, else in Spanish, with
 * the language it is in (`lang`), and the texts for search engines and the
 * cover's words of that same row; its intro text in `locale` else in the
 * other language (`introIn`); its cover; its published articles as the
 * catalog's cards, in the list's order, sold-out ones included and marked by
 * the promotions running on `today` (FER-092); and up to
 * `OTHER_COLLECTIONS_MAX` other published lists of the store that hold a
 * published article, in the lists' order, each with its name and its
 * picture: its cover (the phone's first, square as the card), else the
 * first photo of its articles, in its order.
 */
export async function getCollectionPage(
  db: DatabaseClient,
  {
    currencyCode,
    locale,
    slug,
    storeId,
    today,
  }: StoreScope & {
    currencyCode: Currency;
    locale: Locale;
    slug: string;
    /** The business day in the store's time zone (`businessDay()`). */
    today: string;
  }
) {
  return await db.transaction(async (tx) => {
    const [found] = await tx
      .select({
        coverHeight: collection.coverHeight,
        coverPhoneHeight: collection.coverPhoneHeight,
        coverPhoneUrl: collection.coverPhoneUrl,
        coverPhoneWidth: collection.coverPhoneWidth,
        coverUrl: collection.coverUrl,
        coverWidth: collection.coverWidth,
        id: collection.id,
        slug: collection.slug,
      })
      .from(collection)
      .where(
        and(
          eq(collection.storeId, storeId),
          eq(collection.slug, slug),
          eq(collection.isPublished, true)
        )
      );

    if (!found) {
      return null;
    }

    const articleIds = await publishedArticleIds(tx, {
      collectionIds: [found.id],
      storeId,
    });
    const others = await tx
      .select({
        coverHeight: collection.coverHeight,
        coverPhoneHeight: collection.coverPhoneHeight,
        coverPhoneUrl: collection.coverPhoneUrl,
        coverPhoneWidth: collection.coverPhoneWidth,
        coverUrl: collection.coverUrl,
        coverWidth: collection.coverWidth,
        id: collection.id,
        slug: collection.slug,
      })
      .from(collection)
      .where(
        and(
          eq(collection.storeId, storeId),
          eq(collection.isPublished, true),
          ne(collection.id, found.id),
          holdsPublishedArticle()
        )
      )
      .orderBy(asc(collection.position), asc(collection.id))
      .limit(OTHER_COLLECTIONS_MAX);
    const words: CollectionWords[] = await tx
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
      .where(
        inArray(collectionTranslation.collectionId, [
          found.id,
          ...others.map((row) => row.id),
        ])
      );
    const wordsOf = (id: number) =>
      words.filter((row) => row.collectionId === id);
    const photos = await firstPhotos(
      tx,
      storeId,
      // Only those whose card would show one: any other's goes unused.
      others.filter((row) => pictureOf(row, null) === null).map((row) => row.id)
    );
    const own = wordsOf(found.id);
    const text = pickTranslation(own, locale);
    const name = text?.name ?? "";

    return {
      articles: await loadCards(tx, {
        currencyCode,
        ids: articleIds.get(found.id) ?? [],
        locale,
        storeId,
        today,
      }),
      cover: coverOf(
        {
          computer: imageOf(
            found.coverUrl,
            found.coverWidth,
            found.coverHeight
          ),
          phone: imageOf(
            found.coverPhoneUrl,
            found.coverPhoneWidth,
            found.coverPhoneHeight
          ),
        },
        text?.coverAlt ?? null,
        name
      ),
      description: introIn(own, locale),
      id: found.id,
      lang: text?.locale ?? locale,
      name,
      others: others.map((row) => {
        const other = pickTranslation(wordsOf(row.id), locale);

        return {
          id: row.id,
          image: pictureOf(row, photos.get(row.id) ?? null),
          lang: other?.locale ?? locale,
          name: other?.name ?? "",
          slug: row.slug,
        };
      }),
      seoDescription: text?.seoDescription ?? null,
      seoTitle: text?.seoTitle ?? null,
      slug: found.slug,
    };
  }, SNAPSHOT);
}

/**
 * The published articles each of these lists shows, in its order (FER-095):
 * what its page (FER-096) and its row on another page (FER-097) hold. One
 * statement for all of them; a list with none has no entry.
 */
async function publishedArticleIds(
  db: DatabaseClient,
  { collectionIds, storeId }: StoreScope & { collectionIds: readonly number[] }
): Promise<Map<number, number[]>> {
  const rows = await db
    .select({
      collectionId: collectionProduct.collectionId,
      id: product.id,
    })
    .from(collectionProduct)
    .innerJoin(product, eq(product.id, collectionProduct.productId))
    .where(
      and(
        inArray(collectionProduct.collectionId, collectionIds),
        eq(product.storeId, storeId),
        eq(product.status, "published")
      )
    )
    .orderBy(
      asc(collectionProduct.collectionId),
      asc(collectionProduct.position)
    );
  const byCollection = new Map<number, number[]>();

  for (const row of rows) {
    byCollection.set(row.collectionId, [
      ...(byCollection.get(row.collectionId) ?? []),
      row.id,
    ]);
  }

  return byCollection;
}

/**
 * The published lists among `collectionIds` as a page shows each in a row
 * (FER-097): its name in `locale`, else in Spanish, with the language it is
 * in; its own page; and its first published articles in its order, as many
 * as a category's row holds. A draft is not there: its row shows nothing.
 */
export async function listCollectionRows(
  db: DatabaseClient,
  {
    collectionIds,
    locale,
    storeId,
  }: StoreScope & { collectionIds: readonly number[]; locale: Locale }
) {
  if (collectionIds.length === 0) {
    return [];
  }

  const rows = await db.query.collection.findMany({
    columns: { id: true, slug: true },
    where: and(
      eq(collection.storeId, storeId),
      eq(collection.isPublished, true),
      inArray(collection.id, [...collectionIds])
    ),
    with: { translations: { columns: { locale: true, name: true } } },
  });

  if (rows.length === 0) {
    return [];
  }

  const articleIds = await publishedArticleIds(db, {
    collectionIds: rows.map((row) => row.id),
    storeId,
  });

  return rows.map((row) => {
    const words = pickTranslation(row.translations, locale);

    return {
      articleIds: (articleIds.get(row.id) ?? []).slice(0, PAGE_ROW_MAX),
      id: row.id,
      lang: words?.locale ?? locale,
      name: words?.name ?? "",
      path: `/${row.slug}`,
    };
  });
}

/**
 * The first photo of each list's published articles, in the list's order
 * (an article's first by its place, the id breaking ties), for the lists
 * with no cover of their own to show: one statement for all of them.
 */
async function firstPhotos(
  tx: DatabaseClient,
  storeId: number,
  collectionIds: readonly number[]
): Promise<Map<number, CoverImage>> {
  if (collectionIds.length === 0) {
    return new Map();
  }

  const rows = await tx
    .selectDistinctOn([collectionProduct.collectionId], {
      collectionId: collectionProduct.collectionId,
      height: productImage.height,
      url: productImage.url,
      width: productImage.width,
    })
    .from(collectionProduct)
    .innerJoin(product, eq(product.id, collectionProduct.productId))
    .innerJoin(productImage, eq(productImage.productId, product.id))
    .where(
      and(
        inArray(collectionProduct.collectionId, collectionIds),
        eq(product.storeId, storeId),
        eq(product.status, "published")
      )
    )
    .orderBy(
      asc(collectionProduct.collectionId),
      asc(collectionProduct.position),
      asc(productImage.position),
      asc(productImage.id)
    );

  return new Map(
    rows.map((row) => [
      row.collectionId,
      { height: row.height, url: row.url, width: row.width },
    ])
  );
}

export type CollectionPage = NonNullable<
  Awaited<ReturnType<typeof getCollectionPage>>
>;

/**
 * The store's published lists that hold a published article (FER-096), for
 * the sitemap and `llms.txt`, in the lists' order: each one's name in
 * `locale` (Spanish when it has none there), with the language it is in
 * (`lang`), its page's address, when that page last changed, the later of
 * its row's and its words' changes, and what it is as its page says it
 * (`collectionLead`): its intro, and its description for search engines, of
 * the name's row.
 */
export async function listIndexableCollections(
  db: DatabaseClient,
  { locale, storeId }: StoreScope & { locale: Locale }
) {
  const rows = await db
    .select({
      id: collection.id,
      slug: collection.slug,
      updatedAt: collection.updatedAt,
    })
    .from(collection)
    .where(
      and(
        eq(collection.storeId, storeId),
        eq(collection.isPublished, true),
        holdsPublishedArticle()
      )
    )
    .orderBy(asc(collection.position), asc(collection.id));

  if (rows.length === 0) {
    return [];
  }

  const words = await db
    .select({
      collectionId: collectionTranslation.collectionId,
      description: collectionTranslation.description,
      locale: collectionTranslation.locale,
      name: collectionTranslation.name,
      seoDescription: collectionTranslation.seoDescription,
      updatedAt: collectionTranslation.updatedAt,
    })
    .from(collectionTranslation)
    .where(
      inArray(
        collectionTranslation.collectionId,
        rows.map((row) => row.id)
      )
    );

  return rows.map(({ id, slug, updatedAt }) => {
    const own = words.filter((row) => row.collectionId === id);
    const text = pickTranslation(own, locale);

    return {
      description: introIn(own, locale),
      lang: text?.locale ?? locale,
      name: text?.name ?? slug,
      path: `/${slug}`,
      seoDescription: text?.seoDescription ?? null,
      updatedAt: new Date(
        Math.max(
          updatedAt.getTime(),
          ...own.map((row) => row.updatedAt.getTime())
        )
      ),
    };
  });
}
