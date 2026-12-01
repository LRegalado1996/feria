import { describe, expect, test } from "vitest";

import type { UpdateCollectionValues } from "@/lib/schemas/collection";
import {
  collection,
  collectionProduct,
  collectionTranslation,
  product,
  productImage,
} from "@/server/db/schema";
import { createMockDatabase } from "@/server/test/context";
import { renderOrderBy, renderQuery } from "@/server/test/render-sql";

import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  reorderCollections,
  updateCollection,
} from "./collection";

// The rules on real rows (the address space both ways, the articles in
// their order, two writers at once) are `collection.integration.test.ts`'s;
// here, what each function asks the database and what it makes of it.

const STORE_ID = 3;

// The deployment's Blob store (FER-011) and cover uploads in its folder.
const BLOB_STORE = {
  host: "store9.public.blob.vercel-storage.com",
  namespace: "qa",
  token: "vercel_blob_rw_Store9_s3cretPart",
} as const;
const coverUpload = (id: string) =>
  `https://${BLOB_STORE.host}/qa/cover/${id}.webp`;
const OLD_COMPUTER = coverUpload("11111111-1111-4111-8111-111111111111");
const OLD_PHONE = coverUpload("22222222-2222-4222-8222-222222222222");
const NEW_COMPUTER = coverUpload("0f8e2b9c-1d2a-4b3c-8d4e-5f6a7b8c9d0e");

const ADVISORY = "select pg_advisory_xact_lock(hashtext($1))";
const LISTS_LOCK = { params: [`collection:${STORE_ID}`], sql: ADVISORY };
const CATEGORIES_LOCK = { params: [`category:${STORE_ID}`], sql: ADVISORY };

const FIND_SQL = '("collection"."id" = $1 and "collection"."storeId" = $2)';
const STORE_LISTS_SQL = '"collection"."storeId" = $1';
const OTHER_LISTS_SQL =
  '("collection"."storeId" = $1 and "collection"."id" <> $2)';
const CATEGORIES_SQL = '"category"."storeId" = $1';
const PAGES_SQL = '"page"."storeId" = $1';
const MEMBERS_SQL = '"collection_product"."collectionId" = $1';
const CATALOG_SQL = '"product"."storeId" = $1';
const ARTICLES_SQL =
  '("product"."storeId" = $1 and "product"."id" in ($2, $3))';

/** The words of a list in one language, every text but the name blank. */
function makeTexts(
  collectionId: number,
  locale: "en" | "es",
  name: string,
  overrides: Record<string, string | null> = {}
) {
  return {
    collectionId,
    coverAlt: null,
    description: null,
    locale,
    name,
    seoDescription: null,
    seoTitle: null,
    ...overrides,
  };
}

/** A list's whole edit: every field valid, no English, the cover left out. */
function makeUpdate(
  overrides: Partial<UpdateCollectionValues> = {}
): UpdateCollectionValues {
  return {
    coverAltEn: null,
    coverAltEs: "Tres ojos turcos",
    descriptionEn: null,
    descriptionEs: "Para regalar.",
    id: 4,
    isPublished: true,
    nameEn: null,
    nameEs: "Ojo turco",
    productIds: [12, 9],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: "Ojo turco | LR Market",
    slug: "ojo-turco",
    ...overrides,
  };
}

/** The stored list an update finds, row-locked. */
function makeStored(
  overrides: Partial<{
    coverPhoneUrl: string | null;
    coverUrl: string | null;
    slug: string;
  }> = {}
) {
  return {
    coverPhoneUrl: null,
    coverUrl: null,
    id: 4,
    slug: "ojo-turco",
    ...overrides,
  };
}

/**
 * The mock database answering each read by the `where` it sends (rendered
 * SQL text), so an answer reaches only the query it is for: a read that
 * ends in `.for`, `.orderBy` or `.groupBy` answers by the `where` just
 * before it. The first photos answer `images`; writes answer `inserted`
 * and `deleted` rows.
 */
function setup({
  deleted = [],
  images = [],
  inserted = [{ id: 40, slug: "ojo-turco" }],
  reads = {},
}: {
  deleted?: unknown[];
  images?: unknown[];
  inserted?: unknown[];
  reads?: Record<string, unknown[]>;
} = {}) {
  const db = createMockDatabase();
  const lastWhere = () =>
    renderQuery(db.$["select.where"].mock.calls.at(-1)?.[0]).sql;
  const answer = (sql: string) => reads[sql] ?? [];

  db.$["select.where"].mockImplementation(
    async (where: unknown) =>
      await Promise.resolve(answer(renderQuery(where).sql))
  );

  for (const step of [
    "select.for",
    "select.orderBy",
    "select.groupBy",
  ] as const) {
    db.$[step].mockImplementation(
      async () => await Promise.resolve(answer(lastWhere()))
    );
  }

  db.$["selectDistinctOn.orderBy"].mockResolvedValue(images);
  db.$["insert.returning"].mockResolvedValue(inserted);
  db.$["delete.returning"].mockResolvedValue(deleted);

  return {
    db,
    /** Every statement `execute` ran: the advisory locks, in order. */
    executed: () =>
      db.$.execute.mock.calls.map(([statement]) => renderQuery(statement)),
    /** What each insert wrote, by table. */
    insertsInto: (table: unknown) =>
      db.$.insert.mock.calls.flatMap(([into], index) =>
        into === table ? [db.$["insert.values"].mock.calls[index]?.[0]] : []
      ),
    /** The row locks the reads took, in order. */
    locks: () => db.$["select.for"].mock.calls,
    /** The `where` of every plain read, as SQL and parameters, in order. */
    wheres: () =>
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where)),
  };
}

describe("listCollections", () => {
  test("lists the store's lists in their order, named by language, with their article counts", async () => {
    const { db, wheres } = setup({
      reads: {
        [STORE_LISTS_SQL]: [
          {
            id: 8,
            isPublished: true,
            position: 0,
            productCount: 12,
            slug: "ojo-turco",
          },
          {
            id: 6,
            isPublished: false,
            position: 1,
            productCount: 0,
            slug: "verano",
          },
        ],
        '"collection_translation"."collectionId" in ($1, $2)': [
          makeTexts(8, "es", "Ojo turco"),
          makeTexts(8, "en", "Evil eye"),
          makeTexts(6, "es", "Verano"),
        ],
      },
    });

    await expect(
      listCollections(db as never, { storeId: STORE_ID })
    ).resolves.toEqual([
      {
        id: 8,
        isPublished: true,
        nameEn: "Evil eye",
        nameEs: "Ojo turco",
        position: 0,
        productCount: 12,
        slug: "ojo-turco",
      },
      {
        id: 6,
        isPublished: false,
        nameEn: null,
        nameEs: "Verano",
        position: 1,
        productCount: 0,
        slug: "verano",
      },
    ]);
    expect(wheres()).toEqual([
      { params: [STORE_ID], sql: STORE_LISTS_SQL },
      {
        params: [8, 6],
        sql: '"collection_translation"."collectionId" in ($1, $2)',
      },
    ]);
    // Each list's articles counted beside it, in one statement.
    expect(db.$["select.leftJoin"].mock.calls[0]?.[0]).toBe(collectionProduct);
    expect(renderQuery(db.$["select.leftJoin"].mock.calls[0]?.[1])).toEqual({
      params: [],
      sql: '"collection_product"."collectionId" = "collection"."id"',
    });
    expect(db.$["select.groupBy"]).toHaveBeenCalledExactlyOnceWith(
      collection.id
    );
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"collection"."position" asc, "collection"."id" asc'
    );
  });

  test("a list with no words at all has an empty Spanish name", async () => {
    const { db } = setup({
      reads: {
        [STORE_LISTS_SQL]: [
          {
            id: 8,
            isPublished: false,
            position: 0,
            productCount: 0,
            slug: "lista",
          },
        ],
      },
    });

    await expect(
      listCollections(db as never, { storeId: STORE_ID })
    ).resolves.toMatchObject([{ id: 8, nameEn: null, nameEs: "" }]);
  });

  test("reads no words for a store without lists", async () => {
    const { db } = setup();

    await expect(
      listCollections(db as never, { storeId: STORE_ID })
    ).resolves.toEqual([]);
    expect(db.$["select.from"]).toHaveBeenCalledExactlyOnceWith(collection);
  });
});

describe("getCollection", () => {
  /** A stored list, its cover whole. */
  const FOUND = {
    coverHeight: 900,
    coverPhoneHeight: null,
    coverPhoneUrl: null,
    coverPhoneWidth: null,
    coverUrl: OLD_COMPUTER,
    coverWidth: 1600,
    id: 4,
    isPublished: true,
    slug: "ojo-turco",
  };

  test("reads the list whole in one read-only snapshot: its words, cover, articles in order and the store's articles", async () => {
    const { db, wheres } = setup({
      images: [
        { height: 1000, productId: 12, url: "/seed/ring-1.jpg", width: 800 },
      ],
      reads: {
        [CATALOG_SQL]: [
          {
            isAvailable: true,
            productId: 9,
            status: "published",
            titleEn: "Bracelet",
            titleEs: "Pulsera",
          },
          {
            isAvailable: false,
            productId: 12,
            status: "draft",
            titleEn: null,
            titleEs: null,
          },
        ],
        [FIND_SQL]: [FOUND],
        [MEMBERS_SQL]: [{ productId: 12 }, { productId: 9 }],
        '"collection_translation"."collectionId" in ($1)': [
          makeTexts(4, "es", "Ojo turco", {
            coverAlt: "Tres ojos turcos",
            description: "Para regalar.",
            seoDescription: "Ojos turcos para regalar.",
            seoTitle: "Ojo turco",
          }),
          makeTexts(4, "en", "Evil eye", { description: "To give." }),
        ],
      },
    });

    await expect(
      getCollection(db as never, { id: 4, storeId: STORE_ID })
    ).resolves.toEqual({
      catalog: [
        {
          image: null,
          isAvailable: true,
          productId: 9,
          status: "published",
          titleEn: "Bracelet",
          titleEs: "Pulsera",
        },
        {
          image: { height: 1000, url: "/seed/ring-1.jpg", width: 800 },
          isAvailable: false,
          productId: 12,
          status: "draft",
          titleEn: null,
          titleEs: "",
        },
      ],
      cover: {
        computer: { height: 900, url: OLD_COMPUTER, width: 1600 },
        phone: null,
      },
      coverAltEn: null,
      coverAltEs: "Tres ojos turcos",
      descriptionEn: "To give.",
      descriptionEs: "Para regalar.",
      id: 4,
      isPublished: true,
      nameEn: "Evil eye",
      nameEs: "Ojo turco",
      productIds: [12, 9],
      seoDescriptionEn: null,
      seoDescriptionEs: "Ojos turcos para regalar.",
      seoTitleEn: null,
      seoTitleEs: "Ojo turco",
      slug: "ojo-turco",
    });
    expect(db.$.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { accessMode: "read only", isolationLevel: "repeatable read" }
    );
    expect(wheres()).toEqual([
      { params: [4, STORE_ID], sql: FIND_SQL },
      { params: [4], sql: '"collection_translation"."collectionId" in ($1)' },
      { params: [4], sql: MEMBERS_SQL },
      { params: [STORE_ID], sql: CATALOG_SQL },
    ]);
    // The articles in the list's order; the store's by Spanish title.
    expect(
      db.$["select.orderBy"].mock.calls.map((call) => renderOrderBy(call))
    ).toEqual([
      '"collection_product"."position" asc',
      '"product_translation"."title" asc, "product"."id" asc',
    ]);
    // Each title of its own language, beside the article.
    expect(
      db.$["select.leftJoin"].mock.calls.map(([, on]) => renderQuery(on))
    ).toEqual([
      {
        params: ["es"],
        sql: '("product_translation"."productId" = "product"."id" and "product_translation"."locale" = $1)',
      },
      {
        params: ["en"],
        sql: '("english_title"."productId" = "product"."id" and "english_title"."locale" = $1)',
      },
    ]);
    // Each article's first photo, by its place, the id breaking ties.
    expect(db.$["selectDistinctOn.from"]).toHaveBeenCalledExactlyOnceWith(
      productImage
    );
    expect(
      renderQuery(db.$["selectDistinctOn.where"].mock.calls[0]?.[0])
    ).toEqual({ params: [STORE_ID], sql: CATALOG_SQL });
    expect(renderOrderBy(db.$["selectDistinctOn.orderBy"].mock.calls[0])).toBe(
      '"product_image"."productId" asc, "product_image"."position" asc, "product_image"."id" asc'
    );
  });

  test("a list with Spanish words only reads no English; a store without articles reads no photos", async () => {
    const { db } = setup({
      reads: {
        [FIND_SQL]: [
          { ...FOUND, coverHeight: null, coverUrl: null, coverWidth: null },
        ],
        '"collection_translation"."collectionId" in ($1)': [
          makeTexts(4, "es", "Ojo turco"),
        ],
      },
    });

    await expect(
      getCollection(db as never, { id: 4, storeId: STORE_ID })
    ).resolves.toMatchObject({
      catalog: [],
      cover: { computer: null, phone: null },
      coverAltEn: null,
      descriptionEn: null,
      nameEn: null,
      nameEs: "Ojo turco",
      productIds: [],
      seoDescriptionEn: null,
      seoTitleEn: null,
    });
    expect(db.$.selectDistinctOn).not.toHaveBeenCalled();
  });

  test("another store's list, or one that is gone, is NOT_FOUND, reading nothing else", async () => {
    const { db } = setup();

    await expect(
      getCollection(db as never, { id: 4, storeId: STORE_ID })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "List not found" });
    expect(db.$["select.from"]).toHaveBeenCalledExactlyOnceWith(collection);
  });
});

describe("createCollection", () => {
  test("takes the lists' then the categories' lock, goes last, at the first address free of the store's", async () => {
    const { db, executed, insertsInto, wheres } = setup({
      inserted: [{ id: 40, slug: "ojo-turco-3" }],
      reads: {
        [CATEGORIES_SQL]: [{ slug: "ojo-turco-2" }],
        [PAGES_SQL]: [{ slug: "regalos" }],
        [STORE_LISTS_SQL]: [
          { position: 0, slug: "ojo-turco" },
          { position: 4, slug: "verano" },
        ],
      },
    });

    await expect(
      createCollection(db as never, {
        storeId: STORE_ID,
        values: { nameEn: "Evil eye", nameEs: "Ojo turco" },
      })
    ).resolves.toEqual({ id: 40, slug: "ojo-turco-3" });

    expect(executed()).toEqual([LISTS_LOCK, CATEGORIES_LOCK]);
    // Both locks are held before anything is read.
    expect(db.$.execute.mock.invocationCallOrder[1] ?? 0).toBeLessThan(
      db.$["select.where"].mock.invocationCallOrder[0] ?? 0
    );
    expect(wheres()).toEqual([
      // Its place, after the store's lists.
      { params: [STORE_ID], sql: STORE_LISTS_SQL },
      // The address space the categories, pages and lists share.
      { params: [STORE_ID], sql: CATEGORIES_SQL },
      { params: [STORE_ID], sql: PAGES_SQL },
      { params: [STORE_ID], sql: STORE_LISTS_SQL },
    ]);
    expect(insertsInto(collection)).toEqual([
      { position: 5, slug: "ojo-turco-3", storeId: STORE_ID },
    ]);
    expect(db.$["insert.returning"]).toHaveBeenCalledExactlyOnceWith({
      id: collection.id,
      slug: collection.slug,
    });
    expect(insertsInto(collectionTranslation)).toEqual([
      [makeTexts(40, "es", "Ojo turco"), makeTexts(40, "en", "Evil eye")],
    ]);
    // Both languages written: no English row to take away.
    expect(db.$.delete).not.toHaveBeenCalled();
  });

  test("the store's first list goes first, at its name's address, with Spanish words only", async () => {
    const { db, insertsInto } = setup({
      inserted: [{ id: 40, slug: "verano" }],
    });

    await createCollection(db as never, {
      storeId: STORE_ID,
      values: { nameEn: null, nameEs: "Verano" },
    });

    expect(insertsInto(collection)).toEqual([
      { position: 0, slug: "verano", storeId: STORE_ID },
    ]);
    expect(insertsInto(collectionTranslation)).toEqual([
      [makeTexts(40, "es", "Verano")],
    ]);
    expect(db.$.delete).toHaveBeenCalledExactlyOnceWith(collectionTranslation);
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [40, "en"],
      sql: '("collection_translation"."collectionId" = $1 and "collection_translation"."locale" = $2)',
    });
  });

  test.each([
    ["Productos", "productos-2"],
    ["Promos", "promos-2"],
    ["¡¡¡", "lista"],
  ])(
    "gives %s the address %s: never one the site answers, and a readable one",
    async (nameEs, slug) => {
      const { db, insertsInto } = setup();

      await createCollection(db as never, {
        storeId: STORE_ID,
        values: { nameEn: null, nameEs },
      });

      expect(insertsInto(collection)).toEqual([
        { position: 0, slug, storeId: STORE_ID },
      ]);
    }
  );

  test("fails loudly when the insert returns no row, writing no words", async () => {
    const { db } = setup({ inserted: [] });

    await expect(
      createCollection(db as never, {
        storeId: STORE_ID,
        values: { nameEn: null, nameEs: "Verano" },
      })
    ).rejects.toThrow("Inserting a list returned no row");
    expect(db.$.insert.mock.calls).toEqual([[collection]]);
  });
});

describe("updateCollection", () => {
  test("saves the edit under both locks with the list held, its articles held in id order, then replaces them in the order given", async () => {
    const { db, executed, insertsInto, locks, wheres } = setup({
      reads: {
        [ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
        [FIND_SQL]: [makeStored()],
      },
    });

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(),
      })
    ).resolves.toEqual({ discardedImageUrls: [], id: 4, slug: "ojo-turco" });

    expect(executed()).toEqual([LISTS_LOCK, CATEGORIES_LOCK]);
    // The list beside a page's row of it (FER-097), which holds it FOR KEY
    // SHARE; the articles only against their deletion.
    expect(locks()).toEqual([["no key update"], ["key share"]]);
    // Its address did not change: the others' are not read.
    expect(db.$["select.from"].mock.calls).toEqual([[collection], [product]]);
    expect(wheres()).toEqual([
      { params: [4, STORE_ID], sql: FIND_SQL },
      { params: [STORE_ID, 12, 9], sql: ARTICLES_SQL },
    ]);
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"product"."id" asc'
    );
    expect(db.$["update.set"]).toHaveBeenCalledExactlyOnceWith({
      isPublished: true,
      slug: "ojo-turco",
    });
    expect(renderQuery(db.$["update.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, STORE_ID],
      sql: FIND_SQL,
    });
    expect(insertsInto(collectionTranslation)).toEqual([
      [
        makeTexts(4, "es", "Ojo turco", {
          coverAlt: "Tres ojos turcos",
          description: "Para regalar.",
          seoTitle: "Ojo turco | LR Market",
        }),
      ],
    ]);
    // Without an English name its row goes; then the articles, whole.
    expect(db.$.delete.mock.calls).toEqual([
      [collectionTranslation],
      [collectionProduct],
    ]);
    expect(
      db.$["delete.where"].mock.calls.map(([where]) => renderQuery(where))
    ).toEqual([
      {
        params: [4, "en"],
        sql: '("collection_translation"."collectionId" = $1 and "collection_translation"."locale" = $2)',
      },
      { params: [4], sql: MEMBERS_SQL },
    ]);
    expect(insertsInto(collectionProduct)).toEqual([
      [
        { collectionId: 4, position: 0, productId: 12 },
        { collectionId: 4, position: 1, productId: 9 },
      ],
    ]);
  });

  test("writes the English texts under the English name, keeping its row", async () => {
    const { db, insertsInto } = setup({
      reads: {
        [ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
        [FIND_SQL]: [makeStored()],
      },
    });

    await updateCollection(db as never, {
      blobStore: BLOB_STORE,
      storeId: STORE_ID,
      values: makeUpdate({
        coverAltEn: "Three evil eyes",
        descriptionEn: "To give.",
        nameEn: "Evil eye",
        seoDescriptionEn: "Evil eyes to give.",
        seoTitleEn: "Evil eye",
      }),
    });

    expect(insertsInto(collectionTranslation)).toEqual([
      [
        expect.objectContaining({ locale: "es" }),
        makeTexts(4, "en", "Evil eye", {
          coverAlt: "Three evil eyes",
          description: "To give.",
          seoDescription: "Evil eyes to give.",
          seoTitle: "Evil eye",
        }),
      ],
    ]);
    expect(db.$.delete.mock.calls).toEqual([[collectionProduct]]);
  });

  test("with no articles reads none, and leaves the list empty", async () => {
    const { db, insertsInto, locks } = setup({
      reads: { [FIND_SQL]: [makeStored()] },
    });

    await updateCollection(db as never, {
      blobStore: BLOB_STORE,
      storeId: STORE_ID,
      values: makeUpdate({ productIds: [] }),
    });

    expect(locks()).toEqual([["no key update"]]);
    expect(db.$["select.from"].mock.calls).toEqual([[collection]]);
    expect(db.$.delete.mock.calls.at(-1)).toEqual([collectionProduct]);
    expect(insertsInto(collectionProduct)).toEqual([]);
  });

  test("moves to an address nothing else of the store holds, its own row left out", async () => {
    const { db, wheres } = setup({
      reads: {
        [ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
        [CATEGORIES_SQL]: [{ slug: "anillos" }],
        [FIND_SQL]: [makeStored({ slug: "viejo" })],
        [OTHER_LISTS_SQL]: [{ slug: "verano" }],
        [PAGES_SQL]: [{ slug: "regalos" }],
      },
    });

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate({ slug: "ojo-turco" }),
      })
    ).resolves.toMatchObject({ slug: "ojo-turco" });
    expect(wheres().slice(1, 4)).toEqual([
      { params: [STORE_ID], sql: CATEGORIES_SQL },
      { params: [STORE_ID], sql: PAGES_SQL },
      { params: [STORE_ID, 4], sql: OTHER_LISTS_SQL },
    ]);
    expect(db.$["update.set"].mock.calls[0]?.[0]).toMatchObject({
      slug: "ojo-turco",
    });
  });

  test.each([
    ["a category", CATEGORIES_SQL],
    ["a page", PAGES_SQL],
    ["another list", OTHER_LISTS_SQL],
  ])(
    "an address %s holds is CONFLICT, before any write",
    async (_holder, holderSql) => {
      const { db } = setup({
        reads: {
          [FIND_SQL]: [makeStored({ slug: "viejo" })],
          [holderSql]: [{ slug: "ojo-turco" }],
        },
      });

      await expect(
        updateCollection(db as never, {
          blobStore: BLOB_STORE,
          storeId: STORE_ID,
          values: makeUpdate({ slug: "ojo-turco" }),
        })
      ).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Another page, list or category already has that address",
      });
      expect(db.$.update).not.toHaveBeenCalled();
      expect(db.$.delete).not.toHaveBeenCalled();
    }
  );

  test("an address the site answers itself is BAD_REQUEST, before any write", async () => {
    const { db } = setup({ reads: { [FIND_SQL]: [makeStored()] } });

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate({ slug: "productos" }),
      })
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "That address is one the site uses",
    });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("another store's list, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(),
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "List not found" });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("an article the store does not have is NOT_FOUND, and nothing changes", async () => {
    const { db } = setup({
      reads: {
        // Only one of the two is the store's: deleted, or another store's.
        [ARTICLES_SQL]: [{ id: 9 }],
        [FIND_SQL]: [makeStored()],
      },
    });

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(),
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
    expect(db.$.update).not.toHaveBeenCalled();
    expect(db.$.delete).not.toHaveBeenCalled();
    expect(db.$.insert).not.toHaveBeenCalled();
  });

  test.each([
    ["an article twice", [12, 9, 12]],
    [
      "more articles than a list holds",
      Array.from({ length: 61 }, (_, at) => at + 1),
    ],
  ])(
    "refuses %s as BAD_REQUEST before taking any lock",
    async (_case, productIds) => {
      const { db, executed } = setup();

      await expect(
        updateCollection(db as never, {
          blobStore: BLOB_STORE,
          storeId: STORE_ID,
          values: makeUpdate({ productIds }),
        })
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Give each article once, 60 at most",
      });
      expect(executed()).toEqual([]);
      expect(db.$.select).not.toHaveBeenCalled();
    }
  );

  test("takes sixty articles, the most a list holds", async () => {
    const productIds = Array.from({ length: 60 }, (_, at) => at + 1);
    const { db, insertsInto } = setup({
      reads: { [FIND_SQL]: [makeStored()] },
    });
    db.$["select.for"].mockImplementation(
      async (lock: unknown) =>
        await Promise.resolve(
          lock === "key share"
            ? productIds.map((id) => ({ id }))
            : [makeStored()]
        )
    );

    await updateCollection(db as never, {
      blobStore: BLOB_STORE,
      storeId: STORE_ID,
      values: makeUpdate({ productIds }),
    });

    const [written] = insertsInto(collectionProduct) as unknown[][];
    expect(written?.at(-1)).toEqual({
      collectionId: 4,
      position: 59,
      productId: 60,
    });
  });

  test("replaces the cover with an upload of its own, answering the files it no longer shows", async () => {
    const { db } = setup({
      reads: {
        [ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
        [FIND_SQL]: [
          makeStored({ coverPhoneUrl: OLD_PHONE, coverUrl: OLD_COMPUTER }),
        ],
      },
    });

    await expect(
      updateCollection(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate({
          cover: { height: 900, url: NEW_COMPUTER, width: 1600 },
          coverPhone: null,
        }),
      })
    ).resolves.toMatchObject({
      discardedImageUrls: [OLD_COMPUTER, OLD_PHONE],
    });
    expect(db.$["update.set"]).toHaveBeenCalledExactlyOnceWith({
      coverHeight: 900,
      coverPhoneHeight: null,
      coverPhoneUrl: null,
      coverPhoneWidth: null,
      coverUrl: NEW_COMPUTER,
      coverWidth: 1600,
      isPublished: true,
      slug: "ojo-turco",
    });
  });

  test("an image sent back as it is stored is kept, its slot written as sent, discarding nothing", async () => {
    const { db } = setup({
      reads: {
        [ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
        [FIND_SQL]: [
          makeStored({ coverPhoneUrl: OLD_PHONE, coverUrl: OLD_COMPUTER }),
        ],
      },
    });

    await expect(
      updateCollection(db as never, {
        blobStore: null,
        storeId: STORE_ID,
        values: makeUpdate({
          cover: { height: 900, url: OLD_COMPUTER, width: 1600 },
        }),
      })
    ).resolves.toMatchObject({ discardedImageUrls: [] });
    expect(db.$["update.set"]).toHaveBeenCalledExactlyOnceWith({
      coverHeight: 900,
      coverUrl: OLD_COMPUTER,
      coverWidth: 1600,
      isPublished: true,
      slug: "ojo-turco",
    });
  });

  test.each([
    [
      "an address from elsewhere",
      {
        cover: { height: 900, url: "https://evil.example/a.webp", width: 1600 },
      },
      BLOB_STORE,
      "A cover image must be one uploaded to this store",
    ],
    [
      "a new upload where the deployment has no Blob store",
      { cover: { height: 900, url: NEW_COMPUTER, width: 1600 } },
      null,
      "A cover image must be one uploaded to this store",
    ],
    [
      "a phone image without a computer one",
      {
        cover: null,
        coverPhone: { height: 900, url: NEW_COMPUTER, width: 600 },
      },
      BLOB_STORE,
      "A phone cover needs a computer cover",
    ],
  ])(
    "refuses %s, before any write",
    async (_case, cover, blobStore, message) => {
      const { db } = setup({ reads: { [FIND_SQL]: [makeStored()] } });

      await expect(
        updateCollection(db as never, {
          blobStore,
          storeId: STORE_ID,
          values: makeUpdate(cover),
        })
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message });
      expect(db.$.update).not.toHaveBeenCalled();
    }
  );
});

describe("deleteCollection", () => {
  test("deletes the store's list under the lists' lock and answers its cover's files", async () => {
    const { db, executed } = setup({
      deleted: [{ coverPhoneUrl: OLD_PHONE, coverUrl: OLD_COMPUTER, id: 4 }],
    });

    await expect(
      deleteCollection(db as never, { id: 4, storeId: STORE_ID })
    ).resolves.toEqual({
      discardedImageUrls: [OLD_COMPUTER, OLD_PHONE],
      id: 4,
    });
    expect(executed()).toEqual([LISTS_LOCK]);
    expect(db.$.delete).toHaveBeenCalledExactlyOnceWith(collection);
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, STORE_ID],
      sql: FIND_SQL,
    });
  });

  test("a list without a cover answers no file", async () => {
    const { db } = setup({
      deleted: [{ coverPhoneUrl: null, coverUrl: null, id: 4 }],
    });

    await expect(
      deleteCollection(db as never, { id: 4, storeId: STORE_ID })
    ).resolves.toEqual({ discardedImageUrls: [], id: 4 });
  });

  test("another store's list, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      deleteCollection(db as never, { id: 4, storeId: STORE_ID })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "List not found" });
  });
});

describe("reorderCollections", () => {
  const STORE_LISTS = [{ id: 1 }, { id: 2 }, { id: 3 }];

  test.each([
    ["one missing", [3, 1]],
    ["one twice", [3, 1, 1]],
    ["one twice in place of another", [3, 3, 1]],
    ["another store's", [3, 1, 2, 8]],
    ["another store's in place of one", [3, 1, 8]],
    ["none", []],
  ])("refuses a list with %s, updating nothing", async (_case, ids) => {
    const { db } = setup({ reads: { [STORE_LISTS_SQL]: STORE_LISTS } });

    await expect(
      reorderCollections(db as never, { ids, storeId: STORE_ID })
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Give every list of the store, once each",
    });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("gives every list its new place in one UPDATE, under the lists' lock", async () => {
    const { db, executed, wheres } = setup({
      reads: { [STORE_LISTS_SQL]: STORE_LISTS },
    });

    await expect(
      reorderCollections(db as never, { ids: [3, 1, 2], storeId: STORE_ID })
    ).resolves.toEqual({ ids: [3, 1, 2] });

    expect(executed()).toEqual([LISTS_LOCK]);
    expect(wheres()).toEqual([{ params: [STORE_ID], sql: STORE_LISTS_SQL }]);
    expect(db.$.update).toHaveBeenCalledExactlyOnceWith(collection);
    const [set] = db.$["update.set"].mock.calls[0] ?? [];
    expect(renderQuery((set as { position: unknown }).position)).toEqual({
      params: [3, 0, 1, 1, 2, 2],
      sql: 'case "collection"."id" when $1 then $2::int when $3 then $4::int when $5 then $6::int end',
    });
    expect(renderQuery(db.$["update.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, 3, 1, 2],
      sql: '("collection"."storeId" = $1 and "collection"."id" in ($2, $3, $4))',
    });
  });
});
