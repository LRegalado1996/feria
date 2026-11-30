import { call } from "@orpc/server";
import { describe, expect, test, vi } from "vitest";

import {
  createMockContext,
  createUnauthenticatedMockContext,
} from "@/server/test/context";

import { promotionRouter } from "./promotion";

// The router is input → the admin's login and store → service, writes inside
// the login's re-check. The queries are `src/server/services/promotion.test.ts`'s
// and the access rules `src/server/services/access.test.ts`'s.

// The handle `withAdmin` hands its write: distinct from the client, so a
// write that went through the outer client instead would be caught.
const { BLOB_STORE, OLD_COVER, TX } = vi.hoisted(() => ({
  BLOB_STORE: {
    host: "store9.public.blob.vercel-storage.com",
    namespace: "qa",
    token: "vercel_blob_rw_Store9_s3cretPart",
  },
  OLD_COVER:
    "https://store9.public.blob.vercel-storage.com/qa/cover/11111111-1111-4111-8111-111111111111.webp",
  TX: { handle: "the write's transaction" },
}));

const services = vi.hoisted(() => ({
  addPromotionCategory: vi.fn(async () => ({ added: 12 })),
  addPromotionProducts: vi.fn(async () => ({ added: 2 })),
  createPromotion: vi.fn(async () => ({ id: 31, slug: "arma-tu-combo" })),
  deletePromotion: vi.fn(async () => ({
    discardedImageUrls: [OLD_COVER],
    id: 32,
  })),
  discardBlobs: vi.fn<(db: unknown, urls: readonly string[]) => void>(),
  findAdminStore: vi.fn(),
  getPromotion: vi.fn(async () => ({ id: 33, slug: "combo" })),
  invalidateCatalogCache: vi.fn<(storeId: number) => void>(),
  listArticlePromotions: vi.fn(async () => [{ id: 34, included: true }]),
  listPromotions: vi.fn(async () => [{ id: 35, nameEs: "Combo" }]),
  readBlobStore: vi.fn(() => BLOB_STORE),
  removePromotionProduct: vi.fn(async () => ({ id: 36, productId: 9 })),
  setArticlePromotions: vi.fn(async () => ({
    productId: 9,
    promotionIds: [36],
  })),
  updatePromotion: vi.fn(async () => ({
    discardedImageUrls: [OLD_COVER],
    id: 37,
    slug: "combo",
  })),
  withAdmin: vi.fn(
    async (
      _db: unknown,
      _userId: unknown,
      write: (handle: unknown) => Promise<unknown>
    ) => await write(TX)
  ),
}));

vi.mock("@/server/services/promotion", () => ({
  addPromotionCategory: services.addPromotionCategory,
  addPromotionProducts: services.addPromotionProducts,
  createPromotion: services.createPromotion,
  deletePromotion: services.deletePromotion,
  getPromotion: services.getPromotion,
  listArticlePromotions: services.listArticlePromotions,
  listPromotions: services.listPromotions,
  removePromotionProduct: services.removePromotionProduct,
  setArticlePromotions: services.setArticlePromotions,
  updatePromotion: services.updatePromotion,
}));

// The files' deletion after the response is `blob-store.test.ts`'s.
vi.mock("@/server/api/utils/blob-store", () => ({
  discardBlobs: services.discardBlobs,
  readBlobStore: services.readBlobStore,
}));

vi.mock("@/server/services/access", () => ({
  findAdminStore: services.findAdminStore,
  withAdmin: services.withAdmin,
}));

// Next's cache only exists inside a Next render: the catalog's invalidation is
// spied on, its cached reads are `src/server/cache/catalog.test.ts`'s.
vi.mock("@/server/cache/catalog", () => ({
  invalidateCatalogCache: services.invalidateCatalogCache,
}));

vi.mock("@/env", () => ({
  env: { DATABASE_URL: process.env.DATABASE_URL, NODE_ENV: "test" },
}));

vi.mock("@/server/better-auth", () => ({
  auth: { api: { getSession: vi.fn(async () => null) } },
}));

const STORE = { id: 7 };
const USER_ID = "test-user-id";

// 02:30 UTC on Dec 6 is still Dec 5 in Montevideo (UTC-3): the business day.
const NOW = new Date("2026-12-06T02:30:00Z");
const TODAY = "2026-12-05";

/** A promotion's whole edit as its editor sends it: every field valid. */
function makeUpdateInput(overrides: Record<string, unknown> = {}) {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverAltEn: "",
    coverAltEs: " Tres anillos ",
    descriptionEn: null,
    descriptionEs: "Llevá tres.",
    endsOn: "2027-01-05",
    id: "37",
    isActive: true,
    nameEn: " ",
    nameEs: " Armá tu combo ",
    slug: "combo",
    startsOn: "2026-12-05",
    termsEn: null,
    termsEs: "Válido en la feria.",
    ...overrides,
  };
}

type Procedure = keyof typeof promotionRouter;

/**
 * A signed-in admin working on the store (or a login the database no longer
 * has, or nobody), with the clock frozen at `NOW`.
 */
function setup({
  isLogin = true,
  signedIn = true,
}: { isLogin?: boolean; signedIn?: boolean } = {}) {
  vi.setSystemTime(NOW);
  const { mockCtx } = signedIn
    ? createMockContext()
    : createUnauthenticatedMockContext();
  services.findAdminStore.mockResolvedValue(isLogin ? STORE : null);
  const options = { context: mockCtx as never };
  const run = async (name: Procedure, input: unknown) => {
    const answer: unknown = await call(
      promotionRouter[name] as never,
      input as never,
      options
    );

    return answer;
  };

  return { db: mockCtx.db, run };
}

describe("promotion router: reads", () => {
  test("lists the store's promotions on today's business day, outside any write", async () => {
    const { db, run } = setup();

    await expect(run("list", undefined)).resolves.toEqual([
      { id: 35, nameEs: "Combo" },
    ]);

    expect(services.listPromotions).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: 7,
      today: TODAY,
    });
    expect(services.withAdmin).not.toHaveBeenCalled();
  });

  test("reads one promotion by the id in its path", async () => {
    const { db, run } = setup();

    await expect(run("get", { id: "33" })).resolves.toEqual({
      id: 33,
      slug: "combo",
    });

    expect(services.getPromotion).toHaveBeenCalledExactlyOnceWith(db, {
      id: 33,
      storeId: 7,
      today: TODAY,
    });
  });

  test("reads an article's promotions by the id in its path", async () => {
    const { db, run } = setup();

    await expect(run("forArticle", { productId: "9" })).resolves.toEqual([
      { id: 34, included: true },
    ]);

    expect(services.listArticlePromotions).toHaveBeenCalledExactlyOnceWith(db, {
      productId: 9,
      storeId: 7,
      today: TODAY,
    });
  });
});

describe("promotion router: writes", () => {
  test("creates the promotion in the store, a blank English name as none, then drops the cached catalog", async () => {
    const { db, run } = setup();

    await expect(
      run("create", {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: "  ",
        nameEs: " Armá tu combo ",
      })
    ).resolves.toEqual({ id: 31, slug: "arma-tu-combo" });

    expect(services.withAdmin).toHaveBeenCalledExactlyOnceWith(
      db,
      USER_ID,
      expect.any(Function)
    );
    expect(services.createPromotion).toHaveBeenCalledExactlyOnceWith(TX, {
      storeId: 7,
      values: {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: null,
        nameEs: "Armá tu combo",
      },
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
  });

  test("saves the whole edit with the deployment's Blob store, drops the cached catalog, then the replaced cover's file", async () => {
    const { db, run } = setup();

    await expect(run("update", makeUpdateInput())).resolves.toEqual({
      id: 37,
      slug: "combo",
    });

    expect(services.updatePromotion).toHaveBeenCalledExactlyOnceWith(TX, {
      blobStore: BLOB_STORE,
      storeId: 7,
      values: {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        coverAltEn: null,
        coverAltEs: "Tres anillos",
        descriptionEn: null,
        descriptionEs: "Llevá tres.",
        endsOn: "2027-01-05",
        id: 37,
        isActive: true,
        nameEn: null,
        nameEs: "Armá tu combo",
        slug: "combo",
        startsOn: "2026-12-05",
        termsEn: null,
        termsEs: "Válido en la feria.",
      },
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
    expect(services.discardBlobs).toHaveBeenCalledExactlyOnceWith(db, [
      OLD_COVER,
    ]);
  });

  /**
   * The next write's transaction, held once its work is done until `end`,
   * then committed or failed.
   */
  function holdCommit(commits: boolean) {
    const state = { end: (): void => undefined, written: false };
    services.withAdmin.mockImplementationOnce(async (_db, _userId, write) => {
      const result = await write(TX);
      state.written = true;
      await new Promise<void>((resolve) => {
        state.end = resolve;
      });

      if (!commits) {
        throw new Error("could not serialize access");
      }

      return result;
    });

    return state;
  }

  test("deletes the replaced cover's file once the write commits, never before", async () => {
    const { db, run } = setup();
    const commit = holdCommit(true);

    const saving = run("update", makeUpdateInput());
    await vi.waitFor(() => {
      expect(commit.written).toBe(true);
    });

    expect(services.discardBlobs).not.toHaveBeenCalled();
    commit.end();
    await expect(saving).resolves.toEqual({ id: 37, slug: "combo" });
    expect(services.discardBlobs).toHaveBeenCalledExactlyOnceWith(db, [
      OLD_COVER,
    ]);
  });

  test("keeps the replaced cover's file when the write fails to commit", async () => {
    const { run } = setup();
    const commit = holdCommit(false);

    const saving = run("update", makeUpdateInput());
    await vi.waitFor(() => {
      expect(commit.written).toBe(true);
    });
    commit.end();

    await expect(saving).rejects.toThrow("could not serialize access");
    expect(services.discardBlobs).not.toHaveBeenCalled();
  });

  test("a save the service refuses deletes no file and keeps the cache", async () => {
    const { run } = setup();
    services.updatePromotion.mockRejectedValueOnce(
      Object.assign(new Error("Another promotion has that address"), {
        code: "CONFLICT",
      })
    );

    await expect(run("update", makeUpdateInput())).rejects.toThrow(
      "Another promotion has that address"
    );
    expect(services.discardBlobs).not.toHaveBeenCalled();
    expect(services.invalidateCatalogCache).not.toHaveBeenCalled();
  });

  test("deletes by id, drops the cached catalog, then its cover's file", async () => {
    const { db, run } = setup();

    await expect(run("delete", { id: "32" })).resolves.toEqual({ id: 32 });

    expect(services.deletePromotion).toHaveBeenCalledExactlyOnceWith(TX, {
      id: 32,
      storeId: 7,
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
    expect(services.discardBlobs).toHaveBeenCalledExactlyOnceWith(db, [
      OLD_COVER,
    ]);
  });

  test.each([
    [
      "addArticles",
      { id: "36", productIds: [4, 9] },
      services.addPromotionProducts,
      { id: 36, productIds: [4, 9], storeId: 7 },
      { added: 2 },
    ],
    [
      "addCategory",
      { categoryId: 5, id: "36" },
      services.addPromotionCategory,
      { categoryId: 5, id: 36, storeId: 7 },
      { added: 12 },
    ],
    [
      "removeArticle",
      { id: "36", productId: "9" },
      services.removePromotionProduct,
      { id: 36, productId: 9, storeId: 7 },
      { id: 36, productId: 9 },
    ],
    [
      "setForArticle",
      { productId: "9", promotionIds: [36] },
      services.setArticlePromotions,
      { productId: 9, promotionIds: [36], storeId: 7 },
      { productId: 9, promotionIds: [36] },
    ],
  ] as const)(
    "%s writes within the login's re-check, then drops the cached catalog",
    async (name, input, service, expected, answer) => {
      const { db, run } = setup();

      await expect(run(name, input)).resolves.toEqual(answer);

      expect(services.withAdmin).toHaveBeenCalledExactlyOnceWith(
        db,
        USER_ID,
        expect.any(Function)
      );
      expect(service).toHaveBeenCalledExactlyOnceWith(TX, expected);
      expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(
        7
      );
    }
  );
});

describe("promotion router: refusals", () => {
  test.each([
    ["list", undefined, services.listPromotions],
    ["get", { id: 33 }, services.getPromotion],
    [
      "create",
      {
        bundlePriceAmount: 1,
        bundleQuantity: 2,
        nameEn: null,
        nameEs: "Combo",
      },
      services.createPromotion,
    ],
    ["delete", { id: 32 }, services.deletePromotion],
    ["addArticles", { id: 36, productIds: [4] }, services.addPromotionProducts],
    ["forArticle", { productId: 9 }, services.listArticlePromotions],
  ] as const)(
    "%s by a login the database no longer has is UNAUTHORIZED, before the service",
    async (name, input, service) => {
      const { run } = setup({ isLogin: false });

      await expect(run(name, input)).rejects.toMatchObject({
        code: "UNAUTHORIZED",
        message: "Unauthorized",
      });
      expect(services.withAdmin).not.toHaveBeenCalled();
      expect(service).not.toHaveBeenCalled();
      expect(services.invalidateCatalogCache).not.toHaveBeenCalled();
    }
  );

  test("a signed-out caller is UNAUTHORIZED, before the login is read", async () => {
    const { run } = setup({ signedIn: false });

    await expect(
      run("create", {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: null,
        nameEs: "Combo",
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED", message: "Unauthorized" });
    expect(services.findAdminStore).not.toHaveBeenCalled();
    expect(services.createPromotion).not.toHaveBeenCalled();
  });

  test.each([
    // One article short of a combo.
    [
      "create",
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 1,
        nameEn: null,
        nameEs: "Combo",
      },
    ],
    // A combo for nothing.
    [
      "create",
      {
        bundlePriceAmount: 0,
        bundleQuantity: 3,
        nameEn: null,
        nameEs: "Combo",
      },
    ],
    // The last day before the first.
    ["update", makeUpdateInput({ endsOn: "2026-12-04" })],
    // English terms without the English name their row needs.
    ["update", makeUpdateInput({ termsEn: "Valid at the fair." })],
    ["addArticles", { id: 36, productIds: [4, 4] }],
    ["setForArticle", { productId: 9, promotionIds: ["36"] }],
  ] as const)(
    "%s with input its schema refuses is BAD_REQUEST, before any write",
    async (name, input) => {
      const { run } = setup();

      await expect(run(name, input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Input validation failed",
      });
      expect(services.withAdmin).not.toHaveBeenCalled();
    }
  );
});
