import { describe, expect, test } from "vitest";

import { RESERVED_CATEGORY_SLUGS } from "@/lib/schemas/catalog";
import { category, collection, page } from "@/server/db/schema";
import { createMockDatabase } from "@/server/test/context";
import { renderQuery } from "@/server/test/render-sql";

import {
  type AddressOwner,
  assertAddressFree,
  takenAddresses,
} from "./address-space";

// The rule on real rows, both ways and under two writers, is
// `collection.integration.test.ts`'s and `page-settings.integration.test.ts`'s;
// here, what the check asks the database and what it makes of the answer.

const STORE_ID = 7;

const TAKEN = {
  code: "CONFLICT",
  message: "Another page, list or category already has that address",
};

/**
 * A database whose reads answer by the table their `from` named: the
 * store's categories, pages and lists holding the slugs given.
 */
function setup({
  categories = [],
  collections = [],
  pages = [],
}: {
  categories?: string[];
  collections?: string[];
  pages?: string[];
} = {}) {
  const db = createMockDatabase();
  const rows = new Map<unknown, string[]>([
    [category, categories],
    [collection, collections],
    [page, pages],
  ]);
  const read: { table: unknown } = { table: null };

  db.$["select.from"].mockImplementation((table: unknown) => {
    read.table = table;
  });
  db.$["select.where"].mockImplementation(
    async () =>
      await Promise.resolve(
        (rows.get(read.table) ?? []).map((slug) => ({ slug }))
      )
  );

  /** The tables read, and the `where` each sent, in order. */
  const reads = () => ({
    tables: db.$["select.from"].mock.calls.map(([table]) => table),
    wheres: db.$["select.where"].mock.calls.map(([where]) =>
      renderQuery(where)
    ),
  });

  return { reads, tx: db as never };
}

describe("takenAddresses", () => {
  test("holds the site's own paths and every category's, page's and list's address", async () => {
    const { reads, tx } = setup({
      categories: ["anillos"],
      collections: ["ojo-turco"],
      pages: ["regalos"],
    });

    await expect(
      takenAddresses(tx, { owner: null, storeId: STORE_ID })
    ).resolves.toEqual(
      new Set([...RESERVED_CATEGORY_SLUGS, "anillos", "regalos", "ojo-turco"])
    );
    expect(reads()).toEqual({
      tables: [category, page, collection],
      wheres: [
        { params: [STORE_ID], sql: '"category"."storeId" = $1' },
        { params: [STORE_ID], sql: '"page"."storeId" = $1' },
        { params: [STORE_ID], sql: '"collection"."storeId" = $1' },
      ],
    });
  });

  test.each<[string, AddressOwner, { params: unknown[]; sql: string }[]]>([
    [
      "a page",
      { id: 9, kind: "page" },
      [
        {
          params: [STORE_ID, 9],
          sql: '("page"."storeId" = $1 and "page"."id" <> $2)',
        },
        { params: [STORE_ID], sql: '"collection"."storeId" = $1' },
      ],
    ],
    [
      "a list",
      { id: 9, kind: "collection" },
      [
        { params: [STORE_ID], sql: '"page"."storeId" = $1' },
        {
          params: [STORE_ID, 9],
          sql: '("collection"."storeId" = $1 and "collection"."id" <> $2)',
        },
      ],
    ],
  ])(
    "leaves out the row of %s it is asked for, and only that one",
    async (_case, owner, wheres) => {
      const { reads, tx } = setup();

      await takenAddresses(tx, { owner, storeId: STORE_ID });

      expect(reads().wheres.slice(1)).toEqual(wheres);
    }
  );
});

describe("assertAddressFree", () => {
  test("passes an address nothing of the store holds", async () => {
    const { tx } = setup({
      categories: ["anillos"],
      collections: ["verano"],
      pages: ["regalos"],
    });

    await expect(
      assertAddressFree(tx, {
        owner: null,
        slug: "ojo-turco",
        storeId: STORE_ID,
      })
    ).resolves.toBeUndefined();
  });

  test.each([
    ["a category", { categories: ["ojo-turco"] }],
    ["a page", { pages: ["ojo-turco"] }],
    ["a list", { collections: ["ojo-turco"] }],
  ])("refuses an address %s holds as CONFLICT", async (_holder, taken) => {
    const { tx } = setup(taken);

    await expect(
      assertAddressFree(tx, {
        owner: null,
        slug: "ojo-turco",
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject(TAKEN);
  });

  test.each([
    "productos",
    "promos",
    "politicas",
    "en",
    "Ojo-Turco",
    "ojo-",
    "",
  ])(
    "refuses %j, a path the site answers or no address, as BAD_REQUEST before any read",
    async (slug) => {
      const { reads, tx } = setup();

      await expect(
        assertAddressFree(tx, { owner: null, slug, storeId: STORE_ID })
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "That address is one the site uses",
      });
      expect(reads().tables).toEqual([]);
    }
  );
});
