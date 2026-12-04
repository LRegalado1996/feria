import { describe, expect, test, vi } from "vitest";

import {
  banner,
  bannerTranslation,
  category,
  collection,
  page,
  pageCoverBanner,
  pageSection,
  product,
} from "@/server/db/schema";
import { createMockDatabase } from "@/server/test/context";
import { renderQuery } from "@/server/test/render-sql";

import { SEED_PAGE, seedPages } from "./seed-pages";

const { createPage, createSpotlight, lockStoreCategories, lockStorePages } =
  vi.hoisted(() => ({
    createPage: vi.fn(async (..._args: unknown[]) => ({
      id: 12,
      slug: "regalos",
    })),
    createSpotlight: vi.fn(async (..._args: unknown[]) => ({ id: 51 })),
    lockStoreCategories: vi.fn(async (..._args: unknown[]) => undefined),
    lockStorePages: vi.fn(async (..._args: unknown[]) => undefined),
  }));

// The services have their own tests; the seed's integration test runs them.
vi.mock("@/server/services/page", () => ({ createSpotlight, lockStorePages }));

vi.mock("@/server/services/category", () => ({ lockStoreCategories }));

vi.mock("@/server/services/page-settings", () => ({ createPage }));

const STORE_ID = 7;

/**
 * A store with the pages and lists (FER-095) holding the slugs given, the
 * article the spotlight features and the categories its rows show; the
 * address space is read by the real `takenAddresses`.
 */
function setup({
  article = true,
  categories = [
    { id: 3, slug: "aros" },
    { id: 2, slug: "anillos" },
    { id: 4, slug: "collares" },
  ],
  lists = [],
  pages = [],
}: {
  article?: boolean;
  categories?: { id: number; slug: string }[];
  lists?: string[];
  pages?: string[];
} = {}) {
  const db = createMockDatabase();
  db.$["insert.returning"].mockResolvedValue([{ id: 30 }]);
  const read: { table: unknown } = { table: null };
  db.$["select.from"].mockImplementation((table: unknown) => {
    read.table = table;
  });
  const rows = new Map<unknown, unknown[]>([
    [category, categories],
    [collection, lists.map((slug) => ({ slug }))],
    [page, pages.map((slug) => ({ slug }))],
    [product, article ? [{ id: 40 }] : []],
  ]);
  db.$["select.where"].mockImplementation(
    async () => await Promise.resolve(rows.get(read.table) ?? [])
  );

  return { db, run: async () => await seedPages(db as never, STORE_ID) };
}

describe("seedPages", () => {
  test("adds the example page with its cover banner, its spotlight and its rows, in that order", async () => {
    const { db, run } = setup();

    await expect(run()).resolves.toBe(true);

    expect(lockStorePages).toHaveBeenCalledExactlyOnceWith(db, STORE_ID);
    expect(lockStoreCategories).toHaveBeenCalledExactlyOnceWith(db, STORE_ID);
    // Pages, then categories, as every page-address write; both before the
    // categories' addresses are read.
    expect(lockStorePages.mock.invocationCallOrder[0]).toBeLessThan(
      lockStoreCategories.mock.invocationCallOrder[0] ?? 0
    );
    expect(lockStoreCategories.mock.invocationCallOrder[0]).toBeLessThan(
      db.$["select.from"].mock.invocationCallOrder[0] ?? 0
    );
    // The address space the categories, pages and lists share, then the
    // categories its rows show, then the spotlight's article.
    expect(db.$["select.from"].mock.calls).toEqual([
      [category],
      [page],
      [collection],
      [category],
      [product],
    ]);
    expect(createPage).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: STORE_ID,
      values: { ...SEED_PAGE.values, slug: "regalos" },
    });
    expect(db.$.insert.mock.calls).toEqual([
      [banner],
      [bannerTranslation],
      [pageCoverBanner],
      [pageSection],
    ]);
    expect(db.$["insert.values"].mock.calls.slice(1)).toEqual([
      [
        [
          { bannerId: 30, locale: "es", title: "Regalos para las fiestas" },
          { bannerId: 30, locale: "en", title: "Gifts for the holidays" },
        ],
      ],
      [{ bannerId: 30, pageId: 12, position: 0 }],
      [
        [
          {
            kind: "spotlight",
            pageId: 12,
            position: 0,
            spotlightId: 51,
            storeId: STORE_ID,
          },
          // Anillos then Aros, the seed's order, not the store's.
          {
            categoryId: 2,
            kind: "category",
            pageId: 12,
            position: 1,
            storeId: STORE_ID,
          },
          {
            categoryId: 3,
            kind: "category",
            pageId: 12,
            position: 2,
            storeId: STORE_ID,
          },
        ],
      ],
    ]);
    expect(db.$["insert.values"].mock.calls[0]?.[0]).toMatchObject({
      imagePhoneUrl: "/seed/ring-3-phone.jpg",
      imageUrl: "/seed/ring-3.jpg",
      linkUrl: "/productos",
      storeId: STORE_ID,
    });
    expect(createSpotlight).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: STORE_ID,
      values: {
        ...SEED_PAGE.spotlight.words,
        pageId: 12,
        productId: 40,
        rowsIndex: 0,
      },
    });
    // What the service placed goes first: the seed sets the order itself.
    expect(db.$.delete).toHaveBeenCalledExactlyOnceWith(pageSection);
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [12],
      sql: '"page_section"."pageId" = $1',
    });
  });

  test.each([
    ["a page", { pages: ["home", "regalos"] }],
    ["a list (FER-095)", { lists: ["verano", "regalos"] }],
  ])(
    "leaves the store alone when %s already holds the address",
    async (_holder, holders) => {
      const { db, run } = setup(holders);

      await expect(run()).resolves.toBe(false);

      expect(createPage).not.toHaveBeenCalled();
      expect(db.$.insert).not.toHaveBeenCalled();
      expect(
        db.$["select.where"].mock.calls.map(([where]) => renderQuery(where))
      ).toEqual([
        { params: [STORE_ID], sql: '"category"."storeId" = $1' },
        { params: [STORE_ID], sql: '"page"."storeId" = $1' },
        { params: [STORE_ID], sql: '"collection"."storeId" = $1' },
      ]);
    }
  );

  test("a page and a list at addresses of their own leave the example page to be added", async () => {
    const { db, run } = setup({ lists: ["verano"], pages: ["home"] });

    await expect(run()).resolves.toBe(true);

    expect(createPage).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: STORE_ID,
      values: { ...SEED_PAGE.values, slug: "regalos" },
    });
  });

  test("leaves a store whose category already holds the address alone", async () => {
    const { db, run } = setup({
      categories: [
        { id: 2, slug: "anillos" },
        { id: 9, slug: "regalos" },
      ],
    });

    await expect(run()).resolves.toBe(false);

    expect(createPage).not.toHaveBeenCalled();
    expect(db.$.insert).not.toHaveBeenCalled();
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID],
      sql: '"category"."storeId" = $1',
    });
  });

  test("without the article, shows the rows only, from the first place", async () => {
    const { db, run } = setup({
      article: false,
      categories: [{ id: 2, slug: "anillos" }],
    });

    await run();

    expect(createSpotlight).not.toHaveBeenCalled();
    expect(db.$["insert.values"].mock.calls.at(-1)).toEqual([
      [
        {
          categoryId: 2,
          kind: "category",
          pageId: 12,
          position: 0,
          storeId: STORE_ID,
        },
      ],
    ]);
  });

  test("without the article or the categories, writes no block", async () => {
    const { db, run } = setup({ article: false, categories: [] });

    await expect(run()).resolves.toBe(true);

    expect(db.$.insert.mock.calls).toEqual([
      [banner],
      [bannerTranslation],
      [pageCoverBanner],
    ]);
  });

  test("throws when the banner's insert answers no row", async () => {
    const { db, run } = setup();
    db.$["insert.returning"].mockResolvedValue([]);

    await expect(run()).rejects.toThrow("Inserting a banner returned no row");
    expect(db.$.insert).toHaveBeenCalledExactlyOnceWith(banner);
  });
});
