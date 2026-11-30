import { sql } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";

import { FEATURED_MAX } from "@/lib/schemas/page";
import { promotion } from "@/server/db/schema";
import type * as Catalog from "@/server/services/catalog";
import { createMockDatabase } from "@/server/test/context";
import { renderOrderBy, renderQuery } from "@/server/test/render-sql";

import {
  listPromotionSuggestions,
  PROMOTION_SUGGESTIONS_MAX,
} from "./promotion-suggestions";

// The cards are `catalog.test.ts`'s: here, which articles are asked for and
// what is done with the answer. The store's order stays the real one: its
// SQL is what reaches the query.
const { loadCards } = vi.hoisted(() => ({
  loadCards: vi.fn(
    async (_db: unknown, { ids }: { ids: number[] }) =>
      await Promise.resolve(ids.map((id) => makeCard(id)))
  ),
}));

vi.mock("@/server/services/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof Catalog>()),
  loadCards,
}));

const STORE_ID = 3;
const TODAY = "2026-12-05";

const RUNNING_SQL =
  '("promotion"."storeId" = $1 and "promotion"."id" in ($2, $3) and "promotion"."kind" = $4 and ("promotion"."isActive" = $5 and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $6) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $7)))';
const CATEGORIES_SQL =
  '("product"."storeId" = $1 and "product"."id" in ($2, $3) and "product"."categoryId" is not null)';

/** The store's order (FER-019), its two parameters numbered from `first`. */
function storeOrderSql(first: number) {
  return (
    'coalesce((select "featured_product"."position" from "featured_product" ' +
    'where "featured_product"."storeId" = "product"."storeId" and "featured_product"."productId" = "product"."id"), ' +
    `$${String(first)}::int + (hashtext("product"."id"::text || ':' || $${String(first + 1)}::text) & 1073741823))`
  );
}

/**
 * Promotions 8 and 9's articles that can be bought and are not in the
 * cart (4 and 5), numbered in each promotion's own row: those of the cart's
 * `categories` (that many parameters) first, then the store's order, then
 * the id.
 */
function rankedSql(categories: number) {
  const named = Array.from(
    { length: categories },
    (_, index) => `$${String(index + 1)}`
  );
  const byCategory =
    categories === 0
      ? ""
      : `case when "product"."categoryId" in (${named.join(", ")}) then 0 else 1 end, `;
  const at = (offset: number) => `$${String(categories + 3 + offset)}`;

  return (
    `(select "product"."id", row_number() over (partition by "promotion_product"."promotionId" order by ${byCategory}${storeOrderSql(categories + 1)} asc, "product"."id" asc) as "place", "promotion_product"."promotionId" ` +
    'from "promotion_product" inner join "product" on "product"."id" = "promotion_product"."productId" ' +
    `where ("promotion_product"."promotionId" in (${at(0)}, ${at(1)}) and "product"."storeId" = ${at(2)} and "product"."status" = ${at(3)} and "product"."isAvailable" = ${at(4)} and "product"."id" not in (${at(5)}, ${at(6)}))) "ranked"`
  );
}

/** What the articles' read is bound to after the order's parameters. */
const RANKED_PARAMS = [8, 9, STORE_ID, "published", true, 4, 5];

function makeCard(id: number, overrides: Record<string, unknown> = {}) {
  return {
    categorySlug: "anillos",
    cover: null,
    currencyCode: "UYU",
    id,
    isAvailable: true,
    lang: "es",
    priceAmount: 25_000,
    promotion: null,
    slug: `articulo-${String(id)}`,
    title: `Artículo ${String(id)}`,
    ...overrides,
  };
}

/**
 * The mock database answering the running promotions, the cart's
 * categories, and every promotion's articles (`members`), each in its
 * promotion's order.
 */
function setup({
  categories = [{ categoryId: 11 }],
  members = [
    { id: 20, promotionId: 8 },
    { id: 21, promotionId: 8 },
    { id: 30, promotionId: 9 },
  ],
  running = [{ id: 8 }, { id: 9 }],
}: {
  categories?: { categoryId: number | null }[];
  members?: { id: number; promotionId: number }[];
  running?: { id: number }[];
} = {}) {
  const db = createMockDatabase();
  // The promotions' read and the articles' read end at their `orderBy`, in
  // that order.
  db.$["select.orderBy"]
    .mockResolvedValueOnce(running)
    .mockResolvedValueOnce(members);
  // The cart's categories are the one read that ends at its `where`.
  db.$["select.where"].mockImplementation(
    async (where: unknown) =>
      await Promise.resolve(
        renderQuery(where).sql === CATEGORIES_SQL ? categories : []
      )
  );

  return {
    db,
    list: async () =>
      await listPromotionSuggestions(db as never, {
        cartIds: [4, 5],
        currencyCode: "UYU",
        locale: "es",
        promotionIds: [8, 9],
        storeId: STORE_ID,
        today: TODAY,
      }),
    /** The articles' read, where it numbers each promotion's row. */
    ranked: () => renderQuery(sql`${db.$["select.from"].mock.calls[2]?.[0]}`),
  };
}

describe("listPromotionSuggestions", () => {
  test("suggests, for each promotion running today, up to six of its articles as cards, read at once for every promotion: those that can be bought and are not in the cart", async () => {
    const { db, list, ranked } = setup();

    await expect(list()).resolves.toEqual([
      { articles: [makeCard(20), makeCard(21)], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
    // The store's promotions among those asked, running on its day.
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, 8, 9, "bundle_price", true, TODAY, TODAY],
      sql: RUNNING_SQL,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"promotion"."id" asc'
    );
    // The categories of the cart's own articles in the store.
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [STORE_ID, 4, 5],
      sql: CATEGORIES_SQL,
    });
    // Every running promotion's published, available articles outside the
    // cart in one read, each numbered in its own promotion's row...
    expect(ranked()).toEqual({
      params: [11, FEATURED_MAX, TODAY, ...RANKED_PARAMS],
      sql: rankedSql(1),
    });
    // ...of which the first six of each, promotion by promotion.
    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [PROMOTION_SUGGESTIONS_MAX],
      sql: '"place" <= $1',
    });
    expect(PROMOTION_SUGGESTIONS_MAX).toBe(6);
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[1])).toBe(
      '"ranked"."promotionId" asc, "place" asc'
    );
    // Their cards, read once and marked for the day.
    expect(loadCards.mock.calls).toEqual([
      [
        db,
        {
          currencyCode: "UYU",
          ids: [20, 21, 30],
          locale: "es",
          storeId: STORE_ID,
          today: TODAY,
        },
      ],
    ]);
  });

  test("puts the articles of the cart's categories first, each named once, then the rest, each part in the store's order of the day", async () => {
    // Two articles of the cart in category 11, one in 12.
    const { list, ranked } = setup({
      categories: [{ categoryId: 11 }, { categoryId: 11 }, { categoryId: 12 }],
    });

    await list();

    expect(ranked()).toEqual({
      params: [11, 12, FEATURED_MAX, TODAY, ...RANKED_PARAMS],
      sql: rankedSql(2),
    });
  });

  test("a cart whose articles are in no category orders the promotion's by the store's order alone", async () => {
    const { list, ranked } = setup({ categories: [{ categoryId: null }] });

    await list();

    expect(ranked()).toEqual({
      params: [FEATURED_MAX, TODAY, ...RANKED_PARAMS],
      sql: rankedSql(0),
    });
  });

  test("an article in two of the promotions is read once, and offered in both rows", async () => {
    const { list } = setup({
      members: [
        { id: 20, promotionId: 8 },
        { id: 20, promotionId: 9 },
      ],
    });

    await expect(list()).resolves.toEqual([
      { articles: [makeCard(20)], promotionId: 8 },
      { articles: [makeCard(20)], promotionId: 9 },
    ]);
    expect(loadCards.mock.calls.map(([, input]) => input.ids)).toEqual([[20]]);
  });

  test("an article sold out between the two reads is not offered", async () => {
    const { list } = setup();
    loadCards.mockResolvedValueOnce([
      makeCard(20, { isAvailable: false }),
      makeCard(21),
      makeCard(30),
    ]);

    await expect(list()).resolves.toEqual([
      { articles: [makeCard(21)], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
  });

  test("an article unpublished between the two reads, which the cards leave out, is not offered", async () => {
    const { list } = setup();
    loadCards.mockResolvedValueOnce([makeCard(21), makeCard(30)]);

    await expect(list()).resolves.toEqual([
      { articles: [makeCard(21)], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
  });

  test("a promotion with nothing left to suggest answers no articles", async () => {
    const { list } = setup({ members: [{ id: 30, promotionId: 9 }] });

    await expect(list()).resolves.toEqual([
      { articles: [], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
  });

  test("with none of them running, answers none and asks nothing more", async () => {
    const { db, list } = setup({ running: [] });

    await expect(list()).resolves.toEqual([]);
    // The promotions' read alone.
    expect(db.$["select.from"].mock.calls).toEqual([[promotion]]);
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where).sql)
    ).toEqual([RUNNING_SQL]);
    expect(loadCards).not.toHaveBeenCalled();
  });
});
