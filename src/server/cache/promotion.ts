import { cacheLife, cacheTag } from "next/cache";

import type { Locale } from "@/lib/i18n/config";
import { catalogSlugSchema } from "@/lib/schemas/catalog";
import { promotionSharePhotos } from "@/lib/seo/promotion-metadata";
import { businessDay, type Currency } from "@/lib/utils/format";
import { catalogTag } from "@/server/cache/catalog";
import { dayLife } from "@/server/cache/day-life";
import { db } from "@/server/db";
import { getPromotionPage } from "@/server/services/promotion-page";

/**
 * Whether `slug` could be a promotion's address at all, answered before
 * any cache, so a stream of made-up addresses costs neither a query nor a
 * cache entry. The schema trims, an address does not: " combo " is not
 * "combo".
 */
export function couldBePromotion(slug: string): boolean {
  const parsed = catalogSlugSchema.safeParse(slug);

  return parsed.success && parsed.data === slug;
}

/**
 * The page of the store's promotion at `slug` in `locale` on the business
 * day `today`, while it runs, or `null` (FER-093), cached across requests:
 * tagged with the catalog, which every write to a promotion drops
 * (`writeToCatalog`), and refreshed within the day, as a banner is. The
 * day is the caller's, read once the request is there, so it is part of
 * the cache's key: a page cached before midnight is never served for the
 * day after, not even while it refreshes. An address that can never be a
 * promotion's is answered here, before the cache.
 */
export async function readPromotionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale,
  today: string
) {
  return couldBePromotion(slug)
    ? await readCachedPromotionPage(store, slug, locale, today)
    : null;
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

/**
 * What the share card of the store's promotion at `slug` draws in `locale`
 * (FER-099), or `null` while it does not run: its name, lead, rule and
 * colors, and the photos of its first articles on sale
 * (`promotionSharePhotos`), not every card of the page. The card is static
 * output with no request to read the day from, so the day is read inside
 * the cache, as an article's is (`readPublishedArticle`): refreshed by the
 * store's midnight, when one share right after it may still draw the day
 * before's card. Tagged with the catalog, as the page.
 */
export async function readPromotionCard(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale
) {
  return couldBePromotion(slug)
    ? await readCachedPromotionCard(store, slug, locale)
    : null;
}

async function readCachedPromotionCard(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale
) {
  "use cache";
  const now = new Date();
  cacheLife(dayLife(now));
  cacheTag(catalogTag(store.id));

  const page = await getPromotionPage(db, {
    currencyCode: store.currencyCode,
    locale,
    slug,
    storeId: store.id,
    today: businessDay(now),
  });

  return (
    page && {
      bundlePriceAmount: page.bundlePriceAmount,
      bundleQuantity: page.bundleQuantity,
      description: page.description,
      markColor: page.markColor,
      markTextColor: page.markTextColor,
      name: page.name,
      photos: promotionSharePhotos(page.articles),
    }
  );
}
