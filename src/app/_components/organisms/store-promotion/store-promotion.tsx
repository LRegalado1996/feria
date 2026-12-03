import { Gift } from "lucide-react";

import {
  StoreArticleCard,
  type StoreArticleCardPromotion,
} from "@/app/_components/molecules/store-article-card";
import { StoreCatalogCover } from "@/app/_components/molecules/store-catalog-cover";
import type { Dictionary } from "@/content";
import type { CatalogCover } from "@/lib/catalog/cover";
import { articlePath } from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { localizePath } from "@/lib/i18n/paths";
import { bundleLabel } from "@/lib/promotion/labels";
import { markProps } from "@/lib/promotion/mark-color";
import { cn } from "@/lib/utils";
import type { Currency } from "@/lib/utils/format";

/** One of the promotion's articles, as the catalog's cards show them. */
export interface StorePromotionArticle {
  cover: { alt: string; url: string } | null;
  currencyCode: Currency;
  id: number;
  isAvailable: boolean;
  lang: Locale;
  priceAmount: number;
  /**
   * The running promotion it is marked with (FER-092): this one, or another
   * that leaves it cheaper.
   */
  promotion: StoreArticleCardPromotion | null;
  slug: string;
  title: string;
}

export interface StorePromotionProps {
  className?: string;
  /** The storefront's words, from `getDictionary` on the server. */
  copy: Dictionary["storefront"];
  locale: Locale;
  promotion: {
    articles: readonly StorePromotionArticle[];
    bundlePriceAmount: number;
    bundleQuantity: number;
    cover: CatalogCover | null;
    currencyCode: Currency;
    /** Its lead, in the language it has: the page's, else the other. */
    description: { lang: Locale; text: string } | null;
    /** The language its own texts are in: Spanish when it has none here. */
    lang: Locale;
    /** Its mark's fill and words' colors, which its rule here takes too. */
    markColor: string;
    markTextColor: string;
    name: string;
    /** Its terms, in the language they have: the page's, else the other. */
    terms: { lang: Locale; text: string } | null;
  };
}

const HEADING_CLASS =
  "font-display store-display-page leading-display font-extrabold wrap-anywhere uppercase";
const SECTION_HEADING_CLASS =
  "font-display store-display-section leading-display font-extrabold uppercase";

/**
 * The terms as their paragraphs: one per blank line, lines kept. Each
 * carries a key of its own, its words and which time they come, since the
 * admin writes the terms freely and may repeat a paragraph.
 */
function paragraphsOf(terms: string): { key: string; text: string }[] {
  const times = new Map<string, number>();

  return terms
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
    .map((text) => {
      const time = (times.get(text) ?? 0) + 1;
      times.set(text, time);

      return { key: `${String(time)}:${text}`, text };
    });
}

/**
 * A promotion's page (FER-093): its cover with its name over it (or the
 * name alone without one), its rule as the store says it ("3 x $ 600") in
 * the accent, its lead, every article of it that is on sale as the
 * catalog's cards, and its terms ("bases y condiciones"), one paragraph
 * per blank line. Its own texts carry the language they are in, each its
 * own: on the English page, terms written only in Spanish show in Spanish,
 * marked so. Rendered
 * on the server: a crawler that runs no script reads all of it.
 */
function StorePromotion({
  className,
  copy,
  locale,
  promotion,
}: StorePromotionProps) {
  const labels = copy.promotion;
  const cardLabels = { card: copy.articleCard, price: copy.price };
  const heading = (
    <h1
      className={HEADING_CLASS}
      data-testid="store-promotion-name"
      lang={promotion.lang}
    >
      {promotion.name}
    </h1>
  );
  const paragraphs = promotion.terms ? paragraphsOf(promotion.terms.text) : [];

  return (
    <div
      className={cn("flex flex-col text-store-foreground", className)}
      data-slot="store-promotion"
      data-testid="store-promotion"
    >
      {promotion.cover ? (
        <StoreCatalogCover cover={promotion.cover}>{heading}</StoreCatalogCover>
      ) : null}
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 md:px-12 md:py-12">
        <div className="flex flex-col gap-4">
          {promotion.cover ? null : heading}
          <p
            // In the promotion's colors, as its mark on the articles below.
            className="flex w-fit items-center gap-2 rounded-full bg-[var(--store-mark,var(--store-accent))] px-4 py-2 text-base font-semibold text-[var(--store-mark-ink,var(--store-foreground))]"
            data-testid="store-promotion-rule"
            {...markProps(promotion)}
          >
            <Gift aria-hidden="true" className="size-5 shrink-0" />
            {bundleLabel(promotion, {
              currency: promotion.currencyCode,
              locale,
              template: copy.cart.promotions.rule,
            })}
          </p>
          {promotion.description ? (
            <p
              className="max-w-3xl text-lg"
              data-testid="store-promotion-description"
              lang={promotion.description.lang}
            >
              {promotion.description.text}
            </p>
          ) : null}
        </div>
        <section
          aria-labelledby="store-promotion-articles"
          className="flex flex-col gap-5"
        >
          <h2 className={SECTION_HEADING_CLASS} id="store-promotion-articles">
            {labels.articles}
          </h2>
          {promotion.articles.length === 0 ? (
            <p data-testid="store-promotion-empty">{labels.empty}</p>
          ) : (
            <ul
              // As the catalog's grid: one a row on a phone, two from `sm`,
              // four from `lg`.
              className="grid grid-cols-1 gap-x-2.5 gap-y-8 sm:grid-cols-2 sm:gap-y-6 md:gap-x-3.5 md:gap-y-9 lg:grid-cols-4"
              data-testid="store-promotion-grid"
            >
              {promotion.articles.map((article, index) => (
                <li className="min-w-0" key={article.id}>
                  <StoreArticleCard
                    amount={article.priceAmount}
                    currency={article.currencyCode}
                    headingLevel="h3"
                    href={localizePath(articlePath(article.slug), locale)}
                    image={
                      article.cover
                        ? { alt: article.cover.alt, src: article.cover.url }
                        : null
                    }
                    isFirst={index === 0}
                    labels={cardLabels}
                    locale={locale}
                    name={article.title}
                    nameLang={article.lang}
                    promotion={article.promotion}
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                    unavailable={!article.isAvailable}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
        {paragraphs.length > 0 ? (
          <section
            aria-labelledby="store-promotion-terms"
            className="flex max-w-3xl flex-col gap-4 border-t border-store-line pt-8"
            data-testid="store-promotion-terms"
          >
            <h2 className={SECTION_HEADING_CLASS} id="store-promotion-terms">
              {labels.terms}
            </h2>
            {paragraphs.map((paragraph) => (
              <p
                className="whitespace-pre-line"
                key={paragraph.key}
                lang={promotion.terms?.lang}
              >
                {paragraph.text}
              </p>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}

export { StorePromotion };
