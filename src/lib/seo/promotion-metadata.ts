import type { Dictionary } from "@/content/es";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel } from "@/lib/promotion/labels";
import { excerpt } from "@/lib/seo/article-metadata";
import { storeTitle } from "@/lib/seo/store-metadata";
import { type Currency, formatPrice } from "@/lib/utils/format";

/** What a running promotion is told with: its rule, its lead, its name. */
export interface PromotionWords {
  bundlePriceAmount: number;
  bundleQuantity: number;
  /** Its lead, in the language it has (the page's, else the other). */
  description: { lang: Locale; text: string } | null;
  name: string;
}

/**
 * A running promotion's words for search engines, chat previews and AI
 * assistants in `locale` (FER-093, FER-099), the same wherever they are
 * read: the page's metadata and structured data, its share card and
 * `llms.txt`.
 *
 * - `rule`: its rule as the language says it, "3 x $ 600".
 * - `description`: its own lead in `locale`, on one line and cut at a word
 *   to a search result's length (`excerpt`); else words made from its rule
 *   in `locale`. A lead only in the other language shows on the page, but
 *   search engines are told the rule in theirs.
 * - `pageTitle`: its name, then the store's.
 * - `cardAlt`: what its own share card shows, its name and its rule at the
 *   store, so a chat's preview is described by the promotion, never by the
 *   store's name alone.
 */
export function promotionSearchTexts(
  promotion: PromotionWords,
  store: { currencyCode: Currency; name: string },
  { copy, locale }: { copy: Dictionary["storefront"]; locale: Locale }
): { cardAlt: string; description: string; pageTitle: string; rule: string } {
  const rule = bundleLabel(promotion, {
    currency: store.currencyCode,
    locale,
    template: copy.cart.promotions.rule,
  });
  const lead =
    promotion.description?.lang === locale
      ? excerpt(promotion.description.text)
      : "";
  const name = promotion.name.trim();

  return {
    cardAlt: interpolate(
      name === "" ? copy.promotion.cardAltUnnamed : copy.promotion.cardAlt,
      { name, rule, store: store.name }
    ),
    description:
      lead ||
      interpolate(copy.promotion.description, {
        price: formatPrice(
          promotion.bundlePriceAmount,
          store.currencyCode,
          locale
        ),
        quantity: String(promotion.bundleQuantity),
        rule,
        store: store.name,
      }),
    pageTitle: storeTitle(promotion.name, store.name),
    rule,
  };
}

/** At most this many photos show a promotion without a cover: four. */
export const PROMOTION_SHARE_PHOTOS = 4;

/**
 * The photos that show a promotion without a cover of its own (FER-099),
 * on its share card and in its page's structured data: the first photo of
 * each of its articles that can be bought, in the page's order, at most
 * four. A sold-out article is on the page, but never on the card.
 */
export function promotionSharePhotos(
  articles: readonly {
    cover: { url: string } | null;
    isAvailable: boolean;
  }[]
): string[] {
  return articles
    .flatMap((article) =>
      article.isAvailable && article.cover ? [article.cover.url] : []
    )
    .slice(0, PROMOTION_SHARE_PHOTOS);
}
