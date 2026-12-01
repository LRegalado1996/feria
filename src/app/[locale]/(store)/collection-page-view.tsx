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
import { excerpt } from "@/lib/seo/article-metadata";
import { absoluteUrl } from "@/lib/seo/origin";
import { defaultShareImage } from "@/lib/seo/share-card";
import { storeTitle } from "@/lib/seo/store-metadata";
import { breadcrumbList, collectionPage } from "@/lib/seo/structured-data";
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
 * The page's description: its own for search engines, else the start of
 * its intro text when that is in the page's language, else words made from
 * its name and the store's in that language (an intro only in Spanish
 * shows on the English page, but a search engine is told the English
 * words), as a promotion's page does (FER-093).
 */
function descriptionOf({ list, locale, store }: LoadedCollection): string {
  if (list.seoDescription) {
    return list.seoDescription;
  }

  if (list.description?.lang === locale) {
    return excerpt(list.description.text);
  }

  return interpolate(getDictionary(locale).storefront.collection.description, {
    name: list.name,
    store: store.name,
  });
}

/**
 * A list's title, description, canonical address and `hreflang`, and its
 * share card (FER-096): its own texts for search engines, else its name
 * with the store's and the start of its intro text (`descriptionOf`); its
 * cover as the card, else the brand's. A list with no article to show is
 * no page for a search engine, as a category with none (FER-079); its
 * links are followed.
 */
export function collectionPageMetadata(loaded: LoadedCollection): Metadata {
  const { list, locale, store } = loaded;
  const description = descriptionOf(loaded);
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
      title: list.seoTitle ?? list.name,
      type: "website",
    },
    ...(list.articles.length === 0
      ? { robots: { follow: true, index: false } }
      : {}),
    title: { absolute: list.seoTitle ?? storeTitle(list.name, store.name) },
  };
}

/**
 * A list's page (FER-096) in the store's frame: its cover, name, intro,
 * articles and the other lists (`organisms/store-collection`), and its
 * structured data, the list as a `CollectionPage` of its articles (an
 * `ItemList`) and the trail from the home (`BreadcrumbList`). Everything
 * is read before anything is sent, behind no boundary, so a crawler that
 * runs no script reads it all.
 */
export async function CollectionPageView(loaded: LoadedCollection) {
  const { list, locale, store } = loaded;
  const { storefront } = getDictionary(locale);
  const path = `/${list.slug}`;
  const here = absoluteUrl(localizePath(path, locale));
  const trail = [
    {
      name: storefront.shell.home,
      url: absoluteUrl(localizePath("/", locale)),
    },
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
          ]}
        />
        <StoreCollection collection={list} copy={storefront} locale={locale} />
      </main>
      <StorePageFooter locale={locale} store={store} />
    </StoreFrame>
  );
}
