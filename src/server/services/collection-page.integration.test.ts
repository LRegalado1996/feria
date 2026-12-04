import { describe, expect, test, vi } from "vitest";

import { type DatabaseClient, db } from "@/server/db";
import {
  category,
  collection,
  collectionProduct,
  collectionTranslation,
  product,
  productImage,
  productTranslation,
} from "@/server/db/schema";
import { theStoreId, uniqueTag } from "@/server/test/one-store";

import { getCollectionPage, listIndexableCollections } from "./collection-page";
import { listStoreAddresses } from "./store-address";

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: "test",
  },
}));

const ROLLED_BACK = "Rolled back on purpose: this test keeps nothing";
const TODAY = "2026-12-05";

/**
 * Runs `work` on the store in a transaction that is rolled back, so the
 * rows it makes are seen by the reads inside it and by no other test. The
 * reads open a savepoint there instead of their own snapshot.
 */
async function rolledBack(
  work: (tx: DatabaseClient, storeId: number, tag: string) => Promise<void>
) {
  const run = db.transaction(async (tx) => {
    await work(tx, await theStoreId(tx), uniqueTag());

    throw new Error(ROLLED_BACK);
  });

  // A failed expectation inside rejects with its own message instead.
  await expect(run).rejects.toThrow(ROLLED_BACK);
}

/** A category of the test's own for its articles. */
async function addCategory(tx: DatabaseClient, storeId: number, tag: string) {
  const [row] = await tx
    .insert(category)
    .values({ position: 900, slug: `listas-${tag}`, storeId })
    .returning({ id: category.id });

  if (!row) {
    throw new Error("Inserting a category returned no row");
  }

  return row.id;
}

/**
 * An article titled `title`, published with `photos` photos (each a seed
 * file of its own) unless it is a draft; sold out when told.
 */
async function addArticle(
  tx: DatabaseClient,
  {
    categoryId,
    photos = 1,
    soldOut = false,
    status = "published",
    storeId,
    title,
  }: {
    categoryId: number;
    photos?: number;
    soldOut?: boolean;
    status?: "draft" | "published";
    storeId: number;
    title: string;
  }
) {
  const [row] = await tx
    .insert(product)
    .values({
      categoryId,
      isAvailable: !soldOut,
      priceAmount: 25_000,
      publishedAt: status === "published" ? new Date() : null,
      slug: title.toLowerCase().replaceAll(" ", "-"),
      status,
      storeId,
    })
    .returning({ id: product.id });

  if (!row) {
    throw new Error("Inserting an article returned no row");
  }

  await tx
    .insert(productTranslation)
    .values({ description: "", locale: "es", productId: row.id, title });

  if (photos > 0) {
    await tx.insert(productImage).values(
      Array.from({ length: photos }, (_, position) => ({
        height: 800,
        position,
        productId: row.id,
        url: `/seed/${title.toLowerCase().replaceAll(" ", "-")}-${String(position)}.jpg`,
        width: 600,
      }))
    );
  }

  return row.id;
}

/**
 * A list at `/<slug>`, named in Spanish (and English when given), holding
 * `productIds` in that order, at `position` in the lists' order.
 */
async function addList(
  tx: DatabaseClient,
  {
    cover = false,
    description = null,
    isPublished = true,
    nameEn,
    nameEs,
    position,
    productIds = [],
    slug,
    storeId,
  }: {
    cover?: boolean;
    description?: string | null;
    isPublished?: boolean;
    nameEn?: string;
    nameEs: string;
    position: number;
    productIds?: number[];
    slug: string;
    storeId: number;
  }
) {
  const [row] = await tx
    .insert(collection)
    .values({
      ...(cover
        ? {
            coverHeight: 960,
            coverPhoneHeight: 1200,
            coverPhoneUrl: `/seed/${slug}-phone.jpg`,
            coverPhoneWidth: 1200,
            coverUrl: `/seed/${slug}.jpg`,
            coverWidth: 2400,
          }
        : {}),
      isPublished,
      position,
      slug,
      storeId,
    })
    .returning({ id: collection.id });

  if (!row) {
    throw new Error("Inserting a list returned no row");
  }

  await tx
    .insert(collectionTranslation)
    .values([
      { collectionId: row.id, description, locale: "es", name: nameEs },
      ...(nameEn
        ? [{ collectionId: row.id, locale: "en" as const, name: nameEn }]
        : []),
    ]);

  if (productIds.length > 0) {
    await tx.insert(collectionProduct).values(
      productIds.map((productId, place) => ({
        collectionId: row.id,
        position: place,
        productId,
      }))
    );
  }

  return row.id;
}

/**
 * A store's articles and lists, under the test's tag: a published sold-out
 * ring, a draft, a published necklace with two photos and a published ring
 * with none; the list "Ojo turco" holding the sold-out ring, the draft and
 * the necklace, in that order, and the lists it may suggest, first in the
 * store's order (a development database the worker's clone came from may
 * hold lists of its own, which would crowd the six suggestions): one with
 * no cover, a covered one, a draft, one holding only the draft, and one
 * with no cover whose first article is the draft and whose next one has
 * photos. "Ojo turco" comes after them in the order though made before the
 * last two.
 */
async function seedStore(tx: DatabaseClient, storeId: number, tag: string) {
  const categoryId = await addCategory(tx, storeId, tag);
  const article = async (
    title: string,
    options: { photos?: number; soldOut?: boolean; status?: "draft" } = {}
  ) =>
    await addArticle(tx, {
      categoryId,
      storeId,
      title: `${title} ${tag}`,
      ...options,
    });
  const soldOut = await article("Anillo agotado", { soldOut: true });
  const draft = await article("Borrador", { status: "draft" });
  const necklace = await article("Collar", { photos: 2 });
  const bare = await article("Anillo sin foto", { photos: 0 });
  const list = async (
    name: string,
    position: number,
    options: Partial<Parameters<typeof addList>[1]> = {}
  ) =>
    await addList(tx, {
      nameEs: `${name} ${tag}`,
      position,
      slug: `${name.toLowerCase().replaceAll(" ", "-")}-${tag}`,
      storeId,
      ...options,
    });

  return {
    articles: { bare, draft, necklace, soldOut },
    lists: {
      before: await list("Antes", 0, { productIds: [necklace] }),
      covered: await list("Tapa", 0, { cover: true, productIds: [bare] }),
      draftList: await list("Borrador", 0, {
        isPublished: false,
        productIds: [necklace],
      }),
      evilEye: await list("Ojo turco", 1, {
        cover: true,
        description: "Collares y pulseras.\n\nPara regalar.",
        nameEn: `Evil eye ${tag}`,
        productIds: [soldOut, draft, necklace],
      }),
      onlyDraft: await list("Solo borrador", 0, { productIds: [draft] }),
      photoOnly: await list("Sin tapa", 0, {
        productIds: [draft, necklace, bare],
      }),
    },
    tag,
  };
}

describe("getCollectionPage on real rows", () => {
  test("a published list shows its published articles in its order, the sold-out one marked, and suggests the other lists with something to show, in order, pictured", async () => {
    await rolledBack(async (tx, storeId, tag) => {
      const { articles, lists } = await seedStore(tx, storeId, tag);

      const page = await getCollectionPage(tx, {
        currencyCode: "UYU",
        locale: "es",
        slug: `ojo-turco-${tag}`,
        storeId,
        today: TODAY,
      });

      expect(page).toMatchObject({
        cover: {
          alt: `Ojo turco ${tag}`,
          computer: { url: `/seed/ojo-turco-${tag}.jpg` },
        },
        description: {
          lang: "es",
          text: "Collares y pulseras.\n\nPara regalar.",
        },
        id: lists.evilEye,
        lang: "es",
        name: `Ojo turco ${tag}`,
        slug: `ojo-turco-${tag}`,
      });
      // The draft is left out; the sold-out ring stays, marked.
      expect(page?.articles.map((card) => [card.id, card.isAvailable])).toEqual(
        [
          [articles.soldOut, false],
          [articles.necklace, true],
        ]
      );
      // Only this test's lists: another's may share the store.
      const own = page?.others.filter((other) => other.slug.endsWith(tag));
      expect(own).toEqual([
        {
          id: lists.before,
          // No cover: its first article's first photo.
          image: {
            height: 800,
            url: `/seed/collar-${tag}-0.jpg`,
            width: 600,
          },
          lang: "es",
          name: `Antes ${tag}`,
          slug: `antes-${tag}`,
        },
        {
          id: lists.covered,
          // Covered: the phone's square cover.
          image: {
            height: 1200,
            url: `/seed/tapa-${tag}-phone.jpg`,
            width: 1200,
          },
          lang: "es",
          name: `Tapa ${tag}`,
          slug: `tapa-${tag}`,
        },
        {
          id: lists.photoOnly,
          // Its first article is a draft: the next one's photo.
          image: {
            height: 800,
            url: `/seed/collar-${tag}-0.jpg`,
            width: 600,
          },
          lang: "es",
          name: `Sin tapa ${tag}`,
          slug: `sin-tapa-${tag}`,
        },
      ]);
    });
  });

  test("in English, the English name over the Spanish intro, marked so", async () => {
    await rolledBack(async (tx, storeId, tag) => {
      await seedStore(tx, storeId, tag);

      await expect(
        getCollectionPage(tx, {
          currencyCode: "UYU",
          locale: "en",
          slug: `ojo-turco-${tag}`,
          storeId,
          today: TODAY,
        })
      ).resolves.toMatchObject({
        description: { lang: "es" },
        lang: "en",
        name: `Evil eye ${tag}`,
      });
    });
  });

  test.each([
    ["a draft list", (tag: string) => `borrador-${tag}`],
    ["an address no list has", (tag: string) => `ninguna-${tag}`],
  ])("%s is no page", async (_case, slugOf) => {
    await rolledBack(async (tx, storeId, tag) => {
      await seedStore(tx, storeId, tag);

      await expect(
        getCollectionPage(tx, {
          currencyCode: "UYU",
          locale: "es",
          slug: slugOf(tag),
          storeId,
          today: TODAY,
        })
      ).resolves.toBeNull();
    });
  });

  test("a published list whose articles are all drafts is a page with none", async () => {
    await rolledBack(async (tx, storeId, tag) => {
      await seedStore(tx, storeId, tag);

      const page = await getCollectionPage(tx, {
        currencyCode: "UYU",
        locale: "es",
        slug: `solo-borrador-${tag}`,
        storeId,
        today: TODAY,
      });

      expect(page?.articles).toEqual([]);
      expect(page?.name).toBe(`Solo borrador ${tag}`);
    });
  });
});

describe("listIndexableCollections on real rows", () => {
  test("lists the published lists holding a published article, in the lists' order, never a draft or one with nothing to show", async () => {
    await rolledBack(async (tx, storeId, tag) => {
      await seedStore(tx, storeId, tag);

      const listed = await listIndexableCollections(tx, {
        locale: "en",
        storeId,
      });

      expect(
        listed
          .filter((entry) => entry.path.endsWith(tag))
          .map((entry) => [entry.name, entry.path])
      ).toEqual([
        [`Antes ${tag}`, `/antes-${tag}`],
        [`Tapa ${tag}`, `/tapa-${tag}`],
        // Made after "Ojo turco", and still before it: the order is the
        // lists' place, the id only breaking ties.
        [`Sin tapa ${tag}`, `/sin-tapa-${tag}`],
        [`Evil eye ${tag}`, `/ojo-turco-${tag}`],
      ]);
    });
  });
});

describe("listStoreAddresses on real rows", () => {
  test("knows every published list's address, a draft's never", async () => {
    await rolledBack(async (tx, storeId, tag) => {
      await seedStore(tx, storeId, tag);

      const addresses = await listStoreAddresses(tx, { today: TODAY });

      // In no order of their own: the proxy only asks whether one is there.
      expect(
        new Set(addresses?.collections.filter((slug) => slug.endsWith(tag)))
      ).toEqual(
        new Set([
          `antes-${tag}`,
          `ojo-turco-${tag}`,
          `sin-tapa-${tag}`,
          `solo-borrador-${tag}`,
          `tapa-${tag}`,
        ])
      );
    });
  });
});
