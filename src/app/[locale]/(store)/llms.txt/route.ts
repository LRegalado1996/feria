import { connection } from "next/server";

import { getDictionary } from "@/content";
import { getPolicies } from "@/content/policies";
import { POLICY_PATHS } from "@/lib/catalog/paths";
import { isLocale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { policyValues } from "@/lib/policy/policy";
import { collectionLead } from "@/lib/seo/collection-metadata";
import { buildStoreLlms } from "@/lib/seo/llms";
import { siteOrigin } from "@/lib/seo/origin";
import { promotionSearchTexts } from "@/lib/seo/promotion-metadata";
import { businessDay } from "@/lib/utils/format";
import { db } from "@/server/db";
import { listIndexableCollections } from "@/server/services/collection-page";
import { listIndexablePages } from "@/server/services/page-settings";
import { listRunningPromotionPages } from "@/server/services/promotion-page";
import {
  findIndexableStore,
  listIndexableArticles,
  listIndexableCategories,
} from "@/server/services/seo";

/** The policy pages (FER-103), in the footer's order. */
const POLICIES = ["shipping", "exchanges", "terms"] as const;

interface LlmsContext {
  params: Promise<{ locale: string }>;
}

function notFound() {
  return new Response("Not found", {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    status: 404,
  });
}

/**
 * The store's `llms.txt` (FER-024), at `/llms.txt` and `/en/llms.txt`: its
 * name, tagline, categories, lists (FER-096), pages, promotions,
 * published articles and policy pages (FER-103) as Markdown for AI
 * assistants. Read at request time, so
 * a new article is listed at once and the build needs no database. A
 * language the site does not speak is a 404.
 */
export async function GET(_request: Request, { params }: LlmsContext) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    return notFound();
  }

  await connection();
  const store = await findIndexableStore(db);

  // Only a database whose migrations have not run has no store.
  if (!store) {
    return notFound();
  }

  const [articles, categories, collections, pages, promotions] =
    await Promise.all([
      listIndexableArticles(db, { storeId: store.id }),
      listIndexableCategories(db, { locale, storeId: store.id }),
      listIndexableCollections(db, { locale, storeId: store.id }),
      listIndexablePages(db, { locale, storeId: store.id }),
      // By the store's day, not UTC's (FER-093): a promotion's last day
      // lasts until the store's midnight, as the cart applies it.
      listRunningPromotionPages(db, {
        locale,
        storeId: store.id,
        today: businessDay(new Date()),
      }),
    ]);
  const dictionary = getDictionary(locale);
  const policies = getPolicies(locale);
  const body = buildStoreLlms({
    articles,
    categories,
    // Each with what it is, as its page says it.
    collections: collections.map((entry) => ({
      description: collectionLead(entry, locale),
      name: entry.name,
      path: entry.path,
    })),
    copy: dictionary.seo.llms,
    currencyCode: store.currencyCode,
    locale,
    origin: siteOrigin(),
    pages,
    // Each with what it says, the words its page gives search engines.
    policies: POLICIES.map((policy) => ({
      description: interpolate(policies.pages[policy].description, {
        ...policyValues(locale),
        store: store.name,
      }),
      name: dictionary.storefront.shell.policies[policy],
      path: POLICY_PATHS[policy],
    })),
    // Each with what it is, the words its page gives search engines.
    promotions: promotions.map((entry) => ({
      description: promotionSearchTexts(entry, store, {
        copy: dictionary.storefront,
        locale,
      }).description,
      name: entry.name,
      slug: entry.slug,
    })),
    store,
  });

  return new Response(body, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
