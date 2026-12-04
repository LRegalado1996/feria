import { describe, expect, test, vi } from "vitest";

import { PAGE_ROW_MAX } from "@/lib/page/content";
import { collection, collectionTranslation } from "@/server/db/schema";
import type * as Catalog from "@/server/services/catalog";
import { createMockDatabase } from "@/server/test/context";
import { renderOrderBy, renderQuery } from "@/server/test/render-sql";

import {
  getCollectionPage,
  listCollectionRows,
  listIndexableCollections,
  OTHER_COLLECTIONS_MAX,
} from "./collection-page";

// The cards are `catalog.test.ts`'s: here only which articles are asked.
const { loadCards } = vi.hoisted(() => ({
  loadCards: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
}));

vi.mock("@/server/services/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof Catalog>()),
  loadCards,
}));

// What it makes of real rows (a draft, another store's article, the lists'
// order) is `collection-page.integration.test.ts`'s; here, what it asks
// and makes of the answers.

const STORE_ID = 3;
const TODAY = "2026-12-05";

const FIND_SQL =
  '("collection"."storeId" = $1 and "collection"."slug" = $2 and "collection"."isPublished" = $3)';
/** The published articles of `count` lists of the store. */
function articlesSql(count: number) {
  const ids = Array.from({ length: count }, (_, at) => `$${String(at + 1)}`);

  return `("collection_product"."collectionId" in (${ids.join(", ")}) and "product"."storeId" = $${String(count + 1)} and "product"."status" = $${String(count + 2)})`;
}
/** A list that holds a published article of its own store. */
function holdsPublished(param: number) {
  return `exists (select 1 from "collection_product" inner join "product" on "product"."id" = "collection_product"."productId" where ("collection_product"."collectionId" = "collection"."id" and "product"."storeId" = "collection"."storeId" and "product"."status" = $${String(param)}))`;
}
const OTHERS_SQL = `("collection"."storeId" = $1 and "collection"."isPublished" = $2 and "collection"."id" <> $3 and ${holdsPublished(4)})`;
const PHOTOS_SQL =
  '("collection_product"."collectionId" in ($1, $2) and "product"."storeId" = $3 and "product"."status" = $4)';

type Row = Record<string, unknown>;

/** A list's row: covered, unless overridden. */
function makeList(overrides: Row = {}): Row {
  return {
    coverHeight: 960,
    coverPhoneHeight: 1200,
    coverPhoneUrl: "/seed/ring-3.jpg",
    coverPhoneWidth: 1200,
    coverUrl: "/seed/ring-2.jpg",
    coverWidth: 2400,
    id: 8,
    slug: "ojo-turco",
    ...overrides,
  };
}

/** No cover at all. */
const UNCOVERED = {
  coverHeight: null,
  coverPhoneHeight: null,
  coverPhoneUrl: null,
  coverPhoneWidth: null,
  coverUrl: null,
  coverWidth: null,
};

/** A list's words in one language. */
function makeWords(overrides: Row = {}): Row {
  return {
    collectionId: 8,
    coverAlt: null,
    description: "Collares y pulseras.\n\nPara regalar.",
    locale: "es",
    name: "Ojo turco",
    seoDescription: null,
    seoTitle: null,
    ...overrides,
  };
}

function setup({
  found = makeList(),
  others = [] as Row[],
  photos = [] as Row[],
  words = [makeWords()] as Row[],
}: {
  found?: Row | null;
  others?: Row[];
  photos?: Row[];
  words?: Row[];
} = {}) {
  const db = createMockDatabase();
  db.$["select.where"].mockImplementation(async (where: unknown) => {
    const { sql } = renderQuery(where);

    if (sql === FIND_SQL) {
      return await Promise.resolve(found ? [found] : []);
    }

    return await Promise.resolve(
      sql.startsWith('"collection_translation"."collectionId" in') ? words : []
    );
  });
  // The articles' places: the one query that ends there.
  db.$["select.orderBy"].mockResolvedValue([
    { collectionId: 8, id: 21 },
    { collectionId: 8, id: 20 },
  ]);
  db.$["select.limit"].mockResolvedValue(others);
  db.$["selectDistinctOn.orderBy"].mockResolvedValue(photos);
  loadCards.mockResolvedValue([{ id: 21 }, { id: 20 }]);

  return {
    db,
    read: async (locale: "en" | "es" = "es") =>
      await getCollectionPage(db as never, {
        currencyCode: "UYU",
        locale,
        slug: "ojo-turco",
        storeId: STORE_ID,
        today: TODAY,
      }),
  };
}

describe("getCollectionPage", () => {
  test("reads the published list at the address with its words, intro, cover and published articles in its order, from one snapshot", async () => {
    const { db, read } = setup();

    await expect(read()).resolves.toEqual({
      articles: [{ id: 21 }, { id: 20 }],
      // No words of its own for the cover: its name describes it.
      cover: {
        alt: "Ojo turco",
        computer: { height: 960, url: "/seed/ring-2.jpg", width: 2400 },
        phone: { height: 1200, url: "/seed/ring-3.jpg", width: 1200 },
      },
      description: {
        lang: "es",
        text: "Collares y pulseras.\n\nPara regalar.",
      },
      id: 8,
      lang: "es",
      name: "Ojo turco",
      others: [],
      seoDescription: null,
      seoTitle: null,
      slug: "ojo-turco",
    });
    expect(db.$.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { accessMode: "read only", isolationLevel: "repeatable read" }
    );
    // A draft is no page: only a published list is asked for.
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, "ojo-turco", true],
      sql: FIND_SQL,
    });
    // Its published articles of the store only, in the list's order.
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [8, STORE_ID, "published"],
      sql: articlesSql(1),
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"collection_product"."collectionId" asc, "collection_product"."position" asc'
    );
    expect(loadCards).toHaveBeenCalledExactlyOnceWith(db, {
      currencyCode: "UYU",
      ids: [21, 20],
      locale: "es",
      storeId: STORE_ID,
      today: TODAY,
    });
  });

  test("asks for the other published lists holding a published article, in the lists' order, six at most", async () => {
    const { db, read } = setup();

    await read();

    expect(db.$["select.from"].mock.calls.map(([table]) => table)).toEqual([
      collection,
      expect.anything(),
      collection,
      collectionTranslation,
    ]);
    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [STORE_ID, true, 8, "published"],
      sql: OTHERS_SQL,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[1])).toBe(
      '"collection"."position" asc, "collection"."id" asc'
    );
    expect(db.$["select.limit"]).toHaveBeenCalledExactlyOnceWith(
      OTHER_COLLECTIONS_MAX
    );
    expect(OTHER_COLLECTIONS_MAX).toBe(6);
  });

  test("names the lists it suggests and pictures each with its phone cover, its cover or its articles' first photo, asking photos only for those without a cover", async () => {
    const { db, read } = setup({
      others: [
        makeList({ id: 30, slug: "verano" }),
        makeList({
          coverPhoneHeight: null,
          coverPhoneUrl: null,
          coverPhoneWidth: null,
          id: 31,
          slug: "iniciales",
        }),
        makeList({ ...UNCOVERED, id: 32, slug: "dorados" }),
        makeList({ ...UNCOVERED, id: 33, slug: "sin-fotos" }),
      ],
      photos: [
        {
          collectionId: 32,
          height: 1000,
          url: "/seed/necklace-1.jpg",
          width: 800,
        },
      ],
      words: [
        makeWords(),
        makeWords({ collectionId: 30, name: "Verano" }),
        makeWords({ collectionId: 30, locale: "en", name: "Summer" }),
        makeWords({ collectionId: 31, name: "Iniciales" }),
        makeWords({ collectionId: 32, name: "Dorados" }),
        makeWords({ collectionId: 33, name: "Sin fotos" }),
      ],
    });

    await expect(read("en")).resolves.toMatchObject({
      others: [
        {
          id: 30,
          image: { height: 1200, url: "/seed/ring-3.jpg", width: 1200 },
          lang: "en",
          name: "Summer",
          slug: "verano",
        },
        {
          id: 31,
          image: { height: 960, url: "/seed/ring-2.jpg", width: 2400 },
          lang: "es",
          name: "Iniciales",
          slug: "iniciales",
        },
        {
          id: 32,
          image: { height: 1000, url: "/seed/necklace-1.jpg", width: 800 },
          lang: "es",
          name: "Dorados",
          slug: "dorados",
        },
        {
          id: 33,
          image: null,
          lang: "es",
          name: "Sin fotos",
          slug: "sin-fotos",
        },
      ],
    });
    // One read of words for the list and the ones it suggests.
    expect(renderQuery(db.$["select.where"].mock.calls[3]?.[0])).toEqual({
      params: [8, 30, 31, 32, 33],
      sql: '"collection_translation"."collectionId" in ($1, $2, $3, $4, $5)',
    });
    expect(
      renderQuery(db.$["selectDistinctOn.where"].mock.calls[0]?.[0])
    ).toEqual({ params: [32, 33, STORE_ID, "published"], sql: PHOTOS_SQL });
    expect(renderOrderBy(db.$["selectDistinctOn.orderBy"].mock.calls[0])).toBe(
      '"collection_product"."collectionId" asc, "collection_product"."position" asc, "product_image"."position" asc, "product_image"."id" asc'
    );
  });

  test.each([
    ["every suggested list covered", [makeList({ id: 30, slug: "verano" })]],
    // The card shows the phone's cover first, so its photo would go unused.
    [
      "a suggested list covered on a phone alone",
      [
        makeList({
          coverHeight: null,
          coverUrl: null,
          coverWidth: null,
          id: 30,
          slug: "verano",
        }),
      ],
    ],
    ["no list to suggest", []],
  ])("with %s, asks for no photo", async (_case, others) => {
    const { db, read } = setup({ others });

    await read();

    expect(db.$.selectDistinctOn).not.toHaveBeenCalled();
  });

  test("in English, its English words, and the cover described by them", async () => {
    const { read } = setup({
      words: [
        makeWords(),
        makeWords({
          coverAlt: "Evil eye necklaces on a table",
          description: "Necklaces and bracelets.",
          locale: "en",
          name: "Evil eye",
          seoDescription: "Evil eye jewelry.",
          seoTitle: "Evil eye charms",
        }),
      ],
    });

    await expect(read("en")).resolves.toMatchObject({
      cover: { alt: "Evil eye necklaces on a table" },
      description: { lang: "en", text: "Necklaces and bracelets." },
      lang: "en",
      name: "Evil eye",
      seoDescription: "Evil eye jewelry.",
      seoTitle: "Evil eye charms",
    });
  });

  test("in English with an English name and no English intro, the Spanish intro, marked so", async () => {
    const { read } = setup({
      words: [
        makeWords(),
        makeWords({ description: null, locale: "en", name: "Evil eye" }),
      ],
    });

    await expect(read("en")).resolves.toMatchObject({
      description: {
        lang: "es",
        text: "Collares y pulseras.\n\nPara regalar.",
      },
      lang: "en",
      name: "Evil eye",
    });
  });

  test("in English without English words, the Spanish ones, saying so", async () => {
    const { read } = setup({
      words: [
        makeWords({ seoDescription: "Dijes de ojo turco.", seoTitle: "Ojos" }),
      ],
    });

    await expect(read("en")).resolves.toMatchObject({
      description: { lang: "es" },
      lang: "es",
      name: "Ojo turco",
      seoDescription: "Dijes de ojo turco.",
      seoTitle: "Ojos",
    });
  });

  test("a list with no intro, no cover and no words at all has none of them", async () => {
    const { read } = setup({
      found: makeList(UNCOVERED),
      words: [],
    });

    await expect(read("en")).resolves.toMatchObject({
      cover: null,
      description: null,
      lang: "en",
      name: "",
    });
  });

  test("no published list there is no page, and nothing more is read", async () => {
    const { db, read } = setup({ found: null });

    await expect(read()).resolves.toBeNull();
    expect(db.$["select.where"]).toHaveBeenCalledOnce();
    expect(loadCards).not.toHaveBeenCalled();
  });
});

describe("listCollectionRows (FER-097)", () => {
  /** The store's lists 8 and 9, and the articles each shows. */
  function setupRows() {
    const db = createMockDatabase();
    db.query.collection.findMany.mockResolvedValue([
      {
        id: 8,
        slug: "ojo-turco",
        translations: [
          { locale: "es", name: "Ojo turco" },
          { locale: "en", name: "Evil eye" },
        ],
      },
      {
        id: 9,
        slug: "verano",
        translations: [{ locale: "es", name: "Verano" }],
      },
    ]);
    // One more than a row holds in the first list; none in the second.
    db.$["select.orderBy"].mockResolvedValue(
      Array.from({ length: PAGE_ROW_MAX + 1 }, (_, at) => ({
        collectionId: 8,
        id: 100 + at,
      }))
    );

    return {
      db,
      read: async (collectionIds: readonly number[] = [9, 8, 7]) =>
        await listCollectionRows(db as never, {
          collectionIds,
          locale: "en",
          storeId: STORE_ID,
        }),
    };
  }

  test("answers each published list with its name, its page and its first published articles in its order, as many as a row holds", async () => {
    const { db, read } = setupRows();

    await expect(read()).resolves.toEqual([
      {
        articleIds: Array.from({ length: PAGE_ROW_MAX }, (_, at) => 100 + at),
        id: 8,
        lang: "en",
        name: "Evil eye",
        path: "/ojo-turco",
      },
      // No English name: the Spanish one, saying so. Nothing to show.
      {
        articleIds: [],
        id: 9,
        lang: "es",
        name: "Verano",
        path: "/verano",
      },
    ]);
    // Only the store's published lists among those asked for.
    const [query] = db.query.collection.findMany.mock.calls[0] ?? [];
    expect(renderQuery((query as { where: unknown }).where)).toEqual({
      params: [STORE_ID, true, 9, 8, 7],
      sql: '("collection"."storeId" = $1 and "collection"."isPublished" = $2 and "collection"."id" in ($3, $4, $5))',
    });
    // The articles of those alone: list 7, a draft, was asked for too.
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [8, 9, STORE_ID, "published"],
      sql: articlesSql(2),
    });
  });

  test("a page whose lists are all drafts reads no articles", async () => {
    const { db, read } = setupRows();
    db.query.collection.findMany.mockResolvedValue([]);

    await expect(read()).resolves.toEqual([]);
    expect(db.$.select).not.toHaveBeenCalled();
  });

  test("a page with no list's row reads nothing", async () => {
    const { db, read } = setupRows();

    await expect(read([])).resolves.toEqual([]);
    expect(db.query.collection.findMany).not.toHaveBeenCalled();
    expect(db.$.select).not.toHaveBeenCalled();
  });
});

describe("listIndexableCollections", () => {
  test("lists the published lists holding a published article, in their order, named in the language asked or Spanish, dated by their latest change", async () => {
    const db = createMockDatabase();
    const saved = new Date("2026-12-01T12:00:00.000Z");
    const renamed = new Date("2026-12-02T09:00:00.000Z");
    db.$["select.orderBy"].mockResolvedValue([
      { id: 9, slug: "verano", updatedAt: saved },
      { id: 8, slug: "ojo-turco", updatedAt: renamed },
    ]);
    db.$["select.where"].mockImplementation(async (where: unknown) =>
      renderQuery(where).sql.startsWith('"collection_translation"')
        ? await Promise.resolve([
            {
              collectionId: 8,
              description: "Dijes y collares.",
              locale: "es",
              name: "Ojo turco",
              seoDescription: "Dijes contra la envidia.",
              updatedAt: saved,
            },
            {
              collectionId: 9,
              description: "Para la playa.",
              locale: "es",
              name: "Verano",
              seoDescription: "Bijou para el verano.",
              updatedAt: saved,
            },
            {
              collectionId: 9,
              description: null,
              locale: "en",
              name: "Summer",
              seoDescription: null,
              updatedAt: renamed,
            },
          ])
        : await Promise.resolve([])
    );

    await expect(
      listIndexableCollections(db as never, { locale: "en", storeId: STORE_ID })
    ).resolves.toEqual([
      // Its English name changed after its row did. Its intro is only in
      // Spanish, said so; the texts for search engines are its English
      // name's row's.
      {
        description: { lang: "es", text: "Para la playa." },
        lang: "en",
        name: "Summer",
        path: "/verano",
        seoDescription: null,
        updatedAt: renamed,
      },
      {
        description: { lang: "es", text: "Dijes y collares." },
        // No English name: its texts for search engines are in Spanish.
        lang: "es",
        name: "Ojo turco",
        path: "/ojo-turco",
        seoDescription: "Dijes contra la envidia.",
        updatedAt: renamed,
      },
    ]);
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, true, "published"],
      sql: `("collection"."storeId" = $1 and "collection"."isPublished" = $2 and ${holdsPublished(3)})`,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"collection"."position" asc, "collection"."id" asc'
    );
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [9, 8],
      sql: '"collection_translation"."collectionId" in ($1, $2)',
    });
  });

  test("a list with no words is named by its address", async () => {
    const db = createMockDatabase();
    const saved = new Date("2026-12-01T12:00:00.000Z");
    db.$["select.orderBy"].mockResolvedValue([
      { id: 9, slug: "verano", updatedAt: saved },
    ]);

    await expect(
      listIndexableCollections(db as never, { locale: "es", storeId: STORE_ID })
    ).resolves.toEqual([
      {
        description: null,
        lang: "es",
        name: "verano",
        path: "/verano",
        seoDescription: null,
        updatedAt: saved,
      },
    ]);
  });

  test("with none to list, reads no names", async () => {
    const db = createMockDatabase();

    await expect(
      listIndexableCollections(db as never, { locale: "es", storeId: STORE_ID })
    ).resolves.toEqual([]);
    expect(db.$["select.where"]).toHaveBeenCalledOnce();
  });
});
