import { call } from "@orpc/server";
import { describe, expect, test, vi } from "vitest";

import {
  createMockContext,
  createUnauthenticatedMockContext,
} from "@/server/test/context";

import { collectionRouter } from "./collection";

// The router is input → the admin's login and store → service, writes inside
// the login's re-check. The queries are `src/server/services/collection.test.ts`'s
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
  createCollection: vi.fn(async () => ({ id: 31, slug: "ojo-turco" })),
  deleteCollection: vi.fn(async () => ({
    discardedImageUrls: [OLD_COVER],
    id: 32,
  })),
  discardBlobs: vi.fn<(db: unknown, urls: readonly string[]) => void>(),
  findAdminStore: vi.fn(),
  getCollection: vi.fn(async () => ({ id: 33, slug: "verano" })),
  invalidateCatalogCache: vi.fn<(storeId: number) => void>(),
  listCollections: vi.fn(async () => [{ id: 35, nameEs: "Ojo turco" }]),
  readBlobStore: vi.fn(() => BLOB_STORE),
  reorderCollections: vi.fn(async () => ({ ids: [36, 35] })),
  updateCollection: vi.fn(async () => ({
    discardedImageUrls: [OLD_COVER],
    id: 37,
    slug: "ojo-turco",
  })),
  withAdmin: vi.fn(
    async (
      _db: unknown,
      _userId: unknown,
      write: (handle: unknown) => Promise<unknown>
    ) => await write(TX)
  ),
}));

vi.mock("@/server/services/collection", () => ({
  createCollection: services.createCollection,
  deleteCollection: services.deleteCollection,
  getCollection: services.getCollection,
  listCollections: services.listCollections,
  reorderCollections: services.reorderCollections,
  updateCollection: services.updateCollection,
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

/** A list's whole edit as its editor sends it: every field valid. */
function makeUpdateInput(overrides: Record<string, unknown> = {}) {
  return {
    coverAltEn: "",
    coverAltEs: " Tres ojos turcos ",
    descriptionEn: null,
    descriptionEs: "Para regalar.",
    id: "37",
    isPublished: true,
    nameEn: " ",
    nameEs: " Ojo turco ",
    productIds: [12, 9],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: "Ojo turco",
    slug: "ojo-turco",
    ...overrides,
  };
}

type Procedure = keyof typeof collectionRouter;

/**
 * A signed-in admin working on the store (or a login the database no longer
 * has, or nobody).
 */
function setup({
  isLogin = true,
  signedIn = true,
}: { isLogin?: boolean; signedIn?: boolean } = {}) {
  const { mockCtx } = signedIn
    ? createMockContext()
    : createUnauthenticatedMockContext();
  services.findAdminStore.mockResolvedValue(isLogin ? STORE : null);
  const options = { context: mockCtx as never };
  const run = async (name: Procedure, input: unknown) => {
    const answer: unknown = await call(
      collectionRouter[name] as never,
      input as never,
      options
    );

    return answer;
  };

  return { db: mockCtx.db, run };
}

describe("collection router: reads", () => {
  test("lists the store's lists, outside any write", async () => {
    const { db, run } = setup();

    await expect(run("list", undefined)).resolves.toEqual([
      { id: 35, nameEs: "Ojo turco" },
    ]);

    expect(services.listCollections).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: 7,
    });
    expect(services.withAdmin).not.toHaveBeenCalled();
  });

  test("reads one list by the id in its path", async () => {
    const { db, run } = setup();

    await expect(run("get", { id: "33" })).resolves.toEqual({
      id: 33,
      slug: "verano",
    });

    expect(services.getCollection).toHaveBeenCalledExactlyOnceWith(db, {
      id: 33,
      storeId: 7,
    });
  });
});

describe("collection router: writes", () => {
  test("creates the list in the store, a blank English name as none, then drops the cached catalog", async () => {
    const { db, run } = setup();

    await expect(
      run("create", { nameEn: "  ", nameEs: " Ojo turco " })
    ).resolves.toEqual({ id: 31, slug: "ojo-turco" });

    expect(services.withAdmin).toHaveBeenCalledExactlyOnceWith(
      db,
      USER_ID,
      expect.any(Function)
    );
    expect(services.createCollection).toHaveBeenCalledExactlyOnceWith(TX, {
      storeId: 7,
      values: { nameEn: null, nameEs: "Ojo turco" },
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
  });

  test("saves the whole edit with the deployment's Blob store, drops the cached catalog, then the replaced cover's file", async () => {
    const { db, run } = setup();

    await expect(run("update", makeUpdateInput())).resolves.toEqual({
      id: 37,
      slug: "ojo-turco",
    });

    expect(services.updateCollection).toHaveBeenCalledExactlyOnceWith(TX, {
      blobStore: BLOB_STORE,
      storeId: 7,
      values: {
        coverAltEn: null,
        coverAltEs: "Tres ojos turcos",
        descriptionEn: null,
        descriptionEs: "Para regalar.",
        id: 37,
        isPublished: true,
        nameEn: null,
        nameEs: "Ojo turco",
        productIds: [12, 9],
        seoDescriptionEn: null,
        seoDescriptionEs: null,
        seoTitleEn: null,
        seoTitleEs: "Ojo turco",
        slug: "ojo-turco",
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
    await expect(saving).resolves.toEqual({ id: 37, slug: "ojo-turco" });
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
    services.updateCollection.mockRejectedValueOnce(
      Object.assign(
        new Error("Another page, list or category already has that address"),
        { code: "CONFLICT" }
      )
    );

    await expect(run("update", makeUpdateInput())).rejects.toThrow(
      "Another page, list or category already has that address"
    );
    expect(services.discardBlobs).not.toHaveBeenCalled();
    expect(services.invalidateCatalogCache).not.toHaveBeenCalled();
  });

  test("deletes by id, drops the cached catalog, then its cover's file", async () => {
    const { db, run } = setup();

    await expect(run("delete", { id: "32" })).resolves.toEqual({ id: 32 });

    expect(services.deleteCollection).toHaveBeenCalledExactlyOnceWith(TX, {
      id: 32,
      storeId: 7,
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
    expect(services.discardBlobs).toHaveBeenCalledExactlyOnceWith(db, [
      OLD_COVER,
    ]);
  });

  test("reorders within the login's re-check, then drops the cached catalog", async () => {
    const { db, run } = setup();

    await expect(run("reorder", { ids: [36, 35] })).resolves.toEqual({
      ids: [36, 35],
    });

    expect(services.withAdmin).toHaveBeenCalledExactlyOnceWith(
      db,
      USER_ID,
      expect.any(Function)
    );
    expect(services.reorderCollections).toHaveBeenCalledExactlyOnceWith(TX, {
      ids: [36, 35],
      storeId: 7,
    });
    expect(services.invalidateCatalogCache).toHaveBeenCalledExactlyOnceWith(7);
  });
});

describe("collection router: refusals", () => {
  test.each([
    ["list", undefined, services.listCollections],
    ["get", { id: 33 }, services.getCollection],
    [
      "create",
      { nameEn: null, nameEs: "Ojo turco" },
      services.createCollection,
    ],
    ["update", makeUpdateInput(), services.updateCollection],
    ["delete", { id: 32 }, services.deleteCollection],
    ["reorder", { ids: [36, 35] }, services.reorderCollections],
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

  test.each([
    ["list", undefined],
    ["get", { id: 33 }],
    ["create", { nameEn: null, nameEs: "Ojo turco" }],
    ["update", makeUpdateInput()],
    ["delete", { id: 32 }],
    ["reorder", { ids: [36, 35] }],
  ] as const)(
    "%s by a signed-out caller is UNAUTHORIZED, before the login is read",
    async (name, input) => {
      const { run } = setup({ signedIn: false });

      await expect(run(name, input)).rejects.toMatchObject({
        code: "UNAUTHORIZED",
        message: "Unauthorized",
      });
      expect(services.findAdminStore).not.toHaveBeenCalled();
      expect(services.withAdmin).not.toHaveBeenCalled();
    }
  );

  test.each([
    // No Spanish name.
    ["create", { nameEn: null, nameEs: "  " }],
    // An address the site answers itself.
    ["update", makeUpdateInput({ slug: "productos" })],
    // An article twice.
    ["update", makeUpdateInput({ productIds: [12, 12] })],
    // More articles than a list holds.
    [
      "update",
      makeUpdateInput({
        productIds: Array.from({ length: 61 }, (_, at) => at + 1),
      }),
    ],
    // English texts without the English name their row needs.
    ["update", makeUpdateInput({ descriptionEn: "To give." })],
    ["reorder", { ids: [36, 36] }],
    ["reorder", { ids: [] }],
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
