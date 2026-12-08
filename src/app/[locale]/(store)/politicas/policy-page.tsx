import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { JsonLd } from "@/app/_components/atoms/json-ld";
import { StoreFrame } from "@/app/_components/organisms/store-frame";
import { StorePolicy } from "@/app/_components/organisms/store-policy";
import { getDictionary } from "@/content";
import { getPolicies } from "@/content/policies";
import { POLICY_PATHS, type PolicyKey } from "@/lib/catalog/paths";
import { interpolate } from "@/lib/i18n/interpolate";
import { buildAlternates } from "@/lib/i18n/metadata";
import { localizePath } from "@/lib/i18n/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { policyValues } from "@/lib/policy/policy";
import { absoluteUrl } from "@/lib/seo/origin";
import { defaultShareImage } from "@/lib/seo/share-card";
import { storeTitle } from "@/lib/seo/store-metadata";
import { breadcrumbList } from "@/lib/seo/structured-data";
import { readStore } from "@/server/cache/store";

import { StorePageFooter } from "../store-page-footer";
import { shellOf } from "../store-shell";

/** What each policy page's route receives: its language. */
export interface PolicyPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * A policy page's own title and description, in the page's language, with
 * its canonical address and its twin in the other language. Read at
 * request time like the page: the build has no database, and the
 * description names the store.
 */
export async function policyMetadata(
  policy: PolicyKey,
  params: PolicyPageProps["params"]
): Promise<Metadata> {
  const locale = await readLocale(params);
  await connection();
  const store = await readStore();
  const title = getDictionary(locale).storefront.shell.policies[policy];

  if (!store) {
    return { title };
  }

  const description = interpolate(
    getPolicies(locale).pages[policy].description,
    { ...policyValues(locale), store: store.name }
  );

  return {
    alternates: buildAlternates(POLICY_PATHS[policy], locale),
    description,
    openGraph: {
      description,
      images: [defaultShareImage(locale)],
      siteName: store.name,
      title,
      type: "website",
    },
    title: { absolute: storeTitle(title, store.name) },
  };
}

/**
 * One of the store's policy pages (FER-103), at `/politicas/envios`,
 * `/politicas/cambios` and `/politicas/terminos` in both languages: how an
 * order reaches the shopper, how to exchange it, and the terms the store
 * sells under. Each is a folder of its own under `politicas`, a word no
 * category, page or list can take (`RESERVED_CATEGORY_SLUGS`), and renders
 * like the contact page: the store is read per request, from the cache,
 * before anything is sent, and the page and its footer sit behind no
 * boundary, so a crawler that runs no script reads every word
 * (docs/agents/nextjs.md § Store pages). Each route says so to Next's
 * instant-navigation check (`instant = false`).
 */
export async function PolicyPageView({
  params,
  policy,
}: PolicyPageProps & { policy: PolicyKey }) {
  const locale = await readLocale(params);
  // The build has no database: the store is read once a request is there.
  await connection();
  const store = await readStore();

  // Only a database whose migrations have not run has no store.
  if (!store) {
    notFound();
  }

  const { storefront } = getDictionary(locale);
  const shell = await shellOf(store, locale);
  const home = absoluteUrl(localizePath("/", locale));
  const here = absoluteUrl(localizePath(POLICY_PATHS[policy], locale));

  return (
    <StoreFrame
      copy={storefront.shell}
      currentPath={POLICY_PATHS[policy]}
      locale={locale}
      {...shell}
    >
      <main data-slot="store-policy-page" data-testid="store-policy-page">
        <JsonLd
          data={breadcrumbList([
            { name: storefront.shell.home, url: home },
            { name: storefront.shell.policies[policy], url: here },
          ])}
        />
        <StorePolicy
          copy={getPolicies(locale)}
          locale={locale}
          policy={policy}
          shell={storefront.shell}
          store={store}
        />
      </main>
      <StorePageFooter locale={locale} store={store} />
    </StoreFrame>
  );
}
