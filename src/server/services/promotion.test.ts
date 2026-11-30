import { describe, expect, test } from "vitest";

import type { UpdatePromotionValues } from "@/lib/schemas/promotion";
import {
  product,
  promotion,
  promotionProduct,
  promotionTranslation,
  store,
} from "@/server/db/schema";
import { createMockDatabase } from "@/server/test/context";
import { renderOrderBy, renderQuery } from "@/server/test/render-sql";

import {
  addPromotionCategory,
  addPromotionProducts,
  createPromotion,
  deletePromotion,
  findPromotionMarks,
  findRunningPromotions,
  getPromotion,
  listArticlePromotions,
  listPromotions,
  removePromotionProduct,
  setArticlePromotions,
  updatePromotion,
} from "./promotion";

const STORE_ID = 3;
const TODAY = "2026-12-05";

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

const LOCK = {
  params: [`promotion:${STORE_ID}`],
  sql: "select pg_advisory_xact_lock(hashtext($1))",
};

const FIND_SQL = '("promotion"."id" = $1 and "promotion"."storeId" = $2)';
const TEXTS_SQL = '"promotion_translation"."promotionId" in ($1)';
const OTHERS_SQL = '("promotion"."storeId" = $1 and "promotion"."id" <> $2)';
const ALL_SLUGS_SQL = '"promotion"."storeId" = $1';
const ARTICLE_SQL = '("product"."id" = $1 and "product"."storeId" = $2)';
const CURRENCY_SQL = '"store"."id" = $1';

type Answers = Record<string, unknown[]>;

/**
 * The mock database answering each read by the `where` it sends (rendered
 * SQL text), so an answer reaches only the query it is for: a read that
 * ends in `.for`, `.orderBy` or `.groupBy` answers by the `where` just
 * before it. Writes answer `inserted` and `deleted` rows.
 */
function setup({
  deleted = [],
  inserted = [{ id: 40, slug: "combo" }],
  reads = {},
}: {
  deleted?: unknown[];
  inserted?: unknown[];
  reads?: Answers;
} = {}) {
  const db = createMockDatabase();
  const lastWhere = () =>
    renderQuery(db.$["select.where"].mock.calls.at(-1)?.[0]).sql;
  const answer = (sql: string) => reads[sql] ?? [];

  db.$["select.where"].mockImplementation(
    async (where: unknown) =>
      await Promise.resolve(answer(renderQuery(where).sql))
  );

  for (const step of ["select.for", "select.orderBy"] as const) {
    db.$[step].mockImplementation(
      async () => await Promise.resolve(answer(lastWhere()))
    );
  }

  db.$["insert.returning"].mockResolvedValue(inserted);
  db.$["delete.returning"].mockResolvedValue(deleted);

  /** Every statement `execute` ran: the advisory locks. */
  const executed = () =>
    db.$.execute.mock.calls.map(([statement]) => renderQuery(statement));
  /** What each insert wrote, by table. */
  const insertsInto = (table: unknown) =>
    db.$.insert.mock.calls.flatMap(([into], index) =>
      into === table ? [db.$["insert.values"].mock.calls[index]?.[0]] : []
    );
  /** The row locks the reads took, in order. */
  const locks = () => db.$["select.for"].mock.calls;

  return { db, executed, insertsInto, locks };
}

/** A promotion's whole edit: every field valid, the cover left out. */
function makeUpdate(
  overrides: Partial<UpdatePromotionValues> = {}
): UpdatePromotionValues {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverAltEn: null,
    coverAltEs: "Tres anillos",
    descriptionEn: null,
    descriptionEs: "Llevá tres.",
    endsOn: "2027-01-05",
    id: 4,
    isActive: true,
    nameEn: null,
    nameEs: "Armá tu combo",
    slug: "combo",
    startsOn: "2026-12-05",
    termsEn: null,
    termsEs: "Válido en la feria.",
    ...overrides,
  };
}

/** The stored promotion an update finds, row-locked. */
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
    slug: "combo",
    ...overrides,
  };
}

describe("listPromotions", () => {
  test("lists the store's promotions newest first, named by language, counted and placed on today, with the store's currency", async () => {
    const { db } = setup({
      reads: {
        [CURRENCY_SQL]: [{ currencyCode: "UYU" }],
        [TEXTS_SQL.replace("($1)", "($1, $2)")]: [
          { locale: "es", name: "Armá tu combo", promotionId: 8 },
          { locale: "en", name: "Build your combo", promotionId: 8 },
          { locale: "es", name: "Aros", promotionId: 6 },
        ],
      },
    });
    db.$["select.orderBy"].mockResolvedValueOnce([
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        endsOn: null,
        id: 8,
        isActive: true,
        kind: "bundle_price",
        productCount: 12,
        slug: "combo",
        startsOn: "2026-12-06",
      },
      {
        bundlePriceAmount: 45_000,
        bundleQuantity: 2,
        endsOn: null,
        id: 6,
        isActive: false,
        kind: "bundle_price",
        productCount: 0,
        slug: "aros",
        startsOn: null,
      },
    ]);

    await expect(
      listPromotions(db as never, { storeId: STORE_ID, today: TODAY })
    ).resolves.toEqual({
      currencyCode: "UYU",
      promotions: [
        {
          bundlePriceAmount: 60_000,
          bundleQuantity: 3,
          endsOn: null,
          id: 8,
          isActive: true,
          kind: "bundle_price",
          nameEn: "Build your combo",
          nameEs: "Armá tu combo",
          productCount: 12,
          slug: "combo",
          startsOn: "2026-12-06",
          state: "scheduled",
        },
        {
          bundlePriceAmount: 45_000,
          bundleQuantity: 2,
          endsOn: null,
          id: 6,
          isActive: false,
          kind: "bundle_price",
          nameEn: null,
          nameEs: "Aros",
          productCount: 0,
          slug: "aros",
          startsOn: null,
          state: "paused",
        },
      ],
    });

    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID],
      sql: '"promotion"."storeId" = $1',
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0]?.[0])).toBe(
      '"promotion"."id" desc'
    );
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [8, 6],
      sql: '"promotion_translation"."promotionId" in ($1, $2)',
    });
    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [STORE_ID],
      sql: CURRENCY_SQL,
    });
  });

  test("an empty store reads no texts", async () => {
    const { db } = setup({
      reads: { [CURRENCY_SQL]: [{ currencyCode: "USD" }] },
    });

    await expect(
      listPromotions(db as never, { storeId: STORE_ID, today: TODAY })
    ).resolves.toEqual({ currencyCode: "USD", promotions: [] });
    expect(db.$["select.from"].mock.calls.map(([from]) => from)).toEqual([
      promotion,
      store,
    ]);
  });

  test("a store that is gone is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      listPromotions(db as never, { storeId: STORE_ID, today: TODAY })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Store not found" });
  });
});

describe("getPromotion", () => {
  const stored = {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverHeight: 900,
    coverPhoneHeight: null,
    coverPhoneUrl: null,
    coverPhoneWidth: null,
    coverUrl: OLD_COMPUTER,
    coverWidth: 1600,
    endsOn: "2026-12-04",
    id: 4,
    isActive: true,
    kind: "bundle_price",
    markColor: "#1e3a8a",
    markTextColor: "#ffffff",
    slug: "combo",
    startsOn: null,
    storeId: STORE_ID,
  };
  // In the order the database sorts them: by the Spanish title.
  const STORE_ARTICLES = [
    {
      categoryId: 6,
      isAvailable: false,
      priceAmount: null,
      productId: 21,
      status: "draft",
      titleEs: "Anillo sello",
    },
    {
      categoryId: 6,
      isAvailable: true,
      priceAmount: 30_000,
      productId: 22,
      status: "published",
      titleEs: "Aros perla",
    },
    {
      categoryId: 5,
      isAvailable: true,
      priceAmount: 25_000,
      productId: 20,
      status: "published",
      titleEs: "Cadena tortuga",
    },
  ];

  test("reads the promotion whole: texts, cover, place on today, its articles and the store's others, by Spanish title", async () => {
    const { db } = setup({
      reads: {
        '("product_translation"."locale" = $1 and "product_translation"."productId" in ($2, $3, $4))':
          [{ productId: 21, title: "Signet ring" }],
        '"promotion_product"."promotionId" = $1': [
          { productId: 20 },
          { productId: 21 },
        ],
        [CURRENCY_SQL]: [{ currencyCode: "UYU" }],
        [FIND_SQL]: [stored],
        [TEXTS_SQL]: [
          {
            coverAlt: "Tres anillos",
            description: "Llevá tres.",
            locale: "es",
            name: "Armá tu combo",
            promotionId: 4,
            terms: "Bases.",
          },
        ],
      },
    });
    db.$["select.orderBy"]
      .mockResolvedValueOnce(STORE_ARTICLES)
      .mockResolvedValueOnce([
        { height: 400, productId: 21, url: "/seed/ring.jpg", width: 300 },
        { height: 500, productId: 21, url: "/seed/ring-2.jpg", width: 300 },
      ]);

    await expect(
      getPromotion(db as never, { id: 4, storeId: STORE_ID, today: TODAY })
    ).resolves.toEqual({
      articles: [
        {
          categoryId: 6,
          image: { height: 400, url: "/seed/ring.jpg", width: 300 },
          isAvailable: false,
          priceAmount: null,
          productId: 21,
          status: "draft",
          titleEn: "Signet ring",
          titleEs: "Anillo sello",
        },
        {
          categoryId: 5,
          image: null,
          isAvailable: true,
          priceAmount: 25_000,
          productId: 20,
          status: "published",
          titleEn: null,
          titleEs: "Cadena tortuga",
        },
      ],
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      candidates: [
        {
          productId: 22,
          status: "published",
          titleEn: null,
          titleEs: "Aros perla",
        },
      ],
      cover: {
        computer: { height: 900, url: OLD_COMPUTER, width: 1600 },
        phone: null,
      },
      coverAltEn: null,
      coverAltEs: "Tres anillos",
      currencyCode: "UYU",
      descriptionEn: null,
      descriptionEs: "Llevá tres.",
      endsOn: "2026-12-04",
      id: 4,
      isActive: true,
      kind: "bundle_price",
      markColor: "#1e3a8a",
      markTextColor: "#ffffff",
      nameEn: null,
      nameEs: "Armá tu combo",
      slug: "combo",
      startsOn: null,
      state: "ended",
      termsEn: null,
      termsEs: "Bases.",
    });

    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, STORE_ID],
      sql: FIND_SQL,
    });
    // Every article of the store, its own included, in one read.
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where))
    ).toContainEqual({ params: [STORE_ID], sql: '"product"."storeId" = $1' });
    // The store's articles by their Spanish title, the id breaking ties.
    expect(renderQuery(db.$["select.leftJoin"].mock.calls[0]?.[1])).toEqual({
      params: ["es"],
      sql: '("product_translation"."productId" = "product"."id" and "product_translation"."locale" = $1)',
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"product_translation"."title" asc, "product"."id" asc'
    );
    // The photos come first by their place: the first one is the cover.
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[1])).toBe(
      '"product_image"."position" asc, "product_image"."id" asc'
    );
    expect(renderQuery(db.$["select.where"].mock.calls.at(-2)?.[0])).toEqual({
      params: [20, 21],
      sql: '"product_image"."productId" in ($1, $2)',
    });
    // Every read in one snapshot: an edit never shows half old, half new.
    expect(db.$.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { accessMode: "read only", isolationLevel: "repeatable read" }
    );
  });

  test("a promotion with no articles reads no photos, and a store with none reads no titles", async () => {
    const { db } = setup({
      reads: {
        [CURRENCY_SQL]: [{ currencyCode: "UYU" }],
        [FIND_SQL]: [stored],
      },
    });

    await expect(
      getPromotion(db as never, { id: 4, storeId: STORE_ID, today: TODAY })
    ).resolves.toMatchObject({ articles: [], candidates: [], nameEs: "" });
    expect(db.$["select.from"].mock.calls.map(([from]) => from)).toEqual([
      promotion,
      promotionTranslation,
      promotionProduct,
      product,
      store,
    ]);
  });

  test("another store's promotion, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      getPromotion(db as never, { id: 4, storeId: STORE_ID, today: TODAY })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
  });
});

describe("createPromotion", () => {
  test("creates it paused under the store's promotion lock, at the address its Spanish name makes, with its Spanish name only", async () => {
    const { db, executed, insertsInto } = setup();

    await expect(
      createPromotion(db as never, {
        storeId: STORE_ID,
        values: {
          bundlePriceAmount: 60_000,
          bundleQuantity: 3,
          nameEn: null,
          nameEs: "Armá tu combo",
        },
      })
    ).resolves.toEqual({ id: 40, slug: "combo" });

    expect(executed()).toEqual([LOCK]);
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID],
      sql: ALL_SLUGS_SQL,
    });
    expect(insertsInto(promotion)).toEqual([
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        kind: "bundle_price",
        slug: "arma-tu-combo",
        storeId: STORE_ID,
      },
    ]);
    expect(insertsInto(promotionTranslation)).toEqual([
      [
        {
          coverAlt: null,
          description: null,
          locale: "es",
          name: "Armá tu combo",
          promotionId: 40,
          terms: null,
        },
      ],
    ]);
    // No English name: no English row, and none to drop either.
    expect(db.$.delete).toHaveBeenCalledExactlyOnceWith(promotionTranslation);
  });

  test("takes the first free address and writes the English name beside the Spanish one", async () => {
    const { db, insertsInto } = setup({
      reads: {
        [ALL_SLUGS_SQL]: [{ slug: "combo" }, { slug: "combo-2" }],
      },
    });

    await createPromotion(db as never, {
      storeId: STORE_ID,
      values: {
        bundlePriceAmount: 45_000,
        bundleQuantity: 2,
        nameEn: "Combo",
        nameEs: "Combo",
      },
    });

    expect(insertsInto(promotion)).toEqual([
      expect.objectContaining({ slug: "combo-3" }),
    ]);
    expect(insertsInto(promotionTranslation)).toEqual([
      [
        expect.objectContaining({ locale: "es", name: "Combo" }),
        expect.objectContaining({ locale: "en", name: "Combo" }),
      ],
    ]);
    expect(db.$.delete).not.toHaveBeenCalled();
  });

  test("a name with nothing readable takes the fallback address", async () => {
    const { db, insertsInto } = setup();

    await createPromotion(db as never, {
      storeId: STORE_ID,
      values: {
        bundlePriceAmount: 45_000,
        bundleQuantity: 2,
        nameEn: null,
        nameEs: "¡¡!!",
      },
    });

    expect(insertsInto(promotion)).toEqual([
      expect.objectContaining({ slug: "promo" }),
    ]);
  });

  test("an insert that returns no row is an unexpected failure", async () => {
    const { db } = setup({ inserted: [] });

    await expect(
      createPromotion(db as never, {
        storeId: STORE_ID,
        values: {
          bundlePriceAmount: 45_000,
          bundleQuantity: 2,
          nameEn: null,
          nameEs: "Combo",
        },
      })
    ).rejects.toThrow("Inserting a promotion returned no row");
  });
});

describe("updatePromotion", () => {
  test("saves the edit under the lock, with the promotion row-locked, and drops the English row without an English name", async () => {
    const { db, executed, insertsInto, locks } = setup({
      reads: { [FIND_SQL]: [makeStored()] },
    });

    await expect(
      updatePromotion(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(),
      })
    ).resolves.toEqual({ discardedImageUrls: [], id: 4, slug: "combo" });

    expect(executed()).toEqual([LOCK]);
    // Beside an add's FOR KEY SHARE, which a FOR UPDATE would wait for.
    expect(locks()).toEqual([["no key update"]]);
    expect(db.$["update.set"]).toHaveBeenCalledExactlyOnceWith({
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      endsOn: "2027-01-05",
      isActive: true,
      slug: "combo",
      startsOn: "2026-12-05",
    });
    expect(renderQuery(db.$["update.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, STORE_ID],
      sql: FIND_SQL,
    });
    expect(insertsInto(promotionTranslation)).toEqual([
      [
        {
          coverAlt: "Tres anillos",
          description: "Llevá tres.",
          locale: "es",
          name: "Armá tu combo",
          promotionId: 4,
          terms: "Válido en la feria.",
        },
      ],
    ]);
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, "en"],
      sql: '("promotion_translation"."promotionId" = $1 and "promotion_translation"."locale" = $2)',
    });
    // The address did not change: the others' are not read.
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where).sql)
    ).toEqual([FIND_SQL]);
  });

  // Left out, it is not written: "saves the edit under the lock..." pins
  // the whole write without it.
  test("writes each of the label's colors it is sent, the fill and the words apart", async () => {
    const { db } = setup({ reads: { [FIND_SQL]: [makeStored()] } });

    await updatePromotion(db as never, {
      blobStore: BLOB_STORE,
      storeId: STORE_ID,
      values: makeUpdate({ markColor: "#1e3a8a", markTextColor: "#ffffff" }),
    });

    expect(db.$["update.set"].mock.calls[0]?.[0]).toMatchObject({
      markColor: "#1e3a8a",
      markTextColor: "#ffffff",
    });
  });

  test("writes the English texts under the English name", async () => {
    const { db, insertsInto } = setup({
      reads: { [FIND_SQL]: [makeStored()] },
    });

    await updatePromotion(db as never, {
      blobStore: BLOB_STORE,
      storeId: STORE_ID,
      values: makeUpdate({
        coverAltEn: "Three rings",
        descriptionEn: "Take three.",
        nameEn: "Build your combo",
        termsEn: "At the fair.",
      }),
    });

    expect(insertsInto(promotionTranslation)).toEqual([
      [
        expect.objectContaining({ locale: "es" }),
        {
          coverAlt: "Three rings",
          description: "Take three.",
          locale: "en",
          name: "Build your combo",
          promotionId: 4,
          terms: "At the fair.",
        },
      ],
    ]);
    expect(db.$.delete).not.toHaveBeenCalled();
  });

  test("moves to an address no other promotion of the store holds", async () => {
    const { db } = setup({
      reads: {
        [FIND_SQL]: [makeStored({ slug: "viejo" })],
        [OTHERS_SQL]: [{ slug: "aros" }],
      },
    });

    await expect(
      updatePromotion(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate({ slug: "combo" }),
      })
    ).resolves.toMatchObject({ slug: "combo" });
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [STORE_ID, 4],
      sql: OTHERS_SQL,
    });
  });

  test("an address another promotion holds is CONFLICT, before any write", async () => {
    const { db } = setup({
      reads: {
        [FIND_SQL]: [makeStored({ slug: "viejo" })],
        [OTHERS_SQL]: [{ slug: "combo" }],
      },
    });

    await expect(
      updatePromotion(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate({ slug: "combo" }),
      })
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Another promotion has that address",
    });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("another store's promotion, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      updatePromotion(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(),
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("replaces the cover with an upload of its own, answering the files it no longer shows", async () => {
    const { db } = setup({
      reads: {
        [FIND_SQL]: [
          makeStored({ coverPhoneUrl: OLD_PHONE, coverUrl: OLD_COMPUTER }),
        ],
      },
    });

    await expect(
      updatePromotion(db as never, {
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
    expect(db.$["update.set"]).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        coverHeight: 900,
        coverPhoneHeight: null,
        coverPhoneUrl: null,
        coverPhoneWidth: null,
        coverUrl: NEW_COMPUTER,
        coverWidth: 1600,
      })
    );
  });

  test.each([
    ["leaves both out: neither slot is written", {}, {}],
    [
      "sends the computer one back: only its slot is written, as sent",
      { cover: { height: 900, url: OLD_COMPUTER, width: 1600 } },
      { coverHeight: 900, coverUrl: OLD_COMPUTER, coverWidth: 1600 },
    ],
  ])(
    "with both covers stored, an edit that %s",
    async (_case, cover, written) => {
      const { db } = setup({
        reads: {
          [FIND_SQL]: [
            makeStored({ coverPhoneUrl: OLD_PHONE, coverUrl: OLD_COMPUTER }),
          ],
        },
      });

      await expect(
        updatePromotion(db as never, {
          blobStore: null,
          storeId: STORE_ID,
          values: makeUpdate(cover),
        })
      ).resolves.toMatchObject({ discardedImageUrls: [] });
      const set: unknown = db.$["update.set"].mock.calls[0]?.[0];
      expect(
        Object.fromEntries(
          Object.entries(set ?? {}).filter(([column]) =>
            column.startsWith("cover")
          )
        )
      ).toEqual(written);
    }
  );

  test.each([
    [
      "an address from elsewhere",
      {
        cover: { height: 900, url: "https://evil.example/a.webp", width: 1600 },
      },
      "A cover image must be one uploaded to this store",
    ],
    [
      "a phone image without a computer one",
      {
        cover: null,
        coverPhone: { height: 900, url: NEW_COMPUTER, width: 600 },
      },
      "A phone cover needs a computer cover",
    ],
  ])("refuses %s, before any write", async (_case, cover, message) => {
    const { db } = setup({ reads: { [FIND_SQL]: [makeStored()] } });

    await expect(
      updatePromotion(db as never, {
        blobStore: BLOB_STORE,
        storeId: STORE_ID,
        values: makeUpdate(cover),
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message });
    expect(db.$.update).not.toHaveBeenCalled();
  });

  test("without a Blob store, a new upload cannot be checked and is refused", async () => {
    const { db } = setup({ reads: { [FIND_SQL]: [makeStored()] } });

    await expect(
      updatePromotion(db as never, {
        blobStore: null,
        storeId: STORE_ID,
        values: makeUpdate({
          cover: { height: 900, url: NEW_COMPUTER, width: 1600 },
        }),
      })
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "A cover image must be one uploaded to this store",
    });
  });
});

describe("deletePromotion", () => {
  test("deletes the store's promotion and answers its cover's files", async () => {
    const { db } = setup({
      deleted: [{ coverPhoneUrl: null, coverUrl: OLD_COMPUTER, id: 4 }],
    });

    await expect(
      deletePromotion(db as never, { id: 4, storeId: STORE_ID })
    ).resolves.toEqual({ discardedImageUrls: [OLD_COMPUTER], id: 4 });
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, STORE_ID],
      sql: FIND_SQL,
    });
  });

  test("another store's promotion, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      deletePromotion(db as never, { id: 4, storeId: STORE_ID })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
  });
});

describe("addPromotionProducts", () => {
  const STORE_ARTICLES_SQL =
    '("product"."storeId" = $1 and "product"."id" in ($2, $3))';

  test("holds the promotion, then the store's articles in id order, and pairs the new ones", async () => {
    const { db, insertsInto, locks } = setup({
      inserted: [{ id: 70 }],
      reads: {
        [FIND_SQL]: [{ id: 4 }],
        [STORE_ARTICLES_SQL]: [{ id: 9 }, { id: 12 }],
      },
    });

    await expect(
      addPromotionProducts(db as never, {
        id: 4,
        productIds: [12, 9],
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ added: 1 });

    expect(locks()).toEqual([["key share"], ["key share"]]);
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [STORE_ID, 12, 9],
      sql: STORE_ARTICLES_SQL,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"product"."id" asc'
    );
    expect(insertsInto(promotionProduct)).toEqual([
      [
        { productId: 9, promotionId: 4 },
        { productId: 12, promotionId: 4 },
      ],
    ]);
    expect(db.$["insert.onConflictDoNothing"]).toHaveBeenCalledExactlyOnceWith({
      target: [promotionProduct.promotionId, promotionProduct.productId],
    });
  });

  test("an id that is not one of the store's articles is NOT_FOUND, and nothing is added", async () => {
    const { db } = setup({
      reads: {
        [FIND_SQL]: [{ id: 4 }],
        [STORE_ARTICLES_SQL]: [{ id: 9 }],
      },
    });

    await expect(
      addPromotionProducts(db as never, {
        id: 4,
        productIds: [12, 9],
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
    expect(db.$.insert).not.toHaveBeenCalled();
  });

  test("a promotion of another store is NOT_FOUND, before its articles are read", async () => {
    const { db } = setup();

    await expect(
      addPromotionProducts(db as never, {
        id: 4,
        productIds: [9],
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
    // Only the promotion was looked for.
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where))
    ).toEqual([{ params: [4, STORE_ID], sql: FIND_SQL }]);
  });
});

describe("addPromotionCategory", () => {
  const CATEGORY_SQL = '("category"."id" = $1 and "category"."storeId" = $2)';
  const HELD_SQL =
    '("product"."storeId" = $1 and ("category"."id" = $2 or "category"."parentId" = $3))';

  test("adds every article of the category, or of the group's categories, drafts included", async () => {
    const { db, insertsInto, locks } = setup({
      inserted: [{ id: 70 }, { id: 71 }],
      reads: {
        [CATEGORY_SQL]: [{ id: 5 }],
        [FIND_SQL]: [{ id: 4 }],
        [HELD_SQL]: [{ id: 9 }, { id: 12 }],
      },
    });

    await expect(
      addPromotionCategory(db as never, {
        categoryId: 5,
        id: 4,
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ added: 2 });

    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [STORE_ID, 5, 5],
      sql: HELD_SQL,
    });
    expect(renderQuery(db.$["select.innerJoin"].mock.calls[0]?.[1])).toEqual({
      params: [],
      sql: '"category"."id" = "product"."categoryId"',
    });
    expect(locks()).toEqual([
      ["key share"],
      ["key share"],
      ["key share", { of: product }],
    ]);
    expect(insertsInto(promotionProduct)).toEqual([
      [
        { productId: 9, promotionId: 4 },
        { productId: 12, promotionId: 4 },
      ],
    ]);
  });

  test("an empty category adds nothing, and writes nothing", async () => {
    const { db } = setup({
      reads: { [CATEGORY_SQL]: [{ id: 5 }], [FIND_SQL]: [{ id: 4 }] },
    });

    await expect(
      addPromotionCategory(db as never, {
        categoryId: 5,
        id: 4,
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ added: 0 });
    expect(db.$.insert).not.toHaveBeenCalled();
  });

  test("a category of another store is NOT_FOUND", async () => {
    const { db } = setup({ reads: { [FIND_SQL]: [{ id: 4 }] } });

    await expect(
      addPromotionCategory(db as never, {
        categoryId: 5,
        id: 4,
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Category not found",
    });
    expect(db.$.insert).not.toHaveBeenCalled();
  });
});

describe("removePromotionProduct", () => {
  test("takes the article out of the store's promotion", async () => {
    const { db } = setup({
      deleted: [{ productId: 9 }],
      reads: { [FIND_SQL]: [{ id: 4 }] },
    });

    await expect(
      removePromotionProduct(db as never, {
        id: 4,
        productId: 9,
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ id: 4, productId: 9 });
    // The article is the store's in the same statement.
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [4, 9, STORE_ID],
      sql: '("promotion_product"."promotionId" = $1 and "promotion_product"."productId" = $2 and "promotion_product"."productId" in (select "product"."id" from "product" where "product"."storeId" = $3))',
    });
  });

  test("an article the promotion does not hold is NOT_FOUND", async () => {
    const { db } = setup({ reads: { [FIND_SQL]: [{ id: 4 }] } });

    await expect(
      removePromotionProduct(db as never, {
        id: 4,
        productId: 9,
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "The promotion does not hold that article",
    });
  });

  test("a promotion of another store is NOT_FOUND, before anything is deleted", async () => {
    const { db } = setup();

    await expect(
      removePromotionProduct(db as never, {
        id: 4,
        productId: 9,
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
    expect(db.$.delete).not.toHaveBeenCalled();
  });
});

describe("listArticlePromotions", () => {
  test("lists every promotion of the store, newest first, saying which hold the article", async () => {
    const { db } = setup({
      reads: {
        [ARTICLE_SQL]: [{ id: 9 }],
        [CURRENCY_SQL]: [{ currencyCode: "UYU" }],
        [TEXTS_SQL.replace("($1)", "($1, $2)")]: [
          { locale: "es", name: "Combo", promotionId: 8 },
          { locale: "es", name: "Aros", promotionId: 6 },
          { locale: "en", name: "Earrings", promotionId: 6 },
        ],
      },
    });
    db.$["select.orderBy"].mockResolvedValueOnce([
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        endsOn: null,
        id: 8,
        includedId: 70,
        isActive: true,
        kind: "bundle_price",
        startsOn: null,
      },
      {
        bundlePriceAmount: 45_000,
        bundleQuantity: 2,
        endsOn: null,
        id: 6,
        includedId: null,
        isActive: false,
        kind: "bundle_price",
        startsOn: null,
      },
    ]);

    await expect(
      listArticlePromotions(db as never, {
        productId: 9,
        storeId: STORE_ID,
        today: TODAY,
      })
    ).resolves.toEqual({
      currencyCode: "UYU",
      promotions: [
        {
          bundlePriceAmount: 60_000,
          bundleQuantity: 3,
          endsOn: null,
          id: 8,
          included: true,
          isActive: true,
          kind: "bundle_price",
          nameEn: null,
          nameEs: "Combo",
          startsOn: null,
          state: "running",
        },
        {
          bundlePriceAmount: 45_000,
          bundleQuantity: 2,
          endsOn: null,
          id: 6,
          included: false,
          isActive: false,
          kind: "bundle_price",
          nameEn: "Earrings",
          nameEs: "Aros",
          startsOn: null,
          state: "paused",
        },
      ],
    });

    expect(renderQuery(db.$["select.leftJoin"].mock.calls[0]?.[1])).toEqual({
      params: [9],
      sql: '("promotion_product"."promotionId" = "promotion"."id" and "promotion_product"."productId" = $1)',
    });
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [STORE_ID],
      sql: '"promotion"."storeId" = $1',
    });
  });

  test("an article of another store, or one that is gone, is NOT_FOUND", async () => {
    const { db } = setup();

    await expect(
      listArticlePromotions(db as never, {
        productId: 9,
        storeId: STORE_ID,
        today: TODAY,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
  });
});

describe("setArticlePromotions", () => {
  const HELD_SQL =
    '("promotion"."storeId" = $1 and "promotion"."id" in ($2, $3))';
  const LEAVES_SQL =
    '("promotion_product"."productId" = $1 and "promotion_product"."promotionId" not in ($2, $3))';

  test("holds the promotions in id order, then the article, lets every other promotion go and pairs the named ones", async () => {
    const { db, insertsInto, locks } = setup({
      reads: {
        [ARTICLE_SQL]: [{ id: 9 }],
        [HELD_SQL]: [{ id: 6 }, { id: 8 }],
      },
    });

    await expect(
      setArticlePromotions(db as never, {
        productId: 9,
        promotionIds: [8, 6],
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ productId: 9, promotionIds: [6, 8] });

    expect(locks()).toEqual([["key share"], ["no key update"]]);
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, 8, 6],
      sql: HELD_SQL,
    });
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [9, 6, 8],
      sql: LEAVES_SQL,
    });
    expect(insertsInto(promotionProduct)).toEqual([
      [
        { productId: 9, promotionId: 6 },
        { productId: 9, promotionId: 8 },
      ],
    ]);
  });

  test("no promotion named takes the article out of all of them, and adds none", async () => {
    const { db, locks } = setup({ reads: { [ARTICLE_SQL]: [{ id: 9 }] } });

    await expect(
      setArticlePromotions(db as never, {
        productId: 9,
        promotionIds: [],
        storeId: STORE_ID,
      })
    ).resolves.toEqual({ productId: 9, promotionIds: [] });
    expect(locks()).toEqual([["no key update"]]);
    expect(renderQuery(db.$["delete.where"].mock.calls[0]?.[0])).toEqual({
      params: [9],
      sql: '"promotion_product"."productId" = $1',
    });
    expect(db.$.insert).not.toHaveBeenCalled();
  });

  test("a promotion of another store is NOT_FOUND, and nothing changes", async () => {
    const { db } = setup({
      reads: { [ARTICLE_SQL]: [{ id: 9 }], [HELD_SQL]: [{ id: 6 }] },
    });

    await expect(
      setArticlePromotions(db as never, {
        productId: 9,
        promotionIds: [8, 6],
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });
    expect(db.$.delete).not.toHaveBeenCalled();
    expect(db.$.insert).not.toHaveBeenCalled();
  });

  test("an article of another store is NOT_FOUND, and nothing changes", async () => {
    const { db } = setup();

    await expect(
      setArticlePromotions(db as never, {
        productId: 9,
        promotionIds: [],
        storeId: STORE_ID,
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
    expect(db.$.delete).not.toHaveBeenCalled();
  });
});

describe("findRunningPromotions", () => {
  const MEMBERS_SQL =
    '("promotion"."storeId" = $1 and "promotion_product"."productId" in ($2, $3) and ("promotion"."isActive" = $4 and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $5) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $6)))';
  const RUNNING_SQL =
    '("promotion"."id" in ($1, $2) and ("promotion"."isActive" = $3 and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $4) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $5)))';
  const RUNNING_ROWS = [
    {
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      id: 8,
      kind: "bundle_price",
      slug: "combo",
    },
    {
      bundlePriceAmount: 45_000,
      bundleQuantity: 2,
      id: 9,
      kind: "bundle_price",
      slug: "pares",
    },
  ];

  // Which of the articles the held promotions hold, read under the lock.
  const HELD_SQL =
    '("promotion_product"."promotionId" in ($1, $2) and "promotion_product"."productId" in ($3, $4))';
  const MEMBERS = [
    { productId: 20, promotionId: 8 },
    { productId: 21, promotionId: 8 },
    { productId: 21, promotionId: 9 },
  ];

  function setupRunning({
    held = MEMBERS,
    rows = RUNNING_ROWS,
  }: {
    held?: unknown[];
    rows?: unknown[];
  } = {}) {
    const harness = setup({
      reads: {
        [MEMBERS_SQL]: MEMBERS,
        [HELD_SQL]: held,
        [RUNNING_SQL]: rows,
        [TEXTS_SQL.replace("($1)", "($1, $2)")]: [
          { locale: "es", name: "Armá tu combo", promotionId: 8 },
          { locale: "en", name: "Build your combo", promotionId: 8 },
          { locale: "es", name: "Pares", promotionId: 9 },
        ],
      },
    });

    return {
      ...harness,
      find: async (lock: boolean) =>
        await findRunningPromotions(harness.db as never, {
          lock,
          locale: "en",
          productIds: [20, 21],
          storeId: STORE_ID,
          today: TODAY,
        }),
    };
  }

  test("finds the promotions running today that hold the articles, with their rule and name in the language asked", async () => {
    const { db, find, locks } = setupRunning();

    await expect(find(false)).resolves.toEqual([
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        id: 8,
        kind: "bundle_price",
        name: "Build your combo",
        productIds: [20, 21],
        slug: "combo",
      },
      // No English name: the Spanish one.
      {
        bundlePriceAmount: 45_000,
        bundleQuantity: 2,
        id: 9,
        kind: "bundle_price",
        name: "Pares",
        productIds: [21],
        slug: "pares",
      },
    ]);
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, 20, 21, true, TODAY, TODAY],
      sql: MEMBERS_SQL,
    });
    expect(renderQuery(db.$["select.where"].mock.calls[1]?.[0])).toEqual({
      params: [8, 9, true, TODAY, TODAY],
      sql: RUNNING_SQL,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"promotion"."id" asc'
    );
    expect(locks()).toEqual([]);
  });

  test("with the lock, holds the promotions to share, then reads again which of the articles each holds", async () => {
    const { db, find, locks } = setupRunning();

    expect(
      (await find(true)).map(({ id, productIds }) => ({ id, productIds }))
    ).toEqual([
      { id: 8, productIds: [20, 21] },
      { id: 9, productIds: [21] },
    ]);
    expect(locks()).toEqual([["share"]]);
    expect(renderQuery(db.$["select.where"].mock.calls[2]?.[0])).toEqual({
      params: [8, 9, 20, 21],
      sql: HELD_SQL,
    });
  });

  test("with the lock, an article taken out before the hold counts no more, and a promotion left with none prices nothing", async () => {
    // Read before the hold, 21 was in both; an edit that committed while
    // the order waited for the lock took it out of both.
    const { find } = setupRunning({
      held: [{ productId: 20, promotionId: 8 }],
    });

    expect(
      (await find(true)).map(({ id, productIds }) => ({ id, productIds }))
    ).toEqual([{ id: 8, productIds: [20] }]);
  });

  test("leaves out a promotion of another kind", async () => {
    const { find } = setupRunning({
      rows: [
        { ...RUNNING_ROWS[0], bundlePriceAmount: null, kind: "percent" },
        RUNNING_ROWS[1],
      ],
    });

    expect((await find(false)).map((row) => row.id)).toEqual([9]);
  });

  test("a promotion with no name in either language is named nothing", async () => {
    const { db, find } = setupRunning();
    db.$["select.where"].mockImplementation(async (where: unknown) => {
      const { sql } = renderQuery(where);

      return await Promise.resolve(
        sql === MEMBERS_SQL ? [{ productId: 20, promotionId: 8 }] : []
      );
    });
    db.$["select.orderBy"].mockResolvedValueOnce([RUNNING_ROWS[0]]);

    expect((await find(false)).map((row) => row.name)).toEqual([""]);
  });

  test("articles no running promotion holds read nothing more, and none read nothing at all", async () => {
    const { db } = setup();

    await expect(
      findRunningPromotions(db as never, {
        locale: "es",
        productIds: [20],
        storeId: STORE_ID,
        today: TODAY,
      })
    ).resolves.toEqual([]);
    const membersOnly = [
      {
        params: [STORE_ID, 20, true, TODAY, TODAY],
        sql: MEMBERS_SQL.replace("in ($2, $3)", "in ($2)")
          .replace("$4", "$3")
          .replace("$5", "$4")
          .replace("$6", "$5"),
      },
    ];
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where))
    ).toEqual(membersOnly);

    await expect(
      findRunningPromotions(db as never, {
        locale: "es",
        productIds: [],
        storeId: STORE_ID,
        today: TODAY,
      })
    ).resolves.toEqual([]);
    // No article: no read at all.
    expect(
      db.$["select.where"].mock.calls.map(([where]) => renderQuery(where))
    ).toEqual(membersOnly);
  });
});

describe("findPromotionMarks", () => {
  const MARKS_SQL =
    '("promotion"."storeId" = $1 and "promotion_product"."productId" in ($2, $3, $4, $5) and "promotion"."kind" = $6 and ("promotion"."isActive" = $7 and ("promotion"."startsOn" is null or "promotion"."startsOn" <= $8) and ("promotion"."endsOn" is null or "promotion"."endsOn" >= $9)))';
  // 3 for $ 600 and 4 for $ 800 leave an article at $ 200; 2 for $ 450, at $ 225.
  // Each mark keeps its own promotion's colors.
  const COMBO = {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    slug: "combo",
  };
  const PAIRS = {
    bundlePriceAmount: 45_000,
    bundleQuantity: 2,
    markColor: "#1e3a8a",
    markTextColor: "#ffffff",
    slug: "pares",
  };
  const FOUR = {
    bundlePriceAmount: 80_000,
    bundleQuantity: 4,
    markColor: "#b42318",
    markTextColor: "#ffffff",
    slug: "cuatro",
  };

  function setupMarks(rows: unknown[]) {
    const harness = setup({ reads: { [MARKS_SQL]: rows } });

    return {
      ...harness,
      find: async () =>
        await findPromotionMarks(harness.db as never, {
          productIds: [20, 21, 22, 23],
          storeId: STORE_ID,
          today: TODAY,
        }),
    };
  }

  test("marks each article with the running combo that leaves it cheapest, the oldest on a tie", async () => {
    // As the database answers them: the oldest promotion first.
    const { db, find } = setupMarks([
      { ...COMBO, productId: 20 },
      { ...COMBO, productId: 21 },
      { ...COMBO, productId: 23 },
      { ...PAIRS, productId: 21 },
      { ...PAIRS, productId: 22 },
      { ...FOUR, productId: 22 },
      { ...FOUR, productId: 23 },
    ]);

    await expect(find()).resolves.toEqual(
      new Map([
        [20, COMBO],
        // $ 200 an article over $ 225.
        [21, COMBO],
        // A newer promotion that leaves it cheaper wins.
        [22, FOUR],
        // $ 200 both: the older one stays.
        [23, COMBO],
      ])
    );
    expect(renderQuery(db.$["select.where"].mock.calls[0]?.[0])).toEqual({
      params: [STORE_ID, 20, 21, 22, 23, "bundle_price", true, TODAY, TODAY],
      sql: MARKS_SQL,
    });
    expect(renderOrderBy(db.$["select.orderBy"].mock.calls[0])).toBe(
      '"promotion"."id" asc'
    );
  });

  test("a combo row without its rule marks nothing", async () => {
    const { find } = setupMarks([
      { ...COMBO, bundleQuantity: null, productId: 20 },
      { ...PAIRS, bundlePriceAmount: null, productId: 21 },
    ]);

    await expect(find()).resolves.toEqual(new Map());
  });

  test("no article asks nothing", async () => {
    const { db } = setup();

    await expect(
      findPromotionMarks(db as never, {
        productIds: [],
        storeId: STORE_ID,
        today: TODAY,
      })
    ).resolves.toEqual(new Map());
    expect(db.$.select).not.toHaveBeenCalled();
  });
});
