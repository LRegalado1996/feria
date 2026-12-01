import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { getDictionary } from "@/content";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { readLocale } from "@/lib/i18n/read-locale";
import { siteOrigin } from "@/lib/seo/origin";
import {
  type PromotionCardWords,
  promotionCardElement,
} from "@/lib/seo/promotion-card";
import { promotionSearchTexts } from "@/lib/seo/promotion-metadata";
import { SHARE_CARD_SIZE } from "@/lib/seo/share-card";
import {
  encodeShareCard,
  shareCardResponse,
} from "@/lib/seo/share-card-response";
import { couldBePromotion, readPromotionCard } from "@/server/cache/promotion";
import { readCardPhoto } from "@/server/cache/share-photo";
import { readStore } from "@/server/cache/store";
import { STORE_THEME } from "@/styles/theme";

// A JPEG: the renderer's PNG is too heavy for WhatsApp (`encodeShareCard`).
const contentType = "image/jpeg";

interface PromotionImageProps {
  params: Promise<{ locale: string; slug: string }>;
}

/**
 * The store and the running promotion at `slug` as its card draws it, with
 * its words in `locale` (`promotionSearchTexts`), or `null`. An address
 * that can never be a promotion's stops before the store is read: a
 * made-up address costs no read, and a build, which has no database,
 * reads none.
 */
async function load(locale: Locale, slug: string) {
  if (!couldBePromotion(slug)) {
    return null;
  }

  const store = await readStore();
  const promotion = store ? await readPromotionCard(store, slug, locale) : null;

  return store && promotion
    ? {
        promotion,
        texts: promotionSearchTexts(promotion, store, {
          copy: getDictionary(locale).storefront,
          locale,
        }),
      }
    : null;
}

/**
 * The card's alternative text: the promotion's name and rule at the store,
 * what its page's `og:image:alt` and `twitter:image:alt` say. Empty for an
 * address with no card, which answers 404.
 */
export async function generateImageMetadata({
  params,
}: {
  params: { locale: string; slug: string };
}) {
  const found = isLocale(params.locale)
    ? await load(params.locale, params.slug)
    : null;

  return [
    {
      alt: found?.texts.cardAlt ?? "",
      contentType,
      id: "card",
      size: SHARE_CARD_SIZE,
    },
  ];
}

/** What a card shows, as plain words and addresses: the cached drawing's key. */
type CardWords = Omit<PromotionCardWords, "photos"> & {
  /** This site's origin, for a photo stored on it (the seed's). */
  origin: string;
  /** The photos' addresses, fetched by the drawing. */
  photos: readonly string[];
};

/**
 * The card's bytes, cached by what it shows, as an article's card is
 * (FER-049): drawing it, fetching its photos and encoding it are work no
 * request should wait for twice, and work a static route may only do
 * inside a cached function. Its photos come through their own cached read,
 * already small (`readCardPhoto`), and one that cannot be had is left out:
 * the card is kept an hour whole, a minute without one of its photos, so a
 * slow fetch costs one card a minute, not an hour of chats.
 */
async function drawCard({ origin, photos, ...card }: CardWords) {
  "use cache";
  const drawable = (
    await Promise.all(
      photos.map(
        async (url) => await readCardPhoto(url, origin, STORE_THEME.surface)
      )
    )
  ).filter((photo) => photo !== null);

  if (drawable.length < photos.length) {
    cacheLife("minutes");
  } else {
    cacheLife("hours");
  }

  const drawn = new ImageResponse(
    promotionCardElement({ ...card, photos: drawable }),
    SHARE_CARD_SIZE
  );

  return await encodeShareCard(drawn, STORE_THEME.contrast);
}

/**
 * A running promotion's share card (FER-099), 1200 × 630: its rule in its
 * own colors, its name, the photos of its first articles and the brand's
 * logo, so a link to its page pasted into WhatsApp or found on a network
 * says what the deal is. Its page names it only while the promotion has no
 * cover: a cover is the card then. A promotion that does not run, or an
 * address that is none, has no card: a 404.
 */
export default async function PromotionOpenGraphImage({
  params,
}: PromotionImageProps) {
  const locale = await readLocale(params);
  const { slug } = await params;
  const found = await load(locale, slug);

  if (!found) {
    notFound();
  }

  const card = await drawCard({
    markColor: found.promotion.markColor,
    markTextColor: found.promotion.markTextColor,
    name: found.promotion.name.toLocaleUpperCase(locale),
    origin: siteOrigin(),
    photos: found.promotion.photos,
    rule: found.texts.rule,
  });

  return shareCardResponse(card);
}
