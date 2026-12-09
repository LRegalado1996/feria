import type { MetadataRoute } from "next";
import { connection } from "next/server";

import {
  ALL_ARTICLES_PATH,
  articlePath,
  CONTACT_PATH,
  POLICY_PATHS,
  promotionPath,
} from "@/lib/catalog/paths";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/lib/i18n/config";
import { localizePath } from "@/lib/i18n/paths";
import { TERMS_UPDATED_AT } from "@/lib/policy/policy";
import { absoluteUrl, siteOrigin } from "@/lib/seo/origin";
import { businessDay } from "@/lib/utils/format";
import { readComingSoon } from "@/server/cache/coming-soon";
import { db } from "@/server/db";
import { listIndexableCollections } from "@/server/services/collection-page";
import { listIndexablePages } from "@/server/services/page-settings";
import { listRunningPromotionPages } from "@/server/services/promotion-page";
import {
  findIndexableStore,
  listIndexableArticles,
  listIndexableCategories,
} from "@/server/services/seo";

/** One page in every language, each naming the others (`hreflang`). */
function entries(
  origin: string,
  path: string,
  lastModified: Date
): MetadataRoute.Sitemap {
  const at = (locale: Locale) =>
    absoluteUrl(localizePath(path, locale), origin);
  // Spelled out so a new language fails the typecheck until it is listed.
  const languages: Record<Locale, string> = { en: at("en"), es: at("es") };

  return LOCALES.map((locale) => ({
    alternates: { languages },
    lastModified,
    url: languages[locale],
  }));
}

/** The later of `dates`. */
function latest(dates: Date[]) {
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

/**
 * `sitemap.xml` (FER-024): the store's home, the page of all its articles,
 * its contact page (FER-080), its shipping, exchanges and terms pages
 * (FER-103),
 * each group and category page that lists one (FER-043), every published
 * page built from sections but the home (FER-060), every published list
 * that holds a published article (FER-096), every running
 * promotion's page (FER-093) and every published
 * article, in Spanish and English. Read at request time, so a new article
 * is listed at once and the build needs no database. Empty while the
 * coming-soon page is published (FER-034): every page leads to it then. The
 * switch is the cached read the admin's flip invalidates.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();

  if ((await readComingSoon()).published) {
    return [];
  }

  const origin = siteOrigin();
  const store = await findIndexableStore(db);

  // Only a database whose migrations have not run has no store.
  if (!store) {
    return [];
  }

  const [articles, categories, pages, collections, promotions] =
    await Promise.all([
      listIndexableArticles(db, { storeId: store.id }),
      // A page's address is the same in both languages: the names are not
      // listed, so either language reads them.
      listIndexableCategories(db, {
        locale: DEFAULT_LOCALE,
        storeId: store.id,
      }),
      // The home is `/`, listed once as the home; its own address leads
      // there.
      listIndexablePages(db, { locale: DEFAULT_LOCALE, storeId: store.id }),
      listIndexableCollections(db, {
        locale: DEFAULT_LOCALE,
        storeId: store.id,
      }),
      // By the store's day, not UTC's (FER-093): a promotion's last day
      // lasts until the store's midnight, as the cart applies it.
      listRunningPromotionPages(db, {
        locale: DEFAULT_LOCALE,
        storeId: store.id,
        today: businessDay(new Date()),
      }),
    ]);
  const catalogChanged = latest([
    store.updatedAt,
    ...articles.map((row) => row.updatedAt),
  ]);

  return [
    ...entries(origin, "/", store.updatedAt),
    ...entries(origin, ALL_ARTICLES_PATH, catalogChanged),
    // The contact page (FER-080) says the store's own details: it changes
    // with the store's settings.
    ...entries(origin, CONTACT_PATH, store.updatedAt),
    // The policy pages (FER-103) name the store and its WhatsApp: dated by
    // the store's settings, like the contact page. The terms say the day
    // their words last changed: dated by the later of the two.
    ...entries(origin, POLICY_PATHS.shipping, store.updatedAt),
    ...entries(origin, POLICY_PATHS.exchanges, store.updatedAt),
    ...entries(
      origin,
      POLICY_PATHS.terms,
      latest([store.updatedAt, TERMS_UPDATED_AT])
    ),
    // Every group and category page with a published article (FER-043),
    // changed with the catalog or with its own texts.
    ...categories.flatMap((category) =>
      entries(
        origin,
        category.path,
        latest([catalogChanged, category.updatedAt])
      )
    ),
    // Every published page built from sections (FER-060), as it changed
    // with its own settings or the catalog it shows.
    ...pages.flatMap((entry) =>
      entries(origin, entry.path, latest([catalogChanged, entry.updatedAt]))
    ),
    // Every published list that holds a published article (FER-096), as it
    // changed with its own settings or the catalog it shows.
    ...collections.flatMap((entry) =>
      entries(origin, entry.path, latest([catalogChanged, entry.updatedAt]))
    ),
    // Every running promotion's page (FER-093), as it changed with its
    // own settings or the catalog it shows.
    ...promotions.flatMap((entry) =>
      entries(
        origin,
        promotionPath(entry.slug),
        latest([catalogChanged, entry.updatedAt])
      )
    ),
    ...articles.flatMap((article) =>
      entries(origin, articlePath(article.slug), article.updatedAt)
    ),
  ];
}
