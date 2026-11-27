import { describe, expect, test, vi } from "vitest";

import { FEATURED_MAX } from "@/lib/schemas/page";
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
const MEMBERS_SQL =
  '("promotion_product"."promotionId" = $1 and "product"."storeId" = $2 and "product"."status" = $3 and "product"."isAvailable" = $4 and "product"."id" not in ($5, $6))';
/** The store's order (FER-019), its parameters numbered from `$1`. */
const STORE_ORDER_SQL =
  'coalesce((select "featured_product"."position" from "featured_product" ' +
  'where "featured_product"."storeId" = "product"."storeId" and "featured_product"."productId" = "product"."id"), ' +
  '$1::int + (hashtext("product"."id"::text || \':\' || $2::text) & 1073741823))';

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
 * categories, and each promotion's members by its id (`members`).
 */
function setup({
  categories = [{ categoryId: 11 }],
  members = { 8: [{ id: 20 }, { id: 21 }], 9: [{ id: 30 }] },
  running = [{ id: 8 }, { id: 9 }],
}: {
  categories?: { categoryId: number | null }[];
  members?: Record<number, { id: number }[]>;
  running?: { id: number }[];
} = {}) {
  const db = createMockDatabase();
  db.$["select.orderBy"].mockResolvedValue(running);
  // The cart's categories are the one read that ends at its `where`.
  db.$["select.where"].mockImplementation(
    async (where: unknown) =>
      await Promise.resolve(
        renderQuery(where).sql === CATEGORIES_SQL ? categories : []
      )
  );
  // A promotion's members answer by the id its `where` names: the chain is
  // built at once, so the last `where` is its own.
  db.$["select.limit"].mockImplementation(async () => {
    const [promotionId] = renderQuery(
      db.$["select.where"].mock.calls.at(-1)?.[0]
    ).params;

    return await Promise.resolve(
      typeof promotionId === "number" ? (members[promotionId] ?? []) : []
    );
  });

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
  };
}

describe("listPromotionSuggestions", () => {
  test("suggests, for each promotion running today, its articles as cards, asking which of them can be bought and are not in the cart", async () => {
    const { db, list } = setup();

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
    // Each promotion's published, available articles outside the cart.
    expect(
      db.$["select.where"].mock.calls
        .slice(2)
        .map(([where]) => renderQuery(where))
    ).toEqual([
      { params: [8, STORE_ID, "published", true, 4, 5], sql: MEMBERS_SQL },
      { params: [9, STORE_ID, "published", true, 4, 5], sql: MEMBERS_SQL },
    ]);
    expect(db.$["select.limit"].mock.calls).toEqual([
      [PROMOTION_SUGGESTIONS_MAX],
      [PROMOTION_SUGGESTIONS_MAX],
    ]);
    expect(PROMOTION_SUGGESTIONS_MAX).toBe(6);
    // Cards of the articles the query found, marked for the day.
    expect(loadCards.mock.calls).toEqual([
      [
        db,
        {
          currencyCode: "UYU",
          ids: [20, 21],
          locale: "es",
          storeId: STORE_ID,
          today: TODAY,
        },
      ],
      [
        db,
        {
          currencyCode: "UYU",
          ids: [30],
          locale: "es",
          storeId: STORE_ID,
          today: TODAY,
        },
      ],
    ]);
  });

  test("puts the articles of the cart's categories first, each named once, then the rest, each part in the store's order of the day", async () => {
    // Two articles of the cart in category 11, one in 12.
    const { db, list } = setup({
      categories: [{ categoryId: 11 }, { categoryId: 11 }, { categoryId: 12 }],
    });

    await list();

    const [sameCategory, rank, id] = db.$["select.orderBy"].mock.calls[1] ?? [];
    expect(renderQuery(sameCategory)).toEqual({
      params: [11, 12],
      sql: 'case when "product"."categoryId" in ($1, $2) then 0 else 1 end',
    });
    expect(renderQuery(rank)).toEqual({
      params: [FEATURED_MAX, TODAY],
      sql: `${STORE_ORDER_SQL} asc`,
    });
    expect(renderQuery(id).sql).toBe('"product"."id" asc');
  });

  test("a cart whose articles are in no category orders the promotion's by the store's order alone", async () => {
    const { db, list } = setup({ categories: [{ categoryId: null }] });

    await list();

    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[1])).toBe(
      `${STORE_ORDER_SQL} asc, "product"."id" asc`
    );
  });

  test("an article sold out between the two reads is not offered", async () => {
    const { list } = setup();
    loadCards.mockResolvedValueOnce([
      makeCard(20, { isAvailable: false }),
      makeCard(21),
    ]);

    await expect(list()).resolves.toEqual([
      { articles: [makeCard(21)], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
  });

  test("a promotion with nothing left to suggest answers no articles", async () => {
    const { list } = setup({ members: { 8: [], 9: [{ id: 30 }] } });

    await expect(list()).resolves.toEqual([
      { articles: [], promotionId: 8 },
      { articles: [makeCard(30)], promotionId: 9 },
    ]);
  });

  test("with none of them running, answers none and asks nothing more", async () => {
    const { db, list } = setup({ running: [] });

    await expect(list()).resolves.toEqual([]);
    // The promotions' read alone.
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where).sql)
    ).toEqual([RUNNING_SQL]);
    expect(db.$["select.limit"]).not.toHaveBeenCalled();
    expect(loadCards).not.toHaveBeenCalled();
  });
});
