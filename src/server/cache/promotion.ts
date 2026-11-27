import { cacheLife, cacheTag } from "next/cache";

import type { Locale } from "@/lib/i18n/config";
import { catalogSlugSchema } from "@/lib/schemas/catalog";
import { businessDay, type Currency } from "@/lib/utils/format";
import { catalogTag } from "@/server/cache/catalog";
import { dayLife } from "@/server/cache/day-life";
import { db } from "@/server/db";
import { getPromotionPage } from "@/server/services/promotion-page";

/**
 * The page of the store's promotion at `slug` in `locale` while it runs,
 * or `null` (FER-093), cached across requests: tagged with the catalog,
 * which every write to a promotion drops (`writeToCatalog`), and refreshed
 * at the next business day for its days, as a banner is. An address that
 * can never be a promotion's is answered here, before the cache, so a
 * stream of made-up addresses costs neither a query nor a cache entry.
 */
export async function readPromotionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale
) {
  const parsed = catalogSlugSchema.safeParse(slug);

  // The schema trims, an address does not: " combo " is not "combo".
  if (!parsed.success || parsed.data !== slug) {
    return null;
  }

  return await readCachedPromotionPage(store, slug, locale);
}

async function readCachedPromotionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale
) {
  "use cache";
  const now = new Date();
  cacheLife(dayLife(now));
  cacheTag(catalogTag(store.id));

  return await getPromotionPage(db, {
    currencyCode: store.currencyCode,
    locale,
    slug,
    storeId: store.id,
    today: businessDay(now),
  });
}
