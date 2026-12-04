import { cacheLife, cacheTag } from "next/cache";

import type { Locale } from "@/lib/i18n/config";
import { isCollectionSlug } from "@/lib/schemas/collection";
import type { Currency } from "@/lib/utils/format";
import { catalogTag } from "@/server/cache/catalog";
import { dayLife } from "@/server/cache/day-life";
import { db } from "@/server/db";
import { getCollectionPage } from "@/server/services/collection-page";

/**
 * The page of the store's published list at `slug` in `locale` on the
 * business day `today`, or `null` (FER-096), cached across requests. Tagged
 * with the catalog, which every write to a list drops (the `collection`
 * router writes through `writeToCatalog`) and so does every write a shopper
 * would see of an article: its articles, their prices, photos and marks,
 * and the other lists it suggests, all come from it. Refreshed within the
 * day, as a promotion's page is: its cards carry the marks of the
 * promotions running on `today` (FER-092), and the day is the caller's,
 * read once the request is there, so it is part of the cache's key and a
 * page cached before midnight is never served for the day after. An
 * address that can never be a list's is answered here, before the cache,
 * so a stream of made-up addresses costs neither a query nor a cache
 * entry.
 */
export async function readCollectionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale,
  today: string
) {
  if (!isCollectionSlug(slug)) {
    return null;
  }

  return await readCachedCollectionPage(store, slug, locale, today);
}

async function readCachedCollectionPage(
  store: { currencyCode: Currency; id: number },
  slug: string,
  locale: Locale,
  today: string
) {
  "use cache";
  cacheLife(dayLife(new Date()));
  cacheTag(catalogTag(store.id));

  return await getCollectionPage(db, {
    currencyCode: store.currencyCode,
    locale,
    slug,
    storeId: store.id,
    today,
  });
}
