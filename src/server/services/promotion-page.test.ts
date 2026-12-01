import { describe, expect, test, vi } from "vitest";

import { FEATURED_MAX } from "@/lib/schemas/page";
import { promotion } from "@/server/db/schema";
import type * as Catalog from "@/server/services/catalog";
import { createMockDatabase } from "@/server/test/context";
import { renderOrderBy, renderQuery } from "@/server/test/render-sql";

import { getPromotionPage, listRunningPromotionPages } from "./promotion-page";

// The cards are `catalog.test.ts`'s: here only which articles are asked.
const { loadCards } = vi.hoisted(() => ({
  loadCards: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
}));

// The store's order stays the real one: its SQL is what reaches the query.
vi.mock("@/server/services/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof Catalog>()),
  loadCards,
}));

const STORE_ID = 3;
const TODAY = "2026-12-05";
/** A promotion running on the day: on, between its days, from `$<first>`. */
function running(first: number) {
  return `("promotion"."isActive" = $${String(first)} and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $${String(first + 1)}) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $${String(first + 2)}))`;
}

const FIND_SQL = `("promotion"."storeId" = $1 and "promotion"."slug" = $2 and ${running(3)})`;
const TEXTS_SQL = '"promotion_translation"."promotionId" = $1';
/** The store's order (FER-019) as SQL: `FEATURED_MAX`, then the day. */
const STORE_ORDER_SQL =
  'coalesce((select "featured_product"."position" from "featured_product" ' +
  'where "featured_product"."storeId" = "product"."storeId" and "featured_product"."productId" = "product"."id"), ' +
  '$1::int + (hashtext("product"."id"::text || \':\' || $2::text) & 1073741823))';
const MEMBERS_SQL =
  '("promotion_product"."promotionId" = $1 and "product"."storeId" = $2 and "product"."status" = $3)';

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverHeight: 900,
    coverPhoneHeight: null,
    coverPhoneUrl: null,
    coverPhoneWidth: null,
    coverUrl: "/seed/ring-1.jpg",
    coverWidth: 1600,
    id: 8,
    kind: "bundle_price",
    markColor: "#1e3a8a",
    markTextColor: "#ffffff",
    slug: "combo",
    ...overrides,
  };
}

function setup({
  row = makeRow(),
  texts = [
    {
      coverAlt: null,
      description: "Llevá tres.",
      locale: "es",
      name: "Armá tu combo",
      terms: "Bases.",
    },
  ],
}: { row?: ReturnType<typeof makeRow> | null; texts?: unknown[] } = {}) {
  const db = createMockDatabase();
  db.$["select.where"].mockImplementation(async (where: unknown) => {
    const { sql } = renderQuery(where);

    if (sql === FIND_SQL) {
      return await Promise.resolve(row ? [row] : []);
    }

    return await Promise.resolve(sql === TEXTS_SQL ? texts : []);
  });
  db.$["select.orderBy"].mockResolvedValue([{ id: 20 }, { id: 21 }]);
  loadCards.mockResolvedValue([{ id: 20 }, { id: 21 }]);

  return {
    db,
    read: async (locale: "en" | "es" = "es") =>
      await getPromotionPage(db as never, {
        currencyCode: "UYU",
        locale,
        slug: "combo",
        storeId: STORE_ID,
        today: TODAY,
      }),
  };
}

describe("getPromotionPage", () => {
  test("reads the running promotion at the address with its texts, cover, rule and published articles, in the store's order of the day", async () => {
    const { db, read } = setup();

    await expect(read()).resolves.toEqual({
      articles: [{ id: 20 }, { id: 21 }],
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      // No words of its own for the cover: its name describes it.
      cover: {
        alt: "Armá tu combo",
        computer: { height: 900, url: "/seed/ring-1.jpg", width: 1600 },
        phone: null,
      },
      description: { lang: "es", text: "Llevá tres." },
      lang: "es",
      // The colors its rule is drawn in, as its mark (FER-092).
      markColor: "#1e3a8a",
      markTextColor: "#ffffff",
      name: "Armá tu combo",
      slug: "combo",
      terms: { lang: "es", text: "Bases." },
    });
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, "combo", true, TODAY, TODAY],
      sql: FIND_SQL,
    });
    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [8, STORE_ID, "published"],
      sql: MEMBERS_SQL,
    });
    // The store's own order of the day (FER-019), as the catalog's.
    const [order] = db.$["select.orderBy"].mock.calls[0] ?? [];
    expect(renderQuery(order)).toEqual({
      params: [FEATURED_MAX, TODAY],
      sql: `${STORE_ORDER_SQL} asc`,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      `${STORE_ORDER_SQL} asc, "product"."id" asc`
    );
    // Marked by the promotions of the day too (FER-092).
    expect(loadCards).toHaveBeenCalledExactlyOnceWith(db, {
      currencyCode: "UYU",
      ids: [20, 21],
      locale: "es",
      storeId: STORE_ID,
      today: TODAY,
    });
  });

  test("in English without English texts, the Spanish ones, saying so", async () => {
    const { read } = setup();

    await expect(read("en")).resolves.toMatchObject({
      lang: "es",
      name: "Armá tu combo",
    });
  });

  test("in English with an English name but no English lead or terms, each of those falls back to Spanish on its own", async () => {
    const { read } = setup({
      texts: [
        {
          coverAlt: null,
          description: "Llevá tres.",
          locale: "es",
          name: "Armá tu combo",
          terms: "Bases.",
        },
        {
          coverAlt: null,
          description: "Take three.",
          locale: "en",
          name: "Build your combo",
          terms: null,
        },
      ],
    });

    await expect(read("en")).resolves.toMatchObject({
      description: { lang: "en", text: "Take three." },
      lang: "en",
      name: "Build your combo",
      terms: { lang: "es", text: "Bases." },
    });
  });

  test("a promotion with no words at all, and no cover, is named nothing and has none", async () => {
    const { read } = setup({
      row: makeRow({ coverHeight: null, coverUrl: null, coverWidth: null }),
      texts: [],
    });

    await expect(read("en")).resolves.toMatchObject({
      cover: null,
      description: null,
      lang: "en",
      name: "",
      terms: null,
    });
  });

  test.each([
    ["no running promotion there", null],
    ["another kind", makeRow({ bundlePriceAmount: null, kind: "percent" })],
  ])("%s is no page", async (_case, row) => {
    const { read } = setup({ row });

    await expect(read()).resolves.toBeNull();
    expect(loadCards).not.toHaveBeenCalled();
  });
});

describe("listRunningPromotionPages", () => {
  /** A running promotion's row as the list reads it: a 3 x $ 600 combo. */
  function makeListRow(overrides: Record<string, unknown> = {}) {
    return {
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      id: 8,
      kind: "bundle_price",
      slug: "combo",
      updatedAt: new Date("2026-12-01T12:00:00.000Z"),
      ...overrides,
    };
  }

  /** The running promotions' rows, and the texts the second read answers. */
  function setup({
    rows = [makeListRow()],
    texts = [],
  }: {
    rows?: ReturnType<typeof makeListRow>[];
    texts?: unknown[];
  } = {}) {
    const db = createMockDatabase();
    db.$["select.orderBy"].mockResolvedValue(rows);
    db.$["select.where"].mockImplementation(async (where: unknown) =>
      renderQuery(where).sql.startsWith('"promotion_translation"')
        ? await Promise.resolve(texts)
        : await Promise.resolve([])
    );

    return {
      db,
      list: async (locale: "en" | "es") =>
        await listRunningPromotionPages(db as never, {
          locale,
          storeId: STORE_ID,
          today: TODAY,
        }),
    };
  }

  test("lists the running promotions' addresses, newest first, each with its rule, named and described in the language asked or Spanish (FER-099)", async () => {
    const updatedAt = new Date("2026-12-01T12:00:00.000Z");
    const { db, list } = setup({
      rows: [
        makeListRow({
          bundlePriceAmount: 50_000,
          bundleQuantity: 2,
          id: 9,
          slug: "pares",
        }),
        makeListRow(),
      ],
      texts: [
        {
          description: "Llevá tres por $ 600.",
          locale: "es",
          name: "Armá tu combo",
          promotionId: 8,
        },
        { description: null, locale: "es", name: "Pares", promotionId: 9 },
        {
          description: "Two for 500.",
          locale: "en",
          name: "Pairs",
          promotionId: 9,
        },
      ],
    });

    await expect(list("en")).resolves.toEqual([
      {
        bundlePriceAmount: 50_000,
        bundleQuantity: 2,
        description: { lang: "en", text: "Two for 500." },
        name: "Pairs",
        slug: "pares",
        updatedAt,
      },
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        // Nothing in English: the Spanish name and lead, the lead saying it
        // is Spanish.
        description: { lang: "es", text: "Llevá tres por $ 600." },
        name: "Armá tu combo",
        slug: "combo",
        updatedAt,
      },
    ]);
    expect(db.$["select.from"].mock.calls[0]).toEqual([promotion]);
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, true, TODAY, TODAY],
      sql: `("promotion"."storeId" = $1 and ${running(2)})`,
    });
    // Newest first is the query's own order: the rows above come back as
    // they were asked for.
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"promotion"."id" desc'
    );
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [9, 8],
      sql: '"promotion_translation"."promotionId" in ($1, $2)',
    });
  });

  test("a promotion with no lead in either language is described by nothing of its own", async () => {
    const { list } = setup({
      texts: [
        { description: null, locale: "es", name: "Combo", promotionId: 8 },
      ],
    });

    await expect(list("es")).resolves.toMatchObject([
      { description: null, name: "Combo" },
    ]);
  });

  test.each([
    ["another kind", makeListRow({ kind: "percent" })],
    ["a combo with no quantity", makeListRow({ bundleQuantity: null })],
    ["a combo with no price", makeListRow({ bundlePriceAmount: null })],
  ])(
    "%s has no page, so it is left out, as `getPromotionPage` leaves it",
    async (_case, row) => {
      const { list } = setup({
        rows: [row, makeListRow({ id: 7, slug: "otra" })],
      });

      await expect(list("es")).resolves.toMatchObject([{ slug: "otra" }]);
    }
  );

  test("with none running, reads no names", async () => {
    const { db, list } = setup({ rows: [] });

    await expect(list("es")).resolves.toEqual([]);
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where).sql)
    ).toEqual([`("promotion"."storeId" = $1 and ${running(2)})`]);
  });
});
