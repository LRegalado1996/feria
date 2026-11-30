import { ORPCError } from "@orpc/server";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { coverOf, imageOf } from "@/lib/catalog/cover";
import { categoriesWithArticles } from "@/lib/catalog/navigation";
import { categoryPath } from "@/lib/catalog/paths";
import {
  RELATED_FILL_BELOW,
  RELATED_PICK_MAX,
  RELATED_POOL_SIZE,
} from "@/lib/catalog/related";
import type { Locale } from "@/lib/i18n/config";
import { pickTranslation } from "@/lib/i18n/pick-translation";
import {
  DEFAULT_PRODUCT_SORT,
  type ListProductsValues,
  type ProductCursor,
  type ProductSort,
} from "@/lib/schemas/catalog";
import { FEATURED_MAX } from "@/lib/schemas/page";
import type { Currency } from "@/lib/utils/format";
import type { DatabaseClient } from "@/server/db";
import {
  featuredProduct,
  category,
  product,
  productAttributeValue,
  productImage,
  productTranslation,
  store,
} from "@/server/db/schema";
import {
  findPromotionMarks,
  findRunningPromotions,
} from "@/server/services/promotion";

/** The store a catalog read or write is about, already resolved and trusted. */
interface StoreScope {
  storeId: number;
}

// ── Public reads ─────────────────────────────────────────────────────────

/**
 * A store's categories in their order, each with its name in `locale` (or
 * the language it has), the language it came in, for `lang`, its group
 * (`parentId`, FER-043), its page's address and whether the header lists it
 * (`showInHeader`, FER-051).
 */
export async function listCategories(
  db: DatabaseClient,
  { locale, storeId }: StoreScope & { locale: Locale }
) {
  const rows = await db.query.category.findMany({
    columns: {
      id: true,
      parentId: true,
      position: true,
      showInHeader: true,
      slug: true,
    },
    orderBy: [asc(category.position), asc(category.id)],
    where: eq(category.storeId, storeId),
    with: {
      translations: { columns: { locale: true, name: true } },
    },
  });
  const slugOf = new Map(rows.map((row) => [row.id, row.slug]));

  return rows.map(({ translations, ...row }) => {
    const name = pickTranslation(translations, locale);
    const parentSlug =
      row.parentId === null ? null : (slugOf.get(row.parentId) ?? null);

    return {
      ...row,
      lang: name?.locale ?? locale,
      name: name?.name ?? "",
      path: categoryPath({ parentSlug, slug: row.slug }),
    };
  });
}

export type PublicCategory = Awaited<ReturnType<typeof listCategories>>[number];

/** The ids of the categories that hold a published article themselves. */
async function stockedCategoryIds(
  db: DatabaseClient,
  storeId: number
): Promise<Set<number>> {
  const counts = await countPublishedByCategory(db, { storeId });

  return new Set(counts.map((row) => row.categoryId));
}

/**
 * The categories the storefront lists (FER-079): {@link listCategories}
 * less those with no published article, and less a group whose categories
 * all have none (`categoriesWithArticles`). The header, the phone menu,
 * the footer and the catalog's filter panel read this one; the admin and a
 * page's rows read them all.
 */
export async function listShownCategories(
  db: DatabaseClient,
  scope: StoreScope & { locale: Locale }
) {
  const categories = await listCategories(db, scope);

  return categoriesWithArticles(
    categories,
    await stockedCategoryIds(db, scope.storeId)
  );
}

/**
 * One category's page (FER-043) by its slug, in `locale`: its name, its
 * group's, the categories it holds when it is a group (those with a
 * published article, FER-079), its texts for search engines and its cover;
 * `null` when the store has no such category. `isShown` says whether the
 * storefront lists it: with no published article, in itself or in one of
 * its categories, its page answers a direct visit and nothing links to it.
 */
export async function getCategoryPage(
  db: DatabaseClient,
  { locale, slug, storeId }: StoreScope & { locale: Locale; slug: string }
) {
  const textColumns = {
    columns: {
      coverAlt: true,
      locale: true,
      name: true,
      seoDescription: true,
      seoTitle: true,
    },
  } as const;
  const found = await db.query.category.findFirst({
    columns: {
      coverHeight: true,
      coverPhoneHeight: true,
      coverPhoneUrl: true,
      coverPhoneWidth: true,
      coverUrl: true,
      coverWidth: true,
      id: true,
      slug: true,
    },
    where: and(eq(category.storeId, storeId), eq(category.slug, slug)),
    with: {
      children: {
        columns: { id: true, slug: true },
        orderBy: [asc(category.position), asc(category.id)],
        with: { translations: { columns: { locale: true, name: true } } },
      },
      parent: {
        columns: { slug: true },
        with: { translations: { columns: { locale: true, name: true } } },
      },
      translations: textColumns,
    },
  });

  if (!found) {
    return null;
  }

  const stocked = await stockedCategoryIds(db, storeId);
  const children = found.children.filter((child) => stocked.has(child.id));
  const text = pickTranslation(found.translations, locale);
  const name = text?.name ?? "";
  const parent = found.parent
    ? {
        lang:
          pickTranslation(found.parent.translations, locale)?.locale ?? locale,
        name: pickTranslation(found.parent.translations, locale)?.name ?? "",
        path: categoryPath({ parentSlug: null, slug: found.parent.slug }),
        slug: found.parent.slug,
      }
    : null;

  return {
    children: children.map((child) => {
      const childName = pickTranslation(child.translations, locale);

      return {
        lang: childName?.locale ?? locale,
        name: childName?.name ?? "",
        path: categoryPath({ parentSlug: found.slug, slug: child.slug }),
        slug: child.slug,
      };
    }),
    cover: coverOf(
      {
        computer: imageOf(found.coverUrl, found.coverWidth, found.coverHeight),
        phone: imageOf(
          found.coverPhoneUrl,
          found.coverPhoneWidth,
          found.coverPhoneHeight
        ),
      },
      text?.coverAlt ?? null,
      name
    ),
    id: found.id,
    isShown: stocked.has(found.id) || children.length > 0,
    lang: text?.locale ?? locale,
    name,
    parent,
    path: categoryPath({ parentSlug: parent?.slug ?? null, slug: found.slug }),
    seoDescription: text?.seoDescription ?? null,
    seoTitle: text?.seoTitle ?? null,
    slug: found.slug,
  };
}

/**
 * The cover of the page of all the store's articles (FER-043), held on the
 * store's row, described in `locale` (else the language it has, else by
 * `fallbackAlt`); `null` without one.
 */
export async function getAllArticlesCover(
  db: DatabaseClient,
  {
    fallbackAlt,
    locale,
    storeId,
  }: StoreScope & { fallbackAlt: string; locale: Locale }
) {
  const found = await db.query.store.findFirst({
    columns: {
      catalogCoverHeight: true,
      catalogCoverPhoneHeight: true,
      catalogCoverPhoneUrl: true,
      catalogCoverPhoneWidth: true,
      catalogCoverUrl: true,
      catalogCoverWidth: true,
    },
    where: eq(store.id, storeId),
    with: {
      translations: { columns: { catalogCoverAlt: true, locale: true } },
    },
  });

  if (!found) {
    return null;
  }

  return coverOf(
    {
      computer: imageOf(
        found.catalogCoverUrl,
        found.catalogCoverWidth,
        found.catalogCoverHeight
      ),
      phone: imageOf(
        found.catalogCoverPhoneUrl,
        found.catalogCoverPhoneWidth,
        found.catalogCoverPhoneHeight
      ),
    },
    pickTranslation(found.translations, locale)?.catalogCoverAlt ?? null,
    fallbackAlt
  );
}

export type CategoryPage = NonNullable<
  Awaited<ReturnType<typeof getCategoryPage>>
>;

/**
 * `%`, `_` and the escape itself, taken literally inside an ILIKE. The
 * admin's article search uses it too (`product.ts`).
 */
export function likePattern(search: string): string {
  return `%${search.replaceAll(/[\\%_]/gu, (char) => `\\${char}`)}%`;
}

/**
 * Whether the article's text in `locale` (or its Spanish text, when it has
 * none in `locale`: what the visitor is shown) holds `search` in its title or
 * description, blind to case and accents ("nandu" finds "Ñandú").
 */
function matchesSearch(search: string, locale: Locale): SQL {
  const shown = alias(productTranslation, "shown");
  const own = alias(productTranslation, "own");
  const pattern = likePattern(search);
  // An alias renders as its name only, so each FROM spells out its table.
  const fromShown = sql`${productTranslation} as ${sql.identifier("shown")}`;
  const fromOwn = sql`${productTranslation} as ${sql.identifier("own")}`;

  return sql`exists (select 1 from ${fromShown} where ${and(
    eq(shown.productId, product.id),
    or(
      eq(shown.locale, locale),
      and(
        eq(shown.locale, "es"),
        sql`not exists (select 1 from ${fromOwn} where ${and(eq(own.productId, product.id), eq(own.locale, locale))})`
      )
    ),
    or(
      sql`unaccent(${shown.title}) ilike unaccent(${pattern})`,
      sql`unaccent(${shown.description}) ilike unaccent(${pattern})`
    )
  )})`;
}

/**
 * Whether the article (joined to its category) is in the category at
 * `slug`, or in one of its categories when it is a group (FER-043): a
 * group's page lists everything in it.
 */
function inCategory(slug: string): SQL {
  const group = alias(category, "category_group");
  const fromGroup = sql`${category} as ${sql.identifier("category_group")}`;

  return sql`(${eq(category.slug, slug)} or exists (select 1 from ${fromGroup} where ${and(
    eq(group.id, category.parentId),
    eq(group.storeId, category.storeId),
    eq(group.slug, slug)
  )}))`;
}

/**
 * Whether the article carries one of `valueIds` (FER-033): the values of one
 * filter are alternatives, and each filter adds its own condition. The
 * admin's article list narrows the same way (`product.ts`).
 */
export function carriesOneOf(valueIds: number[]): SQL {
  return sql`exists (select 1 from ${productAttributeValue} where ${and(
    eq(productAttributeValue.productId, product.id),
    inArray(productAttributeValue.attributeValueId, valueIds)
  )})`;
}

/**
 * The store's own order (FER-019, Lucas's choice on 2026-11-25), the
 * catalog's default and every category row's: the home's "Destacados"
 * first, in their order, then every other article in an order shuffled once
 * per business day (`day`, `businessDay()`), the same for every visitor
 * that day; a cursor carries the day it was dealt for, so a list goes on in
 * its own day's order past midnight and never repeats or skips one. A rank
 * per article: a featured one's place (0 up to `FEATURED_MAX` - 1), any
 * other `FEATURED_MAX` plus a hash of its id and the day (up to 2³⁰), so a
 * cursor's key stays a non-negative int4. The id breaks a tie.
 */
export function storeOrderRank(day: string): SQL<number> {
  // Its store's place for it: one row at most (`storeId`, `productId` is unique).
  const featuredPlace = sql`(select ${featuredProduct.position} from ${featuredProduct} where ${featuredProduct.storeId} = ${product.storeId} and ${featuredProduct.productId} = ${product.id})`;
  const shuffled = sql`${FEATURED_MAX}::int + (hashtext(${product.id}::text || ':' || ${day}::text) & 1073741823)`;

  return sql<number>`coalesce(${featuredPlace}, ${shuffled})`;
}

/**
 * The rows after `cursor` in `sort`'s order. A cursor carries the sort that
 * made it and that sort's key; one from another sort is refused, not
 * misread (both price orders share a key, read the other way round).
 */
function afterCursor(
  cursor: ProductCursor,
  sort: ProductSort,
  day: string
): SQL {
  if (cursor.sort === sort) {
    // The store's order: the cursor's `position` carries the rank.
    if (sort === "position" && cursor.position !== undefined) {
      return sql`(${storeOrderRank(day)}, ${product.id}) > (${cursor.position}::int, ${cursor.id}::int)`;
    }

    if (sort === "newest" && cursor.publishedAt !== undefined) {
      return sql`(${product.publishedAt}, ${product.id}) < (${cursor.publishedAt}::timestamptz, ${cursor.id}::int)`;
    }

    if (
      (sort === "price_asc" || sort === "price_desc") &&
      cursor.priceAmount !== undefined
    ) {
      return sort === "price_asc"
        ? sql`(${product.priceAmount}, ${product.id}) > (${cursor.priceAmount}::int, ${cursor.id}::int)`
        : sql`(${product.priceAmount}, ${product.id}) < (${cursor.priceAmount}::int, ${cursor.id}::int)`;
    }
  }

  throw new ORPCError("BAD_REQUEST", {
    message: "That cursor belongs to another sort",
  });
}

/** `sort`'s order, ending in the id so a page never repeats or skips a row. */
function orderOf(sort: ProductSort, day: string) {
  if (sort === "position") {
    return [asc(storeOrderRank(day)), asc(product.id)];
  }

  if (sort === "price_asc") {
    return [asc(product.priceAmount), asc(product.id)];
  }

  if (sort === "price_desc") {
    return [desc(product.priceAmount), desc(product.id)];
  }

  return [desc(product.publishedAt), desc(product.id)];
}

/**
 * The cards of these articles, in the order given: title and alt text in
 * `locale` (or the language they have), the cover (first image by position),
 * the price with the store's currency, and the mark of the store's
 * promotion running on `today` that it is in (FER-092), or `null`.
 */
export async function loadCards(
  db: DatabaseClient,
  {
    currencyCode,
    ids,
    locale,
    storeId,
    today,
  }: StoreScope & {
    currencyCode: Currency;
    ids: number[];
    locale: Locale;
    /** The business day in the store's time zone (`businessDay()`). */
    today: string;
  }
) {
  if (ids.length === 0) {
    return [];
  }

  const rows = await db.query.product.findMany({
    columns: {
      id: true,
      isAvailable: true,
      priceAmount: true,
      publishedAt: true,
      slug: true,
    },
    // Published again here, not only in the list's query: under READ
    // COMMITTED an article unpublished between the two statements would
    // otherwise come back with whatever it was edited into.
    where: and(inArray(product.id, ids), eq(product.status, "published")),
    with: {
      category: { columns: { slug: true } },
      images: {
        columns: { height: true, id: true, url: true, width: true },
        limit: 1,
        orderBy: [asc(productImage.position), asc(productImage.id)],
        with: { translations: { columns: { altText: true, locale: true } } },
      },
      translations: { columns: { locale: true, title: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const marks = await findPromotionMarks(db, {
    productIds: rows.map((row) => row.id),
    storeId,
    today,
  });

  return ids.flatMap((id) => {
    const row = byId.get(id);

    if (!row) {
      return [];
    }

    const title = pickTranslation(row.translations, locale);
    const [cover] = row.images;
    const alt = cover ? pickTranslation(cover.translations, locale) : null;

    return [
      {
        categorySlug: row.category?.slug ?? null,
        cover: cover
          ? {
              alt: alt?.altText ?? title?.title ?? "",
              height: cover.height,
              url: cover.url,
              width: cover.width,
            }
          : null,
        currencyCode,
        id: row.id,
        isAvailable: row.isAvailable,
        lang: title?.locale ?? locale,
        priceAmount: row.priceAmount ?? 0,
        promotion: marks.get(row.id) ?? null,
        slug: row.slug,
        title: title?.title ?? "",
      },
    ];
  });
}

export type ProductCard = Awaited<ReturnType<typeof loadCards>>[number];

/**
 * The cart's articles as the shop has them now (FER-026): the cards of the
 * ones still published in this store, in the order asked; an id of another
 * store, a draft or a deleted article is left out, which the cart shows as
 * gone. Prices are the shop's, never the cart's. Each card names the
 * promotions running on `today` that hold it (FER-091), with their rule,
 * address and name in `locale`, for the cart to price itself as an order
 * will be.
 */
export async function listCartProducts(
  db: DatabaseClient,
  {
    currencyCode,
    ids,
    locale,
    storeId,
    today,
  }: StoreScope & {
    currencyCode: Currency;
    ids: number[];
    locale: Locale;
    today: string;
  }
) {
  const owned = await db
    .select({ id: product.id })
    .from(product)
    .where(
      and(
        eq(product.storeId, storeId),
        eq(product.status, "published"),
        inArray(product.id, ids)
      )
    );
  const ownIds = new Set(owned.map((row) => row.id));
  const cards = await loadCards(db, {
    currencyCode,
    ids: ids.filter((id) => ownIds.has(id)),
    locale,
    storeId,
    today,
  });
  const promotions = await findRunningPromotions(db, {
    locale,
    productIds: cards.map((card) => card.id),
    storeId,
    today,
  });

  return cards.map((card) => ({
    ...card,
    promotions: promotions.flatMap(({ productIds, ...promotion }) =>
      productIds.includes(card.id)
        ? [
            {
              bundlePriceAmount: promotion.bundlePriceAmount,
              bundleQuantity: promotion.bundleQuantity,
              id: promotion.id,
              name: promotion.name,
              slug: promotion.slug,
            },
          ]
        : []
    ),
  }));
}

/**
 * One page of a store's published articles, in the store's own order (the
 * default: `storeOrderRank`, FER-019), newest first or by price, narrowed by
 * category, search and filters. Keyset pagination on the sort's key and the id: a row
 * inserted while the visitor scrolls never shifts the next page.
 */
export async function listPublishedProducts(
  db: DatabaseClient,
  {
    category: categorySlug,
    currencyCode,
    cursor,
    day,
    limit,
    locale,
    q,
    sort = DEFAULT_PRODUCT_SORT,
    storeId,
    valueGroups = [],
  }: StoreScope &
    Omit<ListProductsValues, "filters" | "sort"> & {
      currencyCode: Currency;
      /**
       * Today's business day (`businessDay()`): the store's order is dealt
       * for it, unless the cursor carries the day its list began on.
       */
      day: string;
      sort?: ProductSort;
      /** The filters' value ids, one group per filter (`resolveCatalogFilters`). */
      valueGroups?: number[][];
    }
) {
  // A list goes on in the order of the day it began on.
  const orderDay = cursor?.day ?? day;
  const page = await db
    .select({
      id: product.id,
      position: storeOrderRank(orderDay),
      priceAmount: product.priceAmount,
      publishedAt: product.publishedAt,
    })
    .from(product)
    .leftJoin(
      category,
      and(eq(category.id, product.categoryId), eq(category.storeId, storeId))
    )
    .where(
      and(
        eq(product.storeId, storeId),
        eq(product.status, "published"),
        categorySlug === undefined ? undefined : inCategory(categorySlug),
        q === undefined ? undefined : matchesSearch(q, locale),
        ...valueGroups.map((group) => carriesOneOf(group)),
        cursor === undefined ? undefined : afterCursor(cursor, sort, orderDay)
      )
    )
    .orderBy(...orderOf(sort, orderDay))
    // One row past the page tells whether another page follows.
    .limit(limit + 1);

  const rows = page.slice(0, limit);
  const last = rows.at(-1);
  const items = await loadCards(db, {
    currencyCode,
    ids: rows.map((row) => row.id),
    locale,
    storeId,
    // The marks are today's, whichever day the list's order was dealt for.
    today: day,
  });

  return {
    items,
    nextCursor: page.length > limit ? cursorAt(last, sort, orderDay) : null,
  };
}

/** The cursor after `row` in `sort`'s order, carrying that sort and its key. */
function cursorAt(
  row:
    | {
        id: number;
        position: number;
        priceAmount: number | null;
        publishedAt: Date | null;
      }
    | undefined,
  sort: ProductSort,
  day: string
): ProductCursor | null {
  if (!row) {
    return null;
  }

  if (sort === "position") {
    return { day, id: row.id, position: row.position, sort };
  }

  if (sort === "newest") {
    return row.publishedAt
      ? { id: row.id, publishedAt: row.publishedAt.toISOString(), sort }
      : null;
  }

  // A published article always has a price (the database's check).
  return row.priceAmount === null
    ? null
    : { id: row.id, priceAmount: row.priceAmount, sort };
}

/**
 * One published article of the store by its slug, with every image in order,
 * the texts in `locale` (or Spanish) and the mark of the promotion running
 * on `today` that it is in (FER-092), or NOT_FOUND: a draft and another
 * store's article are as absent as a missing one.
 */
export async function getPublishedProduct(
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
    /** The business day in the store's time zone, for its mark (FER-092). */
    today: string;
  }
) {
  const found = await db.query.product.findFirst({
    columns: {
      categoryId: true,
      id: true,
      isAvailable: true,
      priceAmount: true,
      publishedAt: true,
      slug: true,
    },
    where: and(
      eq(product.storeId, storeId),
      eq(product.slug, slug),
      eq(product.status, "published")
    ),
    with: {
      category: {
        columns: { slug: true },
        with: {
          parent: {
            columns: { slug: true },
            with: { translations: { columns: { locale: true, name: true } } },
          },
          translations: { columns: { locale: true, name: true } },
        },
      },
      images: {
        columns: { height: true, id: true, url: true, width: true },
        orderBy: [asc(productImage.position), asc(productImage.id)],
        with: { translations: { columns: { altText: true, locale: true } } },
      },
      translations: {
        columns: {
          description: true,
          locale: true,
          seoDescription: true,
          seoTitle: true,
          title: true,
        },
      },
    },
  });

  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Article not found" });
  }

  const text = pickTranslation(found.translations, locale);
  const categoryName = found.category
    ? pickTranslation(found.category.translations, locale)
    : null;
  const marks = await findPromotionMarks(db, {
    productIds: [found.id],
    storeId,
    today,
  });

  return {
    category: found.category
      ? articleCategory(found.category, categoryName?.name ?? "", locale)
      : null,
    categoryId: found.categoryId,
    currencyCode,
    description: text?.description ?? "",
    id: found.id,
    images: found.images.map((image) => ({
      alt:
        pickTranslation(image.translations, locale)?.altText ??
        text?.title ??
        "",
      height: image.height,
      id: image.id,
      url: image.url,
      width: image.width,
    })),
    isAvailable: found.isAvailable,
    lang: text?.locale ?? locale,
    priceAmount: found.priceAmount ?? 0,
    promotion: marks.get(found.id) ?? null,
    publishedAt: found.publishedAt,
    seoDescription: text?.seoDescription ?? null,
    seoTitle: text?.seoTitle ?? null,
    slug: found.slug,
    title: text?.title ?? "",
  };
}

export type PublishedProduct = Awaited<ReturnType<typeof getPublishedProduct>>;

/**
 * An article's category as its page shows it: its name, its page's address
 * and the group it is in, for the article's breadcrumb (FER-043).
 */
function articleCategory(
  found: {
    parent: {
      slug: string;
      translations: { locale: Locale; name: string }[];
    } | null;
    slug: string;
  },
  name: string,
  locale: Locale
) {
  const group = found.parent;

  return {
    group: group
      ? {
          name: pickTranslation(group.translations, locale)?.name ?? "",
          path: categoryPath({ parentSlug: null, slug: group.slug }),
        }
      : null,
    name,
    path: categoryPath({ parentSlug: group?.slug ?? null, slug: found.slug }),
    slug: found.slug,
  };
}

/**
 * The id and category of a published article of the store, or NOT_FOUND:
 * what the related list needs, without the article's images and texts.
 */
export async function getPublishedProductRef(
  db: DatabaseClient,
  { slug, storeId }: StoreScope & { slug: string }
) {
  const found = await db.query.product.findFirst({
    columns: { categoryId: true, id: true },
    where: and(
      eq(product.storeId, storeId),
      eq(product.slug, slug),
      eq(product.status, "published")
    ),
  });

  if (!found) {
    throw new ORPCError("NOT_FOUND", { message: "Article not found" });
  }

  return found;
}

/**
 * Other published articles of the same category, newest first, without the
 * article itself. An article without a category has none.
 */
export async function listRelatedProducts(
  db: DatabaseClient,
  {
    categoryId,
    currencyCode,
    limit,
    locale,
    productId,
    storeId,
    today,
  }: StoreScope & {
    categoryId: number | null;
    currencyCode: Currency;
    limit: number;
    locale: Locale;
    productId: number;
    /** The business day in the store's time zone, for the marks (FER-092). */
    today: string;
  }
) {
  if (categoryId === null) {
    return [];
  }

  const rows = await db
    .select({ id: product.id })
    .from(product)
    .where(
      and(
        eq(product.storeId, storeId),
        eq(product.categoryId, categoryId),
        eq(product.status, "published"),
        ne(product.id, productId)
      )
    )
    .orderBy(desc(product.publishedAt), desc(product.id))
    .limit(limit);

  return await loadCards(db, {
    currencyCode,
    ids: rows.map((row) => row.id),
    locale,
    storeId,
    today,
  });
}

/**
 * What the article's page picks its suggestions from (FER-039,
 * `src/lib/catalog/related.ts`): up to `RELATED_POOL_SIZE` other published
 * articles of its category, newest first, and, only when the category has
 * fewer than `RELATED_FILL_BELOW` of them, up to as many from the rest of
 * the store (outside the category, or in none). The article is never in it.
 */
export async function listRelatedPool(
  db: DatabaseClient,
  {
    categoryId,
    currencyCode,
    locale,
    productId,
    storeId,
    today,
  }: StoreScope & {
    categoryId: number | null;
    currencyCode: Currency;
    locale: Locale;
    productId: number;
    /** The business day in the store's time zone, for the marks (FER-092). */
    today: string;
  }
) {
  const others = and(
    eq(product.storeId, storeId),
    eq(product.status, "published"),
    ne(product.id, productId)
  );
  const idsWhere = async (where: SQL | undefined) =>
    (
      await db
        .select({ id: product.id })
        .from(product)
        .where(where)
        .orderBy(desc(product.publishedAt), desc(product.id))
        .limit(RELATED_POOL_SIZE)
    ).map((row) => row.id);

  const sameIds =
    categoryId === null
      ? []
      : await idsWhere(and(others, eq(product.categoryId, categoryId)));
  const restIds =
    sameIds.length >= RELATED_FILL_BELOW
      ? []
      : await idsWhere(
          categoryId === null
            ? others
            : and(
                others,
                or(
                  isNull(product.categoryId),
                  ne(product.categoryId, categoryId)
                )
              )
        );
  const inCategory = new Set(sameIds);
  const cards = await loadCards(db, {
    currencyCode,
    // An article moved out of the category between the two reads is in
    // both: it stays where the first one found it, once.
    ids: [...sameIds, ...restIds.filter((id) => !inCategory.has(id))],
    locale,
    storeId,
    today,
  });

  return {
    others: cards.filter((card) => !inCategory.has(card.id)),
    same: cards.filter((card) => inCategory.has(card.id)),
  };
}

export type RelatedPoolCards = Awaited<ReturnType<typeof listRelatedPool>>;

/**
 * How many published articles each category holds directly, for the order
 * page's row (FER-051), which picks one of them at random per visit. A
 * category with none is left out.
 */
export async function countPublishedByCategory(
  db: DatabaseClient,
  { storeId }: StoreScope
) {
  const rows = await db
    .select({
      categoryId: product.categoryId,
      count: sql<number>`count(*)::int`,
    })
    .from(product)
    .where(
      and(
        eq(product.storeId, storeId),
        eq(product.status, "published"),
        isNotNull(product.categoryId)
      )
    )
    .groupBy(product.categoryId)
    .orderBy(asc(product.categoryId));

  return rows.flatMap(({ categoryId, count }) =>
    categoryId === null ? [] : [{ categoryId, count }]
  );
}

/**
 * A category's newest published articles as cards, at most
 * `RELATED_PICK_MAX`: the order page's row (FER-051).
 */
export async function listCategoryArticles(
  db: DatabaseClient,
  {
    categoryId,
    currencyCode,
    locale,
    storeId,
    today,
  }: StoreScope & {
    categoryId: number;
    currencyCode: Currency;
    locale: Locale;
    /** The business day in the store's time zone, for the marks (FER-092). */
    today: string;
  }
) {
  const ids = (
    await db
      .select({ id: product.id })
      .from(product)
      .where(
        and(
          eq(product.storeId, storeId),
          eq(product.status, "published"),
          eq(product.categoryId, categoryId)
        )
      )
      .orderBy(desc(product.publishedAt), desc(product.id))
      .limit(RELATED_PICK_MAX)
  ).map((row) => row.id);

  return await loadCards(db, { currencyCode, ids, locale, storeId, today });
}
