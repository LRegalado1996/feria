import type { Metadata } from "next";
import { connection } from "next/server";
import { cache } from "react";

import { JsonLd } from "@/app/_components/atoms/json-ld";
import { StoreCollection } from "@/app/_components/organisms/store-collection";
import { StoreFrame } from "@/app/_components/organisms/store-frame";
import { getDictionary } from "@/content";
import { articlePath } from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { buildAlternates } from "@/lib/i18n/metadata";
import { localizePath } from "@/lib/i18n/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { collectionLead } from "@/lib/seo/collection-metadata";
import { absoluteUrl } from "@/lib/seo/origin";
import { pageImages } from "@/lib/seo/page-images";
import { defaultShareImage } from "@/lib/seo/share-card";
import { storeTitle } from "@/lib/seo/store-metadata";
import {
  breadcrumbList,
  collectionPage,
  STORE_LOGO_PATH,
  storeOrganization,
} from "@/lib/seo/structured-data";
import { businessDay } from "@/lib/utils/format";
import { readCollectionPage } from "@/server/cache/collection";
import { readStore } from "@/server/cache/store";
import type { CollectionPage } from "@/server/services/collection-page";
import type { PublicStore } from "@/server/services/store";

import { StorePageFooter } from "./store-page-footer";
import type { StorePageRouteProps } from "./store-page-view";
import { shellOf } from "./store-shell";

/**
 * The store's published list at `/<slug>` (FER-096), read once per request
 * (the metadata and the page share it) once the request is there, or
 * `null` for the catalog's turn: no list there, or a draft, which has no
 * page for anyone.
 */
const loadCollectionPage = cache(async (locale: Locale, slug: string) => {
  await connection();
  const store = await readStore();

  // Only a database whose migrations have not run has no store.
  if (!store) {
    return null;
  }

  // The store's day, read with the request: the cache keeps one page per
  // day, for the promotions' marks on its cards. Only what the read needs
  // keys it, so a store edit leaves the list's entry where it was.
  const list = await readCollectionPage(
    { currencyCode: store.currencyCode, id: store.id },
    slug,
    locale,
    businessDay(new Date())
  );

  return list ? { list, store } : null;
});

/** The list at the route's address, or `null` for the catalog's turn. */
export async function resolveCollectionPage({ params }: StorePageRouteProps) {
  const locale = await readLocale(params);
  const { group } = await params;
  const loaded = await loadCollectionPage(locale, group);

  return loaded ? { ...loaded, locale } : null;
}

interface LoadedCollection {
  list: CollectionPage;
  locale: Locale;
  store: PublicStore;
}

/**
 * The page's description: what its admin says the list is
 * (`collectionLead`), else words made from its name and the store's in the
 * page's language, as a promotion's page does (FER-093).
 */
function descriptionOf({ list, locale, store }: LoadedCollection): string {
  return (
    collectionLead(list, locale) ||
    interpolate(getDictionary(locale).storefront.collection.description, {
      name: list.name,
      store: store.name,
    })
  );
}

/**
 * A list's title, description, canonical address and `hreflang`, and its
 * share card (FER-096): its own texts for search engines in the page's
 * language, else its name with the store's and the start of its intro text
 * (`descriptionOf`); its cover as the card, else the brand's. A list with no
 * article to show is no page for a search engine, as a category with none
 * (FER-079); its links are followed.
 */
export function collectionPageMetadata(loaded: LoadedCollection): Metadata {
  const { list, locale, store } = loaded;
  const description = descriptionOf(loaded);
  // In its name's language, as its description (`collectionLead`): never a
  // Spanish title for the English page.
  const searchTitle = list.lang === locale ? list.seoTitle : null;
  const { cover } = list;

  return {
    alternates: buildAlternates(`/${list.slug}`, locale),
    description,
    openGraph: {
      description,
      // This `openGraph` replaces the layout's, card included: a list
      // without a cover names the brand's card again.
      images: [
        cover
          ? {
              alt: cover.alt,
              height: cover.computer.height,
              url: absoluteUrl(cover.computer.url),
              width: cover.computer.width,
            }
          : defaultShareImage(locale),
      ],
      siteName: store.name,
      title: searchTitle ?? list.name,
      type: "website",
    },
    ...(list.articles.length === 0
      ? { robots: { follow: true, index: false } }
      : {}),
    title: { absolute: searchTitle ?? storeTitle(list.name, store.name) },
  };
}

/**
 * A list's page (FER-096) in the store's frame: its cover, name, intro,
 * articles and the other lists (`organisms/store-collection`), and its
 * structured data, as a promotion's page (FER-099): the list as a
 * `CollectionPage` of its articles (an `ItemList`) on the store's site, the
 * trail from the home (`BreadcrumbList`) and the store behind it
 * (`Organization`). Everything is read before anything is sent, behind no
 * boundary, so a crawler that runs no script reads it all.
 */
export async function CollectionPageView(loaded: LoadedCollection) {
  const { list, locale, store } = loaded;
  const { storefront } = getDictionary(locale);
  const path = `/${list.slug}`;
  const home = absoluteUrl(localizePath("/", locale));
  const here = absoluteUrl(localizePath(path, locale));
  const trail = [
    { name: storefront.shell.home, url: home },
    { name: list.name, url: here },
  ];

  return (
    <StoreFrame
      copy={storefront.shell}
      currentPath={path}
      locale={locale}
      {...await shellOf(store, locale)}
    >
      <main
        data-slot="store-collection-page"
        data-testid="store-collection-page"
      >
        <JsonLd
          data={[
            collectionPage({
              breadcrumb: trail,
              description: descriptionOf(loaded),
              images: pageImages(list),
              isPartOf: { name: store.name, url: home },
              items: list.articles.map((article) => ({
                name: article.title,
                url: absoluteUrl(
                  localizePath(articlePath(article.slug), locale)
                ),
              })),
              locale,
              name: list.name,
              url: here,
            }),
            breadcrumbList(trail),
            storeOrganization({
              instagramUrl: store.instagramUrl,
              logoUrl: absoluteUrl(STORE_LOGO_PATH),
              name: store.name,
              tiktokUrl: store.tiktokUrl,
              url: home,
            }),
          ]}
        />
        <StoreCollection collection={list} copy={storefront} locale={locale} />
      </main>
      <StorePageFooter locale={locale} store={store} />
    </StoreFrame>
  );
}
