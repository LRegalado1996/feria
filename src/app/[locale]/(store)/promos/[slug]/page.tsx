import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { JsonLd } from "@/app/_components/atoms/json-ld";
import { StoreFrame } from "@/app/_components/organisms/store-frame";
import { StorePromotion } from "@/app/_components/organisms/store-promotion";
import { getDictionary } from "@/content";
import { articlePath, promotionPath } from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { buildAlternates } from "@/lib/i18n/metadata";
import { localizePath } from "@/lib/i18n/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { absoluteUrl } from "@/lib/seo/origin";
import {
  promotionSearchTexts,
  promotionSharePhotos,
} from "@/lib/seo/promotion-metadata";
import {
  breadcrumbList,
  collectionPage,
  STORE_LOGO_PATH,
  storeOrganization,
} from "@/lib/seo/structured-data";
import { businessDay } from "@/lib/utils/format";
import { readPromotionPage } from "@/server/cache/promotion";
import { readStore } from "@/server/cache/store";
import type { PromotionPage as Promotion } from "@/server/services/promotion-page";
import type { PublicStore } from "@/server/services/store";

import { StorePageFooter } from "../../store-page-footer";
import { shellOf } from "../../store-shell";

// Like the contact page, it waits for the store and the promotion before
// anything is sent: a crawler that runs no script reads all of it in the
// HTML (docs/agents/nextjs.md § Store pages).
export const instant = false;

interface PromotionPageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/**
 * The store and the promotion at the address, read once a request is
 * there (the build has no database): a promotion that does not run today,
 * or an address that is none, is the not-found page.
 */
async function resolve({ params }: PromotionPageProps) {
  const locale = await readLocale(params);
  const { slug } = await params;
  await connection();
  const store = await readStore();

  // Only a database whose migrations have not run has no store.
  if (!store) {
    notFound();
  }

  // The store's day, read with the request: the cache keeps one page per
  // day, so the one cached before midnight never answers after it.
  const promotion = await readPromotionPage(
    store,
    slug,
    locale,
    businessDay(new Date())
  );

  if (!promotion) {
    notFound();
  }

  return { locale, promotion, store };
}

/**
 * The promotion's words for search engines and chat previews in `locale`
 * (`promotionSearchTexts`): its lead in the page's language, else its rule
 * in that language, and its title.
 */
function searchTexts(promotion: Promotion, store: PublicStore, locale: Locale) {
  return promotionSearchTexts(promotion, store, {
    copy: getDictionary(locale).storefront,
    locale,
  });
}

/**
 * The promotion's title, description, canonical address and its twin in
 * the other language, and its share card: its cover, else a card of its
 * own (`opengraph-image.tsx` beside this page: its rule, name and photos),
 * which Next names, alt text included, only while this `openGraph` names
 * no image. Chats that read Twitter's tags get the same image and alt.
 */
export async function generateMetadata(
  props: PromotionPageProps
): Promise<Metadata> {
  const { locale, promotion, store } = await resolve(props);
  const { description, pageTitle } = searchTexts(promotion, store, locale);
  const { cover } = promotion;

  return {
    alternates: buildAlternates(promotionPath(promotion.slug), locale),
    description,
    openGraph: {
      description,
      ...(cover
        ? {
            images: [
              {
                alt: cover.alt,
                height: cover.computer.height,
                url: absoluteUrl(cover.computer.url),
                width: cover.computer.width,
              },
            ],
          }
        : {}),
      siteName: store.name,
      title: promotion.name,
      type: "website",
    },
    title: { absolute: pageTitle },
  };
}

/**
 * A promotion's page (FER-093), `/promos/<slug>` in both languages, while
 * the promotion runs: its cover, name, rule, lead, articles and terms,
 * for the home's banner to lead to and to share by WhatsApp. A folder of
 * its own, which the router and the proxy leave to it (`OWN_ROUTES`), and
 * a word no category or page can take (`RESERVED_CATEGORY_SLUGS`).
 */
export default async function PromotionPage(props: PromotionPageProps) {
  const { locale, promotion, store } = await resolve(props);
  const { storefront } = getDictionary(locale);
  const home = absoluteUrl(localizePath("/", locale));
  const here = absoluteUrl(localizePath(promotionPath(promotion.slug), locale));
  const trail = [
    { name: storefront.shell.home, url: home },
    { name: promotion.name, url: here },
  ];

  return (
    <StoreFrame
      copy={storefront.shell}
      currentPath={promotionPath(promotion.slug)}
      locale={locale}
      {...await shellOf(store, locale)}
    >
      <main data-slot="store-promotion-page" data-testid="store-promotion-page">
        <JsonLd
          data={[
            collectionPage({
              breadcrumb: trail,
              description: searchTexts(promotion, store, locale).description,
              // What shows it: its cover, else its articles' photos, as
              // its share card draws them.
              images: (promotion.cover
                ? [promotion.cover.computer.url]
                : promotionSharePhotos(promotion.articles)
              ).map((url) => absoluteUrl(url)),
              isPartOf: { name: store.name, url: home },
              items: promotion.articles.map((article) => ({
                name: article.title,
                url: absoluteUrl(
                  localizePath(articlePath(article.slug), locale)
                ),
              })),
              locale,
              name: promotion.name,
              url: here,
            }),
            breadcrumbList(trail),
            // The store behind the promotion, as an article's page names it.
            storeOrganization({
              instagramUrl: store.instagramUrl,
              logoUrl: absoluteUrl(STORE_LOGO_PATH),
              name: store.name,
              tiktokUrl: store.tiktokUrl,
              url: home,
            }),
          ]}
        />
        <StorePromotion
          copy={storefront}
          locale={locale}
          promotion={{ ...promotion, currencyCode: store.currencyCode }}
        />
      </main>
      <StorePageFooter locale={locale} store={store} />
    </StoreFrame>
  );
}
