import { describe, expect, test, vi } from "vitest";

import { CATALOG_SLUG_MAX_LENGTH } from "@/lib/schemas/catalog";
import { db } from "@/server/db";

import { readPromotionPage } from "./promotion";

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
  test("reads the promotion's page on the store's day, tagged with the catalog and refreshed by midnight", async () => {
    // 23:30 on December 5 in Montevideo: half an hour to the next day.
    vi.setSystemTime(new Date("2026-12-06T02:30:00.000Z"));
    getPromotionPage.mockResolvedValue({ name: "Armá tu combo" });

    await expect(readPromotionPage(STORE, "combo", "es")).resolves.toEqual({
      name: "Armá tu combo",
    });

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
      revalidate: 1800,
    });
  });

  test.each([
    ["spaces around it", " combo "],
    ["capitals", "Combo"],
    ["too long", "a".repeat(CATALOG_SLUG_MAX_LENGTH + 1)],
  ])(
    "an address that can never be a promotion's (%s) is none, asking nothing",
    async (_case, slug) => {
      await expect(readPromotionPage(STORE, slug, "en")).resolves.toBeNull();
      expect(getPromotionPage).not.toHaveBeenCalled();
    }
  );
});
