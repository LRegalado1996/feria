import type { BRAND_LOGO_FILES } from "@/lib/brand/logo-svg";
import {
  DELIVERY_REGION,
  deliversFree,
  EXCHANGE_WINDOW_DAYS,
  FREE_DELIVERY_CURRENCY,
  POLICY_COUNTRY,
} from "@/lib/policy/policy";
import type { Currency } from "@/lib/utils/format";

const LOGO_FILE = "lr-market-logo.svg" satisfies keyof typeof BRAND_LOGO_FILES;

/**
 * The brand's logo for search engines, a path of this site: the logo is
 * code, not data (`docs/brand/brand.md`).
 */
export const STORE_LOGO_PATH = `/brand/${LOGO_FILE}`;

/** A crumb on the way to a page: its name and its absolute URL. */
export interface Crumb {
  name: string;
  url: string;
}

/**
 * The store's exchange policy as schema.org's `MerchantReturnPolicy`
 * (FER-103), saying only what the exchanges page says: in Uruguay, a
 * window of `EXCHANGE_WINDOW_DAYS` days, the article brought back to the
 * stall at no cost, and exchanged for another article or for a voucher to
 * use in the store. `link` is the exchanges page, in the language of the
 * page that states it. The property names are Google's merchant listing
 * ones (`applicableCountry`, `returnPolicyCategory`, `merchantReturnDays`,
 * `returnMethod`, `returnFees`, `refundType`, `merchantReturnLink`).
 */
export function merchantReturnPolicy(link: string) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: POLICY_COUNTRY,
    merchantReturnDays: EXCHANGE_WINDOW_DAYS,
    merchantReturnLink: link,
    refundType: [
      "https://schema.org/ExchangeRefund",
      "https://schema.org/StoreCreditRefund",
    ],
    returnFees: "https://schema.org/FreeReturn",
    returnMethod: "https://schema.org/ReturnInStore",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  };
}

/**
 * The store as schema.org knows a seller: its name, home and profiles.
 * Given its number (the contact page, FER-080), also how to reach it: a
 * `ContactPoint` with the number in international format, which the store
 * answers on WhatsApp. Given its exchanges page (the home, FER-103), also
 * its exchange policy, the one every article's offer states.
 */
export function storeOrganization(store: {
  instagramUrl: string | null;
  logoUrl: string | null;
  name: string;
  /** The exchanges page's absolute address, in the page's language. */
  returnPolicyUrl?: string;
  tiktokUrl: string | null;
  url: string;
  whatsappNumber?: string | null;
}) {
  const sameAs = [store.instagramUrl, store.tiktokUrl].filter(
    (link) => link !== null
  );

  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: store.name,
    url: store.url,
    ...(store.logoUrl ? { logo: store.logoUrl } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(store.whatsappNumber
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            telephone: store.whatsappNumber,
          },
        }
      : {}),
    ...(store.returnPolicyUrl
      ? { hasMerchantReturnPolicy: merchantReturnPolicy(store.returnPolicyUrl) }
      : {}),
  };
}

/**
 * The site as schema.org knows it (FER-022): the name search engines show
 * for it, its home and the language of this page.
 */
export function webSite(site: { locale: string; name: string; url: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: site.name,
    url: site.url,
    inLanguage: site.locale,
  };
}

/**
 * A list of articles a page shows as one block (FER-022: a row of the
 * home), named as on the page, its items in their order there.
 */
export function itemList(list: { items: Crumb[]; name: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: list.name,
    numberOfItems: list.items.length,
    itemListElement: list.items.map((item, index) => ({
      "@type": "ListItem",
      name: item.name,
      position: index + 1,
      url: item.url,
    })),
  };
}

/** The trail from the store's home to the page, in order. */
export function breadcrumbList(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      item: crumb.url,
      name: crumb.name,
      position: index + 1,
    })),
  };
}

/**
 * A catalog page as a schema.org `CollectionPage` (FER-043): its name, its
 * description and address, the trail to it, and the articles it shows first
 * as an `ItemList`, in their order on the page. A page that has them says
 * too which images show it and which site it is part of (FER-099: a
 * promotion's page, its cover or its articles' photos, and the store's
 * site).
 */
export function collectionPage(page: {
  breadcrumb: Crumb[];
  description: string;
  /** Absolute addresses of the images that show the page. */
  images?: string[];
  /** The site the page is part of: the store's, at its home. */
  isPartOf?: Crumb;
  items: Crumb[];
  locale: string;
  name: string;
  url: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: page.name,
    description: page.description,
    url: page.url,
    inLanguage: page.locale,
    ...(page.images && page.images.length > 0 ? { image: page.images } : {}),
    ...(page.isPartOf
      ? {
          isPartOf: {
            "@type": "WebSite",
            name: page.isPartOf.name,
            url: page.isPartOf.url,
          },
        }
      : {}),
    breadcrumb: breadcrumbList(page.breadcrumb),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: page.items.length,
      itemListElement: page.items.map((item, index) => ({
        "@type": "ListItem",
        name: item.name,
        position: index + 1,
        url: item.url,
      })),
    },
  };
}

/**
 * An article as a schema.org `Product` with its `Offer` (FER-024): only
 * what the page shows, its price in major units with two decimals, as
 * schema.org expects, and whether it can be bought now. Its offer states
 * what the policy pages say (FER-103), and nothing they do not: the
 * exchange policy, on every article; and the delivery at no cost within
 * Montevideo, only on an article whose price alone reaches the amount the
 * store delivers free from (`deliversFree`). Under it the cost depends on
 * the area and is agreed over WhatsApp, so no rate is stated. No delivery
 * time either: the store agrees the day with each shopper. And never a
 * review or a rating: the store has none.
 */
export function productWithOffer(article: {
  category: string | null;
  currency: Currency;
  description: string;
  images: string[];
  isAvailable: boolean;
  name: string;
  priceAmount: number;
  /** The exchanges page's absolute address, in the page's language. */
  returnPolicyUrl: string;
  sku: string;
  storeName: string;
  url: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: article.name,
    sku: article.sku,
    url: article.url,
    brand: { "@type": "Brand", name: article.storeName },
    ...(article.description ? { description: article.description } : {}),
    ...(article.images.length > 0 ? { image: article.images } : {}),
    ...(article.category ? { category: article.category } : {}),
    offers: {
      "@type": "Offer",
      availability: article.isAvailable
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      price: (article.priceAmount / 100).toFixed(2),
      priceCurrency: article.currency,
      seller: { "@type": "Organization", name: article.storeName },
      url: article.url,
      hasMerchantReturnPolicy: merchantReturnPolicy(article.returnPolicyUrl),
      ...(deliversFree({
        amount: article.priceAmount,
        currency: article.currency,
      })
        ? {
            shippingDetails: {
              "@type": "OfferShippingDetails",
              shippingDestination: {
                "@type": "DefinedRegion",
                addressCountry: POLICY_COUNTRY,
                addressRegion: DELIVERY_REGION,
              },
              shippingRate: {
                "@type": "MonetaryAmount",
                currency: FREE_DELIVERY_CURRENCY,
                value: 0,
              },
            },
          }
        : {}),
    },
  };
}
