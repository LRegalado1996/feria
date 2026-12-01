import { describe, expect, test } from "vitest";

import { collection, promotion } from "@/server/db/schema";
import { createMockDatabase } from "@/server/test/context";
import { renderQuery } from "@/server/test/render-sql";

import { listStoreAddresses } from "./store-address";

// What it makes of real rows (a group's category, a draft, the home) is
// `store-address.integration.test.ts`'s; here, what it asks and makes of
// the answer.

const STORE_ID = 7;
const HOME_ID = 4;
const TODAY = "2026-12-05";
const LISTS_SQL =
  '("collection"."storeId" = $1 and "collection"."isPublished" = $2)';
const PROMOTIONS_SQL =
  '("promotion"."storeId" = $1 and ("promotion"."isActive" = $2 and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $3) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $4)))';

function setup() {
  const db = createMockDatabase();
  db.query.store.findFirst.mockResolvedValue({
    categories: [
      { parent: null, slug: "bijouterie" },
      { parent: { slug: "bijouterie" }, slug: "anillos" },
    ],
    homePageId: HOME_ID,
    id: STORE_ID,
  });
  db.query.page.findMany.mockResolvedValue([
    { id: HOME_ID, isPublished: true, slug: "home" },
    { id: 9, isPublished: false, slug: "ofertas" },
  ]);
  db.$["select.where"].mockImplementation(async (where: unknown) => {
    const { sql } = renderQuery(where);

    if (sql === LISTS_SQL) {
      return await Promise.resolve([{ slug: "ojo-turco" }]);
    }

    return await Promise.resolve(
      sql === PROMOTIONS_SQL ? [{ slug: "combo" }] : []
    );
  });

  return { db };
}

describe("listStoreAddresses", () => {
  test("answers each category at its page's address, each page with whether it is published and the home, each published list and each promotion running today", async () => {
    const { db } = setup();

    await expect(
      listStoreAddresses(db as never, { today: TODAY })
    ).resolves.toEqual({
      categories: [
        { path: "/bijouterie", slug: "bijouterie" },
        { path: "/bijouterie/anillos", slug: "anillos" },
      ],
      collections: ["ojo-turco"],
      pages: [
        { isHome: true, isPublished: true, slug: "home" },
        { isHome: false, isPublished: false, slug: "ofertas" },
      ],
      promotions: ["combo"],
    });
  });

  test("reads the store's slugs and its home, then its own pages only, its own published lists only, then its own promotions running on the day only", async () => {
    const { db } = setup();

    await listStoreAddresses(db as never, { today: TODAY });

    expect(db.query.store.findFirst).toHaveBeenCalledExactlyOnceWith({
      columns: { homePageId: true, id: true },
      with: {
        categories: {
          columns: { slug: true },
          with: { parent: { columns: { slug: true } } },
        },
      },
    });
    expect(db.query.page.findMany).toHaveBeenCalledExactlyOnceWith({
      columns: { id: true, isPublished: true, slug: true },
      where: expect.anything(),
    });
    const [query] = db.query.page.findMany.mock.calls[0] ?? [];
    expect(renderQuery((query as { where: unknown }).where)).toEqual({
      params: [STORE_ID],
      sql: '"page"."storeId" = $1',
    });
    expect(db.$["select.from"].mock.calls).toEqual([[collection], [promotion]]);
    // A draft list has no page, for anyone (FER-096).
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, true],
      sql: LISTS_SQL,
    });
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [STORE_ID, true, TODAY, TODAY],
      sql: PROMOTIONS_SQL,
    });
  });

  test("answers null before the store's row exists, asking nothing more", async () => {
    const db = createMockDatabase();

    await expect(
      listStoreAddresses(db as never, { today: TODAY })
    ).resolves.toBeNull();
    expect(db.query.page.findMany).not.toHaveBeenCalled();
    expect(db.$.select).not.toHaveBeenCalled();
  });
});
