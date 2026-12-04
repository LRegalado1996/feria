import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { UpdateCollectionValues } from "@/lib/schemas/collection";
import type { CreatePageValues } from "@/lib/schemas/page";
import { type DatabaseClient, db } from "@/server/db";
import {
  category,
  collection,
  collectionProduct,
  product,
} from "@/server/db/schema";
import { onlyIds, theStoreId, uniqueTag } from "@/server/test/one-store";
import {
  backendPid,
  deferred,
  readyOrFailed,
  releaseHeldWriters,
  releaseOnTeardown,
  waitUntilAdvisoryBlocked,
  waitUntilBlockedBy,
} from "@/server/test/two-writers";

import { createCategory } from "./category";
import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  reorderCollections,
  updateCollection,
} from "./collection";
import { createPage, updatePage } from "./page-settings";
import { createProduct, deleteProduct } from "./product";

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: "test",
  },
}));

// The deployment's Blob store (FER-011): covers it uploaded live in its
// `local/cover/` folder. Nothing here reaches the real store.
const BLOB_STORE = {
  host: "integration.public.blob.vercel-storage.com",
  namespace: "local",
  token: "vercel_blob_rw_Integration_synthetic",
} as const;

/** An address of an upload for covers that no other call gave. */
function coverUpload() {
  return `https://${BLOB_STORE.host}/local/cover/${randomUUID()}.webp`;
}

const ROLLED_BACK = "Rolled back on purpose: this test keeps nothing";

// The store is shared (`theStoreId`): what this file created is deleted by
// id after each test. A list takes its words and its articles' places with
// it; an article goes before its category, which refuses to go while it
// holds one.
const created = {
  categoryIds: [] as number[],
  collectionIds: [] as number[],
  productIds: [] as number[],
};

afterEach(async () => {
  await releaseHeldWriters();
  await db
    .delete(collection)
    .where(inArray(collection.id, created.collectionIds.splice(0)));
  await db
    .delete(product)
    .where(inArray(product.id, created.productIds.splice(0)));
  await db
    .delete(category)
    .where(inArray(category.id, created.categoryIds.splice(0)));
});

async function addList(
  storeId: number,
  nameEs: string,
  nameEn: string | null = null
) {
  const row = await db.transaction(
    async (tx) =>
      await createCollection(tx, { storeId, values: { nameEn, nameEs } })
  );
  created.collectionIds.push(row.id);

  return row;
}

async function addCategory(storeId: number, nameEs: string) {
  const row = await db.transaction(
    async (tx) =>
      await createCategory(tx, { storeId, values: { nameEn: null, nameEs } })
  );
  created.categoryIds.push(row.id);

  return row;
}

async function addArticle(storeId: number, categoryId: number, title: string) {
  const row = await createProduct(db, {
    blobStore: null,
    storeId,
    values: {
      attributeValueIds: [],
      categoryId,
      images: [],
      isAvailable: true,
      priceAmount: 25_000,
      translations: [
        {
          description: "",
          locale: "es",
          seoDescription: null,
          seoTitle: null,
          title,
        },
      ],
    },
  });
  created.productIds.push(row.id);

  return row;
}

/** A published page at `/<slug>`, off the header, named after it. */
function pageValues(slug: string): CreatePageValues {
  return {
    isPublished: true,
    nameEn: null,
    nameEs: `Página ${slug}`,
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: null,
    showInHeader: false,
    slug,
  };
}

/** A whole edit of the list `id`: every field valid, no English. */
function makeUpdate(
  id: number,
  overrides: Partial<UpdateCollectionValues> = {}
): UpdateCollectionValues {
  return {
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    id,
    isPublished: false,
    nameEn: null,
    nameEs: "Lista",
    productIds: [],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: null,
    slug: `lista-${String(id)}`,
    ...overrides,
  };
}

async function saveList(values: UpdateCollectionValues) {
  return await db.transaction(
    async (tx) =>
      await updateCollection(tx, {
        blobStore: BLOB_STORE,
        storeId: await theStoreId(tx),
        values,
      })
  );
}

/** Runs `work` on the store in a transaction that is rolled back. */
async function rolledBack(
  work: (tx: DatabaseClient, storeId: number) => Promise<void>
) {
  const run = db.transaction(async (tx) => {
    await work(tx, await theStoreId(tx));

    throw new Error(ROLLED_BACK);
  });

  // A failed expectation inside rejects with its own message instead.
  await expect(run).rejects.toThrow(ROLLED_BACK);
}

describe("lists (FER-095)", () => {
  test("a new list is a draft at the end of the store's lists, at its Spanish name's address", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const eye = await addList(storeId, `Ojo turco ${tag}`, `Evil eye ${tag}`);
    const summer = await addList(storeId, `Verano ${tag}`);

    expect(eye.slug).toBe(`ojo-turco-${tag}`);
    expect(
      onlyIds(await listCollections(db, { storeId }), [eye.id, summer.id])
    ).toEqual([
      {
        id: eye.id,
        isPublished: false,
        nameEn: `Evil eye ${tag}`,
        nameEs: `Ojo turco ${tag}`,
        position: expect.any(Number),
        productCount: 0,
        slug: `ojo-turco-${tag}`,
      },
      {
        id: summer.id,
        isPublished: false,
        nameEn: null,
        nameEs: `Verano ${tag}`,
        position: expect.any(Number),
        productCount: 0,
        slug: `verano-${tag}`,
      },
    ]);
    const [first, second] = onlyIds(await listCollections(db, { storeId }), [
      eye.id,
      summer.id,
    ]);
    expect((second?.position ?? 0) - (first?.position ?? 0)).toBe(1);
  });

  test("a save keeps its words, cover, address and articles in their order; the next replaces them", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const [ring, chain, bracelet] = [
      await addArticle(storeId, rings.id, `Anillo ${tag}`),
      await addArticle(storeId, rings.id, `Cadena ${tag}`),
      await addArticle(storeId, rings.id, `Pulsera ${tag}`),
    ];
    const list = await addList(storeId, `Ojo turco ${tag}`);
    const [computer, phone] = [coverUpload(), coverUpload()];

    await expect(
      saveList(
        makeUpdate(list.id, {
          cover: { height: 900, url: computer, width: 1600 },
          coverAltEn: "Three evil eyes",
          coverAltEs: "Tres ojos turcos",
          coverPhone: { height: 1200, url: phone, width: 900 },
          descriptionEn: "To give.",
          descriptionEs: "Para regalar.\n\nY para vos.",
          isPublished: true,
          nameEn: `Evil eye ${tag}`,
          nameEs: `Ojo turco ${tag}`,
          productIds: [bracelet.id, ring.id, chain.id],
          seoDescriptionEs: "Ojos turcos para regalar.",
          seoTitleEn: "Evil eye",
          slug: `ojos-${tag}`,
        })
      )
    ).resolves.toEqual({
      discardedImageUrls: [],
      id: list.id,
      slug: `ojos-${tag}`,
    });

    expect(await getCollection(db, { id: list.id, storeId })).toMatchObject({
      cover: {
        computer: { height: 900, url: computer, width: 1600 },
        phone: { height: 1200, url: phone, width: 900 },
      },
      coverAltEn: "Three evil eyes",
      coverAltEs: "Tres ojos turcos",
      descriptionEn: "To give.",
      descriptionEs: "Para regalar.\n\nY para vos.",
      id: list.id,
      isPublished: true,
      nameEn: `Evil eye ${tag}`,
      nameEs: `Ojo turco ${tag}`,
      productIds: [bracelet.id, ring.id, chain.id],
      seoDescriptionEn: null,
      seoDescriptionEs: "Ojos turcos para regalar.",
      seoTitleEn: "Evil eye",
      seoTitleEs: null,
      slug: `ojos-${tag}`,
    });
    expect(
      onlyIds(await listCollections(db, { storeId }), [list.id])
    ).toMatchObject([{ isPublished: true, productCount: 3 }]);

    // Without English its English words go; the articles are replaced whole,
    // and the photos it no longer shows are answered.
    await expect(
      saveList(
        makeUpdate(list.id, {
          cover: null,
          coverPhone: null,
          nameEs: `Ojo turco ${tag}`,
          productIds: [chain.id],
          slug: `ojos-${tag}`,
        })
      )
    ).resolves.toEqual({
      discardedImageUrls: [computer, phone],
      id: list.id,
      slug: `ojos-${tag}`,
    });
    expect(await getCollection(db, { id: list.id, storeId })).toMatchObject({
      cover: { computer: null, phone: null },
      descriptionEn: null,
      nameEn: null,
      productIds: [chain.id],
    });
  });

  test("its catalog is the store's articles, by Spanish title, each with what the editor shows", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const [zeta, alfa] = [
      await addArticle(storeId, rings.id, `Zeta ${tag}`),
      await addArticle(storeId, rings.id, `Alfa ${tag}`),
    ];
    const list = await addList(storeId, `Lista ${tag}`);

    const { catalog } = await getCollection(db, { id: list.id, storeId });

    // A new article is a draft until it is published: the list may hold it.

    expect(
      catalog.filter((article) =>
        [zeta.id, alfa.id].includes(article.productId)
      )
    ).toEqual([
      {
        image: null,
        isAvailable: true,
        productId: alfa.id,
        status: "draft",
        titleEn: null,
        titleEs: `Alfa ${tag}`,
      },
      {
        image: null,
        isAvailable: true,
        productId: zeta.id,
        status: "draft",
        titleEn: null,
        titleEs: `Zeta ${tag}`,
      },
    ]);
  });

  test("an article may be in many lists; deleting it takes it out of each, and deleting a list leaves its articles", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const chain = await addArticle(storeId, rings.id, `Cadena ${tag}`);
    const eye = await addList(storeId, `Ojo turco ${tag}`);
    const summer = await addList(storeId, `Verano ${tag}`);

    await saveList(makeUpdate(eye.id, { productIds: [ring.id, chain.id] }));
    await saveList(makeUpdate(summer.id, { productIds: [ring.id] }));
    await db.transaction(
      async (tx) => await deleteProduct(tx, { id: ring.id, storeId })
    );

    expect(
      (await getCollection(db, { id: eye.id, storeId })).productIds
    ).toEqual([chain.id]);
    expect(
      (await getCollection(db, { id: summer.id, storeId })).productIds
    ).toEqual([]);

    await expect(
      db.transaction(
        async (tx) => await deleteCollection(tx, { id: eye.id, storeId })
      )
    ).resolves.toEqual({ discardedImageUrls: [], id: eye.id });
    await expect(
      getCollection(db, { id: eye.id, storeId })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "List not found" });
    expect(
      await db
        .select({ id: product.id })
        .from(product)
        .where(inArray(product.id, [chain.id]))
    ).toEqual([{ id: chain.id }]);
  });

  test("an article the store does not have is NOT_FOUND, and the list keeps what it had", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const gone = await addArticle(storeId, rings.id, `Borrado ${tag}`);
    const list = await addList(storeId, `Lista ${tag}`);
    await saveList(makeUpdate(list.id, { productIds: [ring.id] }));
    await db.transaction(
      async (tx) => await deleteProduct(tx, { id: gone.id, storeId })
    );

    await expect(
      saveList(
        makeUpdate(list.id, {
          isPublished: true,
          productIds: [gone.id, ring.id],
        })
      )
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
    expect(await getCollection(db, { id: list.id, storeId })).toMatchObject({
      isPublished: false,
      productIds: [ring.id],
    });
  });

  test("reorders every list of the store at once, and refuses an order that leaves one out", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const [first, second, third] = [
      await addList(storeId, `Uno ${tag}`),
      await addList(storeId, `Dos ${tag}`),
      await addList(storeId, `Tres ${tag}`),
    ];
    const own = [first.id, second.id, third.id];
    // Whatever else the store holds keeps its place, before the test's own.
    const others = (await listCollections(db, { storeId }))
      .map((row) => row.id)
      .filter((id) => !own.includes(id));

    await db.transaction(
      async (tx) =>
        await reorderCollections(tx, {
          ids: [...others, third.id, first.id, second.id],
          storeId,
        })
    );

    expect(
      onlyIds(await listCollections(db, { storeId }), own).map((row) => row.id)
    ).toEqual([third.id, first.id, second.id]);
    await expect(
      db.transaction(
        async (tx) =>
          await reorderCollections(tx, {
            ids: [...others, third.id, first.id],
            storeId,
          })
      )
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Give every list of the store, once each",
    });
  });

  test("the database refuses an article twice in a list, two at one place, a place past the list's limit, and two lists at one address", async () => {
    await rolledBack(async (tx, storeId) => {
      const tag = uniqueTag();
      const rings = await createCategory(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Anillos ${tag}` },
      });
      const list = await createCollection(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Lista ${tag}` },
      });
      const [ring, chain] = await tx
        .insert(product)
        .values([
          { categoryId: rings.id, slug: `anillo-${tag}`, storeId },
          { categoryId: rings.id, slug: `cadena-${tag}`, storeId },
        ])
        .returning({ id: product.id });
      const [ringId, chainId] = [ring?.id ?? 0, chain?.id ?? 0];
      const place = (productId: number, position: number) => ({
        collectionId: list.id,
        position,
        productId,
      });
      /**
       * What the database answers a write, in a savepoint of its own so the
       * next write still runs: `null` when it took it.
       */
      const refusal = async (
        write: (savepoint: DatabaseClient) => Promise<unknown>
      ) =>
        await tx
          .transaction(async (savepoint) => {
            await write(savepoint);
          })
          .then(
            () => null,
            (error: unknown) => error
          );
      const unique = { cause: expect.objectContaining({ code: "23505" }) };

      // The same article twice, then two articles at one place.
      expect(
        await refusal(
          async (sp) =>
            await sp
              .insert(collectionProduct)
              .values([place(ringId, 0), place(ringId, 1)])
        )
      ).toMatchObject(unique);
      expect(
        await refusal(
          async (sp) =>
            await sp
              .insert(collectionProduct)
              .values([place(ringId, 0), place(chainId, 0)])
        )
      ).toMatchObject(unique);
      // The last place a list has, and the one past it.
      expect(
        await refusal(
          async (sp) =>
            await sp.insert(collectionProduct).values([place(ringId, 59)])
        )
      ).toBeNull();
      expect(
        await refusal(
          async (sp) =>
            await sp.insert(collectionProduct).values([place(chainId, 60)])
        )
      ).toMatchObject({ cause: expect.objectContaining({ code: "23514" }) });
      expect(
        await refusal(
          async (sp) =>
            await sp
              .insert(collection)
              .values({ position: 0, slug: list.slug, storeId })
        )
      ).toMatchObject(unique);
    });
  });
});

describe("one address space: categories, pages and lists (FER-095)", () => {
  test("a list cannot move onto a category's, a page's or another list's address, nor one the site answers", async () => {
    await rolledBack(async (tx, storeId) => {
      const tag = uniqueTag();
      const rings = await createCategory(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Anillos ${tag}` },
      });
      const gifts = await createPage(tx, {
        storeId,
        values: pageValues(`regalos-${tag}`),
      });
      const other = await createCollection(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Verano ${tag}` },
      });
      const list = await createCollection(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Ojo turco ${tag}` },
      });
      const move = async (slug: string) =>
        await updateCollection(tx, {
          blobStore: null,
          storeId,
          values: makeUpdate(list.id, { slug }),
        });

      for (const taken of [rings.slug, gifts.slug, other.slug]) {
        await expect(move(taken)).rejects.toMatchObject({
          code: "CONFLICT",
          message: "Another page, list or category already has that address",
        });
      }

      await expect(move("productos")).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "That address is one the site uses",
      });
      // Its own address, kept, is no conflict.
      await expect(move(list.slug)).resolves.toMatchObject({
        slug: list.slug,
      });
    });
  });

  test("a new list named like a category, a page or another list takes the next free address", async () => {
    await rolledBack(async (tx, storeId) => {
      const tag = uniqueTag();
      await createCategory(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Navidad ${tag}` },
      });
      await createPage(tx, { storeId, values: pageValues(`regalos-${tag}`) });
      const create = async (nameEs: string) =>
        await createCollection(tx, {
          storeId,
          values: { nameEn: null, nameEs },
        });

      await expect(create(`Navidad ${tag}`)).resolves.toMatchObject({
        slug: `navidad-${tag}-2`,
      });
      await expect(create(`Regalos ${tag}`)).resolves.toMatchObject({
        slug: `regalos-${tag}-2`,
      });
      await expect(create(`Regalos ${tag}`)).resolves.toMatchObject({
        slug: `regalos-${tag}-3`,
      });
    });
  });

  test("a category named like a list takes the next free address; a page can neither take nor move onto a list's", async () => {
    await rolledBack(async (tx, storeId) => {
      const tag = uniqueTag();
      const list = await createCollection(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Verano ${tag}` },
      });
      const gifts = await createPage(tx, {
        storeId,
        values: pageValues(`regalos-${tag}`),
      });

      await expect(
        createCategory(tx, {
          storeId,
          values: { nameEn: null, nameEs: `Verano ${tag}` },
        })
      ).resolves.toMatchObject({ slug: `verano-${tag}-2` });
      await expect(
        createPage(tx, { storeId, values: pageValues(list.slug) })
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(
        updatePage(tx, {
          storeId,
          values: { ...pageValues(list.slug), id: gifts.id },
        })
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Another page, list or category already has that address",
      });
    });
  });
});

describe("list writes under two writers", () => {
  test("two lists created at once with the same name each get their own address and place", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const held = deferred();
    const locked = deferred<number>();
    const values = { nameEn: null, nameEs: `Ojo turco ${tag}` };
    const first = db.transaction(async (tx) => {
      const row = await createCollection(tx, { storeId, values });
      created.collectionIds.push(row.id);
      locked.resolve(await backendPid(tx));
      await held.promise;

      return row;
    });
    // Teardown releases the holder and waits for both writers before it
    // reads the ids to delete, whatever ended the test.
    const writers: Promise<unknown>[] = [first];
    releaseOnTeardown(
      () => {
        held.resolve(undefined);
      },
      async () => await Promise.allSettled(writers)
    );
    const holder = await readyOrFailed(locked.promise, first);
    const waiting = deferred<number>();
    const second = db.transaction(async (tx) => {
      waiting.resolve(await backendPid(tx));
      const row = await createCollection(tx, { storeId, values });
      created.collectionIds.push(row.id);

      return row;
    });
    writers.push(second);

    try {
      // Without the locks both would read the address as free, and the
      // second would fail on the unique index.
      await waitUntilAdvisoryBlocked(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    const [one, two] = await Promise.all([first, second]);
    expect([one.slug, two.slug]).toEqual([
      `ojo-turco-${tag}`,
      `ojo-turco-${tag}-2`,
    ]);
    const [placed, next] = onlyIds(await listCollections(db, { storeId }), [
      one.id,
      two.id,
    ]);
    expect((next?.position ?? 0) - (placed?.position ?? 0)).toBe(1);
  });

  test("a list moved onto the address a category is taking waits for it, then finds it taken", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const list = await addList(storeId, `Lista ${tag}`);
    const held = deferred();
    const locked = deferred<number>();
    const first = db.transaction(async (tx) => {
      const row = await createCategory(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Ofertas ${tag}` },
      });
      created.categoryIds.push(row.id);
      locked.resolve(await backendPid(tx));
      await held.promise;

      return row;
    });
    const writers: Promise<unknown>[] = [first];
    releaseOnTeardown(
      () => {
        held.resolve(undefined);
      },
      async () => await Promise.allSettled(writers)
    );
    const holder = await readyOrFailed(locked.promise, first);
    const waiting = deferred<number>();
    const second = db.transaction(async (tx) => {
      waiting.resolve(await backendPid(tx));

      return await updateCollection(tx, {
        blobStore: null,
        storeId,
        values: makeUpdate(list.id, { slug: `ofertas-${tag}` }),
      });
    });
    writers.push(second);

    try {
      // The save reads the address space under the categories' lock: it
      // waits for the category, then sees its address taken. Without the
      // lock it would read the address as free and both would hold it.
      await waitUntilAdvisoryBlocked(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    const [category, moved] = await Promise.allSettled([first, second]);

    expect(category).toMatchObject({
      status: "fulfilled",
      value: { slug: `ofertas-${tag}` },
    });
    expect(moved).toMatchObject({
      reason: {
        code: "CONFLICT",
        message: "Another page, list or category already has that address",
      },
      status: "rejected",
    });
  });

  test("a category created while a list takes its name's address waits for it, then takes the next free one", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const list = await addList(storeId, `Lista ${tag}`);
    const held = deferred();
    const locked = deferred<number>();
    const first = db.transaction(async (tx) => {
      const saved = await updateCollection(tx, {
        blobStore: null,
        storeId,
        values: makeUpdate(list.id, { slug: `ofertas-${tag}` }),
      });
      locked.resolve(await backendPid(tx));
      await held.promise;

      return saved;
    });
    const writers: Promise<unknown>[] = [first];
    releaseOnTeardown(
      () => {
        held.resolve(undefined);
      },
      async () => await Promise.allSettled(writers)
    );
    const holder = await readyOrFailed(locked.promise, first);
    const waiting = deferred<number>();
    const second = db.transaction(async (tx) => {
      waiting.resolve(await backendPid(tx));
      const row = await createCategory(tx, {
        storeId,
        values: { nameEn: null, nameEs: `Ofertas ${tag}` },
      });
      created.categoryIds.push(row.id);

      return row;
    });
    writers.push(second);

    try {
      await waitUntilAdvisoryBlocked(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    await expect(first).resolves.toMatchObject({ slug: `ofertas-${tag}` });
    await expect(second).resolves.toMatchObject({
      slug: `ofertas-${tag}-2`,
    });
  });

  test("an article deleted while a save names it: the save waits, then answers NOT_FOUND, not a foreign key's failure", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const list = await addList(storeId, `Lista ${tag}`);
    const held = deferred();
    const locked = deferred<number>();
    const first = db.transaction(async (tx) => {
      const deleted = await deleteProduct(tx, { id: ring.id, storeId });
      locked.resolve(await backendPid(tx));
      await held.promise;

      return deleted;
    });
    const writers: Promise<unknown>[] = [first];
    releaseOnTeardown(
      () => {
        held.resolve(undefined);
      },
      async () => await Promise.allSettled(writers)
    );
    const holder = await readyOrFailed(locked.promise, first);
    const waiting = deferred<number>();
    const second = db.transaction(async (tx) => {
      waiting.resolve(await backendPid(tx));

      return await updateCollection(tx, {
        blobStore: null,
        storeId,
        values: makeUpdate(list.id, { productIds: [ring.id] }),
      });
    });
    writers.push(second);

    try {
      // The save holds its articles before it writes: it waits for the
      // deletion, then finds the article gone. Without that hold it would
      // read the article as there and fail on the foreign key instead.
      await waitUntilBlockedBy(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    const [deleted, saved] = await Promise.allSettled([first, second]);

    expect(deleted.status).toBe("fulfilled");
    expect(saved).toMatchObject({
      reason: { code: "NOT_FOUND", message: "Article not found" },
      status: "rejected",
    });
    expect(
      (await getCollection(db, { id: list.id, storeId })).productIds
    ).toEqual([]);
  });

  test("control: an article deleted after the save committed leaves the list without it", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const list = await addList(storeId, `Lista ${tag}`);

    await saveList(makeUpdate(list.id, { productIds: [ring.id] }));
    await db.transaction(
      async (tx) => await deleteProduct(tx, { id: ring.id, storeId })
    );

    expect(
      (await getCollection(db, { id: list.id, storeId })).productIds
    ).toEqual([]);
  });

  test("control: a list and a category named alike one after the other take their own addresses", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const list = await addList(storeId, `Ofertas ${tag}`);
    const offers = await addCategory(storeId, `Ofertas ${tag}`);

    expect([list.slug, offers.slug]).toEqual([
      `ofertas-${tag}`,
      `ofertas-${tag}-2`,
    ]);
  });
});
