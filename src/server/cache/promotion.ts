import { cacheLife, cacheTag } from "next/cache";

import type { Locale } from "@/lib/i18n/config";
import { catalogSlugSchema } from "@/lib/schemas/catalog";
import type { Currency } from "@/lib/utils/format";
import { catalogTag } from "@/server/cache/catalog";
import { dayLife } from "@/server/cache/day-life";
import { db } from "@/server/db";
import { getPromotionPage } from "@/server/services/promotion-page";

/**
 * The page of the store's promotion at `slug` in `locale` on the business
 * day `today`, while it runs, or `null` (FER-093), cached across requests:
 * tagged with the catalog, which every write to a promotion drops
 * (`writeToCatalog`), and refreshed within the day, as a banner is. The
 * day is the caller's, read once the request is there, so it is part of
 * the cache's key: a page cached before midnight is never served for the
 * day after, not even while it refreshes. An address that can never be a
 * promotion's is answered here, before the cache, so a stream of made-up
 * addresses costs neither a query nor a cache entry.
 */
export async function readPromotionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale,
  today: string
) {
  const parsed = catalogSlugSchema.safeParse(slug);

  // The schema trims, an address does not: " combo " is not "combo".
  if (!parsed.success || parsed.data !== slug) {
    return null;
  }

  return await readCachedPromotionPage(store, slug, locale, today);
}

async function readCachedPromotionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale,
  today: string
) {
  "use cache";
  cacheLife(dayLife(new Date()));
  cacheTag(catalogTag(store.id));

  return await getPromotionPage(db, {
    currencyCode: store.currencyCode,
    locale,
    slug,
    storeId: store.id,
    today,
  });
}
