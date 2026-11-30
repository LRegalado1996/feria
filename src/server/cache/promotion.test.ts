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
