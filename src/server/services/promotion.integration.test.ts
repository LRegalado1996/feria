import { and, eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { UpdatePromotionValues } from "@/lib/schemas/promotion";
import { db } from "@/server/db";
import {
  category,
  product,
  promotion,
  promotionProduct,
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

import { storeOrderRank } from "./catalog";
import { createCategory, updateCategoryPage } from "./category";
import { createProduct } from "./product";
import {
  addPromotionCategory,
  addPromotionProducts,
  createPromotion,
  deletePromotion,
  findPromotionMarks,
  getPromotion,
  listArticlePromotions,
  listPromotions,
  removePromotionProduct,
  setArticlePromotions,
  updatePromotion,
} from "./promotion";
import { listPromotionSuggestions } from "./promotion-suggestions";

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: "test",
  },
}));

const TODAY = "2026-12-05";

// The store is shared (`theStoreId`): what this file created is deleted by
// id after each test. Deleting a promotion takes its texts and its list of
// articles; an article goes before its category, which refuses to go while
// it holds one.
const created = {
  categoryIds: [] as number[],
  productIds: [] as number[],
  promotionIds: [] as number[],
};

afterEach(async () => {
  await releaseHeldWriters();
  await db
    .delete(promotion)
    .where(inArray(promotion.id, created.promotionIds.splice(0)));
  await db
    .delete(product)
    .where(inArray(product.id, created.productIds.splice(0)));
  // Newest first: a group is made before its categories, and refuses to go
  // while it holds one.
  const categoryIds = created.categoryIds.splice(0);

  for (let index = categoryIds.length - 1; index >= 0; index -= 1) {
    await db
      .delete(category)
      .where(inArray(category.id, categoryIds.slice(index, index + 1)));
  }
});

async function addPromotion(storeId: number, nameEs: string) {
  const row = await db.transaction(
    async (tx) =>
      await createPromotion(tx, {
        storeId,
        values: {
          bundlePriceAmount: 60_000,
          bundleQuantity: 3,
          nameEn: null,
          nameEs,
        },
      })
  );
  created.promotionIds.push(row.id);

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

/** A whole edit of the promotion `id`: every field valid. */
function makeUpdate(
  id: number,
  overrides: Partial<UpdatePromotionValues> = {}
): UpdatePromotionValues {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    endsOn: null,
    id,
    isActive: false,
    nameEn: null,
    nameEs: "Combo",
    slug: `combo-${String(id)}`,
    startsOn: null,
    termsEn: null,
    termsEs: null,
    ...overrides,
  };
}

describe("promotion management", () => {
  test("creates a paused promotion at its Spanish name's address, then saves its whole edit", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const made = await addPromotion(storeId, `Armá tu combo ${tag}`);

    expect(made.slug).toBe(`arma-tu-combo-${tag}`);
    expect(
      onlyIds(
        (await listPromotions(db, { storeId, today: TODAY })).promotions,
        [made.id]
      )
    ).toMatchObject([
      {
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        isActive: false,
        nameEn: null,
        nameEs: `Armá tu combo ${tag}`,
        productCount: 0,
        state: "paused",
      },
    ]);

    await db.transaction(
      async (tx) =>
        await updatePromotion(tx, {
          blobStore: null,
          storeId,
          values: makeUpdate(made.id, {
            descriptionEn: "Take three.",
            descriptionEs: "Llevá tres.",
            endsOn: "2027-01-05",
            isActive: true,
            nameEn: "Build your combo",
            nameEs: `Combo ${tag}`,
            slug: `combo-${tag}`,
            startsOn: TODAY,
            termsEs: "Válido en la feria.",
          }),
        })
    );

    expect(
      await getPromotion(db, { id: made.id, storeId, today: TODAY })
    ).toMatchObject({
      articles: [],
      descriptionEn: "Take three.",
      descriptionEs: "Llevá tres.",
      endsOn: "2027-01-05",
      nameEn: "Build your combo",
      nameEs: `Combo ${tag}`,
      slug: `combo-${tag}`,
      startsOn: TODAY,
      state: "running",
      termsEn: null,
      termsEs: "Válido en la feria.",
    });
  });

  test("clearing the English name drops the English texts with it", async () => {
    const storeId = await theStoreId(db);
    const made = await addPromotion(storeId, `Combo ${uniqueTag()}`);
    const save = async (values: UpdatePromotionValues) =>
      await db.transaction(
        async (tx) =>
          await updatePromotion(tx, { blobStore: null, storeId, values })
      );

    await save(makeUpdate(made.id, { nameEn: "Combo", termsEn: "Terms" }));
    await save(makeUpdate(made.id));

    expect(
      await getPromotion(db, { id: made.id, storeId, today: TODAY })
    ).toMatchObject({ nameEn: null, termsEn: null });
  });

  test("refuses an address another promotion holds", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const first = await addPromotion(storeId, `Primero ${tag}`);
    const second = await addPromotion(storeId, `Segundo ${tag}`);

    await expect(
      db.transaction(
        async (tx) =>
          await updatePromotion(tx, {
            blobStore: null,
            storeId,
            values: makeUpdate(second.id, { slug: first.slug }),
          })
      )
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Another promotion has that address",
    });
  });

  test("deleting a promotion leaves its articles in the store", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);
    await db.transaction(
      async (tx) =>
        await addPromotionProducts(tx, {
          id: made.id,
          productIds: [ring.id],
          storeId,
        })
    );

    await db.transaction(
      async (tx) => await deletePromotion(tx, { id: made.id, storeId })
    );

    await expect(
      getPromotion(db, { id: made.id, storeId, today: TODAY })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(
      await db
        .select({ id: product.id })
        .from(product)
        .where(inArray(product.id, [ring.id]))
    ).toEqual([{ id: ring.id }]);
  });
});

describe("a promotion's articles", () => {
  test("adds articles once each, lists them by Spanish title apart from the rest, and takes one out", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const signet = await addArticle(storeId, rings.id, `Sello ${tag}`);
    const band = await addArticle(storeId, rings.id, `Alianza ${tag}`);
    const other = await addArticle(storeId, rings.id, `Otro ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);
    const add = async (productIds: number[]) =>
      await db.transaction(
        async (tx) =>
          await addPromotionProducts(tx, { id: made.id, productIds, storeId })
      );

    await expect(add([signet.id, band.id])).resolves.toEqual({ added: 2 });
    // One it holds already is left as it is.
    await expect(add([band.id])).resolves.toEqual({ added: 0 });

    const read = await getPromotion(db, { id: made.id, storeId, today: TODAY });
    expect(read.articles.map((article) => article.titleEs)).toEqual([
      `Alianza ${tag}`,
      `Sello ${tag}`,
    ]);
    expect(
      read.candidates
        .filter((candidate) => candidate.titleEs.endsWith(tag))
        .map((candidate) => candidate.productId)
    ).toEqual([other.id]);

    await db.transaction(
      async (tx) =>
        await removePromotionProduct(tx, {
          id: made.id,
          productId: signet.id,
          storeId,
        })
    );
    await expect(
      db.transaction(
        async (tx) =>
          await removePromotionProduct(tx, {
            id: made.id,
            productId: signet.id,
            storeId,
          })
      )
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "The promotion does not hold that article",
    });
    expect(
      (
        await getPromotion(db, { id: made.id, storeId, today: TODAY })
      ).articles.map((article) => article.productId)
    ).toEqual([band.id]);
  });

  test("an article that is gone is NOT_FOUND, and nothing is added", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);

    await expect(
      db.transaction(
        async (tx) =>
          await addPromotionProducts(tx, {
            id: made.id,
            productIds: [ring.id, 2_147_483_000],
            storeId,
          })
      )
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Article not found",
    });
    expect(
      (await getPromotion(db, { id: made.id, storeId, today: TODAY })).articles
    ).toEqual([]);
  });

  test("adds every article of a group's categories, drafts included, and of a category alone", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const group = await addCategory(storeId, `Bijouterie ${tag}`);
    const chains = await addCategory(storeId, `Cadenas ${tag}`);
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const loose = await addCategory(storeId, `Burbujeros ${tag}`);

    for (const member of [chains, rings]) {
      await db.transaction(
        async (tx) =>
          await updateCategoryPage(tx, {
            blobStore: null,
            storeId,
            values: {
              coverAltEn: null,
              coverAltEs: null,
              id: member.id,
              parentId: group.id,
              seoDescriptionEn: null,
              seoDescriptionEs: null,
              seoTitleEn: null,
              seoTitleEs: null,
            },
          })
      );
    }

    const chain = await addArticle(storeId, chains.id, `Cadena ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const bubbles = await addArticle(storeId, loose.id, `Burbujero ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);
    const addAll = async (categoryId: number) =>
      await db.transaction(
        async (tx) =>
          await addPromotionCategory(tx, { categoryId, id: made.id, storeId })
      );

    await expect(addAll(group.id)).resolves.toEqual({ added: 2 });
    await expect(addAll(chains.id)).resolves.toEqual({ added: 0 });
    await expect(addAll(loose.id)).resolves.toEqual({ added: 1 });

    expect(
      new Set(
        (
          await getPromotion(db, { id: made.id, storeId, today: TODAY })
        ).articles.map((article) => article.productId)
      )
    ).toEqual(new Set([chain.id, ring.id, bubbles.id]));
  });

  test("an article's form puts it in exactly the promotions it names", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const combo = await addPromotion(storeId, `Combo ${tag}`);
    const pair = await addPromotion(storeId, `Par ${tag}`);
    const set = async (promotionIds: number[]) =>
      await db.transaction(
        async (tx) =>
          await setArticlePromotions(tx, {
            productId: ring.id,
            promotionIds,
            storeId,
          })
      );
    const included = async () =>
      onlyIds(
        (
          await listArticlePromotions(db, {
            productId: ring.id,
            storeId,
            today: TODAY,
          })
        ).promotions,
        [combo.id, pair.id]
      ).map((row) => [row.id, row.included]);

    await set([combo.id, pair.id]);
    expect(await included()).toEqual([
      [pair.id, true],
      [combo.id, true],
    ]);

    await set([pair.id]);
    expect(await included()).toEqual([
      [pair.id, true],
      [combo.id, false],
    ]);

    await set([]);
    expect(await included()).toEqual([
      [pair.id, false],
      [combo.id, false],
    ]);
  });

  test("deleting an article takes it out of every promotion", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);
    await db.transaction(
      async (tx) =>
        await addPromotionProducts(tx, {
          id: made.id,
          productIds: [ring.id],
          storeId,
        })
    );

    const pairs = async () =>
      await db
        .select({
          productId: promotionProduct.productId,
          promotionId: promotionProduct.promotionId,
        })
        .from(promotionProduct)
        .where(
          and(
            eq(promotionProduct.promotionId, made.id),
            eq(promotionProduct.productId, ring.id)
          )
        );
    expect(await pairs()).toEqual([
      { productId: ring.id, promotionId: made.id },
    ]);

    await db.delete(product).where(inArray(product.id, [ring.id]));

    // The pair itself goes with the article, not only the article.
    expect(await pairs()).toEqual([]);
    expect(
      (await getPromotion(db, { id: made.id, storeId, today: TODAY })).articles
    ).toEqual([]);
  });
});

describe("an article's mark (FER-092)", () => {
  test("is the running promotion that leaves it cheapest, never one paused, and none outside one", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const signet = await addArticle(storeId, rings.id, `Sello ${tag}`);
    const band = await addArticle(storeId, rings.id, `Alianza ${tag}`);
    const loose = await addArticle(storeId, rings.id, `Suelto ${tag}`);
    // 3 for $ 600, $ 200 an article; 2 for $ 450, $ 225; 4 for $ 700, $ 175.
    const combo = await addPromotion(storeId, `Combo ${tag}`);
    const pairs = await addPromotion(storeId, `Pares ${tag}`);
    const four = await addPromotion(storeId, `Cuatro ${tag}`);
    await db
      .update(promotion)
      .set({ bundlePriceAmount: 45_000, bundleQuantity: 2 })
      .where(eq(promotion.id, pairs.id));
    await db
      .update(promotion)
      .set({ bundlePriceAmount: 70_000, bundleQuantity: 4 })
      .where(eq(promotion.id, four.id));
    await db
      .update(promotion)
      .set({ isActive: true })
      .where(inArray(promotion.id, [combo.id, pairs.id]));
    // The combo's own colors; the others keep the lime and the ink.
    await db
      .update(promotion)
      .set({ markColor: "#1e3a8a", markTextColor: "#ffffff" })
      .where(eq(promotion.id, combo.id));
    const fill = async (id: number, productIds: number[]) =>
      await db.transaction(
        async (tx) =>
          await addPromotionProducts(tx, { id, productIds, storeId })
      );
    await fill(combo.id, [signet.id, band.id]);
    await fill(pairs.id, [band.id]);
    // The cheapest of all, but paused.
    await fill(four.id, [signet.id]);

    const marks = await findPromotionMarks(db, {
      productIds: [signet.id, band.id, loose.id],
      storeId,
      today: TODAY,
    });

    // Each mark in the colors of the promotion it names.
    const mark = {
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      markColor: "#1e3a8a",
      markTextColor: "#ffffff",
      slug: combo.slug,
    };
    expect(marks).toEqual(
      new Map([
        [signet.id, mark],
        [band.id, mark],
      ])
    );
  });
});

describe("the cart's suggestions (FER-094)", () => {
  test("offer a running promotion's buyable articles outside the cart, those of the cart's categories first, and none of a paused one", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const earrings = await addCategory(storeId, `Aros ${tag}`);
    const inCart = await addArticle(storeId, rings.id, `En el carrito ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const soldOut = await addArticle(storeId, rings.id, `Agotado ${tag}`);
    const draft = await addArticle(storeId, rings.id, `Borrador ${tag}`);
    const earring = await addArticle(storeId, earrings.id, `Aro ${tag}`);
    await db
      .update(product)
      .set({ publishedAt: new Date(), status: "published" })
      .where(inArray(product.id, [inCart.id, ring.id, soldOut.id, earring.id]));
    await db
      .update(product)
      .set({ isAvailable: false })
      .where(eq(product.id, soldOut.id));
    const combo = await addPromotion(storeId, `Combo ${tag}`);
    const paused = await addPromotion(storeId, `Pausada ${tag}`);
    await db
      .update(promotion)
      .set({ isActive: true })
      .where(eq(promotion.id, combo.id));
    const fill = async (id: number, productIds: number[]) =>
      await db.transaction(
        async (tx) =>
          await addPromotionProducts(tx, { id, productIds, storeId })
      );
    // The earring before the ring in the promotion: the cart's category
    // still comes first.
    await fill(combo.id, [
      earring.id,
      inCart.id,
      ring.id,
      soldOut.id,
      draft.id,
    ]);
    await fill(paused.id, [earring.id]);
    // A day whose store order deals the earring before the ring: the cart's
    // category has to be what puts the ring first.
    const rankOn = async (id: number, day: string) =>
      (
        await db
          .select({ rank: storeOrderRank(day) })
          .from(product)
          .where(eq(product.id, id))
      )[0]?.rank ?? 0;
    let day: string | undefined;
    for (let date = 1; date <= 28 && day === undefined; date += 1) {
      const candidate = `2026-12-${String(date).padStart(2, "0")}`;
      // One day at a time: the first that deals them that way.
      // oxlint-disable-next-line no-await-in-loop -- each try depends on the last (1 here)
      if (
        (await rankOn(earring.id, candidate)) <
        (await rankOn(ring.id, candidate))
      ) {
        day = candidate;
      }
    }
    expect(day).toBeDefined();

    const suggestions = await listPromotionSuggestions(db, {
      cartIds: [inCart.id],
      currencyCode: "UYU",
      locale: "es",
      promotionIds: [combo.id, paused.id],
      storeId,
      today: day ?? TODAY,
    });

    expect(
      suggestions.map(({ articles, promotionId }) => [
        promotionId,
        articles.map((article) => article.title),
      ])
    ).toEqual([[combo.id, [`Anillo ${tag}`, `Aro ${tag}`]]]);
  });
});

describe("promotion writes under two writers", () => {
  test("two promotions named alike at once each get their own address", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const held = deferred();
    const locked = deferred<number>();
    const values = {
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      nameEn: null,
      nameEs: `Combo ${tag}`,
    };
    const first = db.transaction(async (tx) => {
      const row = await createPromotion(tx, { storeId, values });
      created.promotionIds.push(row.id);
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
      const row = await createPromotion(tx, { storeId, values });
      created.promotionIds.push(row.id);

      return row;
    });
    writers.push(second);

    try {
      // Without the store's promotion lock both would read the address as
      // free, and the second would fail on the unique index.
      await waitUntilAdvisoryBlocked(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    expect(await Promise.all([first, second])).toMatchObject([
      { slug: `combo-${tag}` },
      { slug: `combo-${tag}-2` },
    ]);
  });

  test("an article added while its promotion is being deleted answers NOT_FOUND, not a foreign key's failure", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);
    const held = deferred();
    const locked = deferred<number>();
    const first = db.transaction(async (tx) => {
      const deleted = await deletePromotion(tx, { id: made.id, storeId });
      locked.resolve(await backendPid(tx));
      await held.promise;

      return deleted;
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

      return await addPromotionProducts(tx, {
        id: made.id,
        productIds: [ring.id],
        storeId,
      });
    });
    writers.push(second);

    try {
      // The add holds the promotion before it writes: it waits for the
      // delete, then finds no promotion. Without that hold, its insert
      // would meet the deleted row's foreign key instead.
      await waitUntilBlockedBy(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    const [deleted, added] = await Promise.allSettled([first, second]);

    expect(deleted.status).toBe("fulfilled");
    expect(added).toMatchObject({
      reason: { code: "NOT_FOUND", message: "Promotion not found" },
      status: "rejected",
    });
  });

  test("two saves of an article's promotions at once leave the last set, never both merged", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const combo = await addPromotion(storeId, `Combo ${tag}`);
    const other = await addPromotion(storeId, `Otra ${tag}`);
    const held = deferred();
    const locked = deferred<number>();
    const first = db.transaction(async (tx) => {
      const saved = await setArticlePromotions(tx, {
        productId: ring.id,
        promotionIds: [combo.id],
        storeId,
      });
      locked.resolve(await backendPid(tx));
      await held.promise;

      return saved;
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

      return await setArticlePromotions(tx, {
        productId: ring.id,
        promotionIds: [other.id],
        storeId,
      });
    });
    writers.push(second);

    try {
      // The second save waits on the article until the first ends, then
      // reads what it wrote. Without that hold, neither would see the
      // other's row: each would delete nothing, and the article would end
      // in both promotions.
      await waitUntilBlockedBy(
        db,
        await readyOrFailed(waiting.promise, second),
        holder
      );
    } finally {
      held.resolve(undefined);
    }

    await Promise.all([first, second]);

    expect(
      (
        await listArticlePromotions(db, {
          productId: ring.id,
          storeId,
          today: TODAY,
        })
      ).promotions.flatMap((row) => (row.included ? [row.id] : []))
    ).toEqual([other.id]);
  });

  test("control: two saves of an article's promotions one after the other leave the last set", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const combo = await addPromotion(storeId, `Combo ${tag}`);
    const other = await addPromotion(storeId, `Otra ${tag}`);

    const save = async (promotionIds: number[]) =>
      await db.transaction(
        async (tx) =>
          await setArticlePromotions(tx, {
            productId: ring.id,
            promotionIds,
            storeId,
          })
      );

    await save([combo.id]);
    await save([other.id]);

    expect(
      (
        await listArticlePromotions(db, {
          productId: ring.id,
          storeId,
          today: TODAY,
        })
      ).promotions.flatMap((row) => (row.included ? [row.id] : []))
    ).toEqual([other.id]);
  });

  test("control: an article added before the delete holds the row is deleted with the promotion", async () => {
    const storeId = await theStoreId(db);
    const tag = uniqueTag();
    const rings = await addCategory(storeId, `Anillos ${tag}`);
    const ring = await addArticle(storeId, rings.id, `Anillo ${tag}`);
    const made = await addPromotion(storeId, `Combo ${tag}`);

    await db.transaction(
      async (tx) =>
        await addPromotionProducts(tx, {
          id: made.id,
          productIds: [ring.id],
          storeId,
        })
    );
    await db.transaction(
      async (tx) => await deletePromotion(tx, { id: made.id, storeId })
    );

    expect(
      (await listPromotions(db, { storeId, today: TODAY })).promotions.filter(
        (row) => row.id === made.id
      )
    ).toEqual([]);
  });
});
