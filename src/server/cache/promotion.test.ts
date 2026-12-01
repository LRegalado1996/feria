import { describe, expect, test, vi } from "vitest";

import { CATALOG_SLUG_MAX_LENGTH } from "@/lib/schemas/catalog";
import { db } from "@/server/db";

import {
  couldBePromotion,
  readPromotionCard,
  readPromotionPage,
} from "./promotion";

const { cacheLife, cacheTag, getPromotionPage } = vi.hoisted(() => ({
  cacheLife: vi.fn<(profile: unknown) => void>(),
  cacheTag: vi.fn<(...tags: string[]) => void>(),
  getPromotionPage: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

// Next's cache only exists inside a Next render. Outside it `"use cache"` is
// a plain string, so the function under test runs on every call.
vi.mock("next/cache", () => ({
  cacheLife,
  cacheTag,
  revalidateTag: vi.fn(),
}));

// The queries are `src/server/services/promotion-page.test.ts`'s: here only
// what the cache layer adds around them.
vi.mock("@/server/services/promotion-page", () => ({ getPromotionPage }));

const STORE = { currencyCode: "UYU" as const, id: 7 };

describe("readPromotionPage", () => {
  test.each([
    // 23:30 on December 5 in Montevideo: half an hour to the next day.
    ["on the day the clock says", "2026-12-06T02:30:00.000Z", 1800],
    // Two seconds into December 6: a request that read its day just
    // before midnight still gets December 5's page, its own cache entry,
    // and never the one the clock inside the cache would pick.
    [
      "on the day it is given, not the clock's",
      "2026-12-06T03:00:02.000Z",
      3600,
    ],
  ])(
    "reads the promotion's page %s, tagged with the catalog and refreshed by midnight",
    async (_case, now, revalidate) => {
      vi.setSystemTime(new Date(now));
      getPromotionPage.mockResolvedValue({ name: "Armá tu combo" });

      await expect(
        readPromotionPage(STORE, "combo", "es", "2026-12-05")
      ).resolves.toEqual({ name: "Armá tu combo" });

      expect(getPromotionPage).toHaveBeenCalledExactlyOnceWith(db, {
        currencyCode: "UYU",
        locale: "es",
        slug: "combo",
        storeId: 7,
        today: "2026-12-05",
      });
      expect(cacheTag).toHaveBeenCalledExactlyOnceWith("catalog:7");
      expect(cacheLife).toHaveBeenCalledExactlyOnceWith({
        expire: 86_400,
        revalidate,
      });
    }
  );

  test.each([
    ["spaces around it", " combo "],
    ["capitals", "Combo"],
    ["too long", "a".repeat(CATALOG_SLUG_MAX_LENGTH + 1)],
  ])(
    "an address that can never be a promotion's (%s) is none, asking nothing",
    async (_case, slug) => {
      await expect(
        readPromotionPage(STORE, slug, "en", "2026-12-05")
      ).resolves.toBeNull();
      expect(getPromotionPage).not.toHaveBeenCalled();
    }
  );
});

describe("couldBePromotion", () => {
  test.each([
    ["an address", "combo", true],
    ["one with spaces around it", " combo ", false],
    ["one with capitals", "Combo", false],
    ["one too long", "a".repeat(CATALOG_SLUG_MAX_LENGTH + 1), false],
    ["the build's sample", "__sample__", false],
  ])("says whether %s could be a promotion's", (_case, slug, could) => {
    expect(couldBePromotion(slug)).toBe(could);
  });
});

describe("readPromotionCard (FER-099)", () => {
  /** An article's card as the page has it: its photo and whether it sells. */
  function makeArticle(url: string | null, isAvailable = true) {
    return { cover: url === null ? null : { url }, isAvailable };
  }

  /** The page of a running promotion, or none, at the clock's `now`. */
  function setup({
    now = "2026-12-06T02:30:00.000Z",
    page = {
      articles: [
        makeArticle("/a.jpg"),
        makeArticle("/agotado.jpg", false),
        makeArticle("/b.jpg"),
        makeArticle(null),
        makeArticle("/c.jpg"),
        makeArticle("/d.jpg"),
        makeArticle("/e.jpg"),
      ],
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      cover: null,
      description: { lang: "es", text: "Llevá tres." },
      markColor: "#c8f31d",
      markTextColor: "#15160f",
      name: "Promo feria",
      terms: null,
    },
  }: { now?: string; page?: Record<string, unknown> | null } = {}) {
    vi.setSystemTime(new Date(now));
    getPromotionPage.mockResolvedValue(page);
  }

  test("reads the running promotion on the store's day by the clock and answers its rule, words, colors and the first four photos on sale", async () => {
    // 23:30 on December 5 in Montevideo: still the 5th, half an hour to go.
    setup();

    await expect(readPromotionCard(STORE, "combo", "en")).resolves.toEqual({
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      description: { lang: "es", text: "Llevá tres." },
      markColor: "#c8f31d",
      markTextColor: "#15160f",
      name: "Promo feria",
      photos: ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"],
    });
    expect(getPromotionPage).toHaveBeenCalledExactlyOnceWith(db, {
      currencyCode: "UYU",
      locale: "en",
      slug: "combo",
      storeId: 7,
      today: "2026-12-05",
    });
    // Tagged with the catalog, as the page: a promotion's write drops it.
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith("catalog:7");
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith({
      expire: 86_400,
      revalidate: 1800,
    });
  });

  test("past the store's midnight, reads the new day's", async () => {
    setup({ now: "2026-12-06T03:00:02.000Z" });

    await readPromotionCard(STORE, "combo", "es");

    expect(getPromotionPage).toHaveBeenCalledExactlyOnceWith(db, {
      currencyCode: "UYU",
      locale: "es",
      slug: "combo",
      storeId: 7,
      today: "2026-12-06",
    });
  });

  test("a promotion that does not run has no card", async () => {
    setup({ page: null });

    await expect(readPromotionCard(STORE, "combo", "es")).resolves.toBeNull();
  });

  test("an address that can never be a promotion's has none, asking nothing", async () => {
    setup();

    await expect(readPromotionCard(STORE, " combo ", "es")).resolves.toBeNull();
    expect(getPromotionPage).not.toHaveBeenCalled();
    expect(cacheTag).not.toHaveBeenCalled();
  });
});
