import { Gift, MessageCircle } from "lucide-react";
import Link from "next/link";

import { StoreButton } from "@/app/_components/atoms/store-button";
import { StoreArticleBand } from "@/app/_components/molecules/store-article-band";
import {
  STORE_CARD_SIZES,
  StoreArticleCard,
  type StoreArticleCardPromotion,
} from "@/app/_components/molecules/store-article-card";
import { StoreArticleMain } from "@/app/_components/molecules/store-article-main";
import { StoreArticlePurchase } from "@/app/_components/molecules/store-article-purchase";
import type { StoreGalleryImage } from "@/app/_components/molecules/store-gallery";
import { StoreRelatedRow } from "@/app/_components/molecules/store-related-row";
import { StoreShareButton } from "@/app/_components/molecules/store-share-button";
import type { Dictionary } from "@/content";
import {
  ALL_ARTICLES_PATH,
  articlePath,
  POLICY_PATHS,
  promotionPath,
} from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { localizePath } from "@/lib/i18n/paths";
import { EXCHANGE_WINDOW_DAYS } from "@/lib/policy/policy";
import { bundleLabel } from "@/lib/promotion/labels";
import { markProps } from "@/lib/promotion/mark-color";
import type { Currency } from "@/lib/utils/format";

/** An article as its page shows it. */
export interface StoreArticleData {
  /** Its category, under its group when it has one (FER-043). */
  category: {
    group: { name: string; path: string } | null;
    name: string;
    path: string;
    slug: string;
  } | null;
  currencyCode: Currency;
  description: string;
  id: number;
  images: StoreGalleryImage[];
  isAvailable: boolean;
  /** The language its texts are in (Spanish when it has no English). */
  lang: string;
  priceAmount: number;
  /**
   * The running promotion it is in (FER-092): its rule under the price,
   * leading to its page.
   */
  promotion: (StoreArticleCardPromotion & { slug: string }) | null;
  slug: string;
  title: string;
}

/** An article beside it, as a card shows it. */
export interface StoreRelatedArticle {
  cover: { alt: string; url: string } | null;
  currencyCode: Currency;
  id: number;
  isAvailable: boolean;
  lang: string;
  priceAmount: number;
  /** The running promotion it is in, marked on its photo (FER-092). */
  promotion: StoreArticleCardPromotion | null;
  slug: string;
  title: string;
}

export interface StoreArticleProps {
  article: StoreArticleData;
  copy: Dictionary["storefront"];
  locale: Locale;
  /**
   * What "También te puede gustar" picks from: the article's category, and
   * the rest of the store when the category is small (FER-039).
   */
  related: {
    others: readonly StoreRelatedArticle[];
    same: readonly StoreRelatedArticle[];
  };
  /** The article's whole address in the page's language, to share. */
  shareUrl: string;
  /** The store's chat with the article pre-written, when it has WhatsApp. */
  whatsappHref: string | null;
}

// A quiet way to a policy page, beside "Compartir" on the photos (FER-103):
// small plain words, muted, on the page's white so they read over any
// photo, with no border of their own, so the round controls beside them
// stay the louder ones. As tall as those circles, and a thumb's 44 px
// target through a box of its own, as theirs.
const POLICY_LINK_CLASS =
  "relative inline-flex h-9 items-center rounded-full bg-store-background px-3 text-xs whitespace-nowrap text-store-muted underline-offset-4 before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:text-store-foreground hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-store-foreground";

/**
 * An article's page (FER-024, FER-039). On a computer its name, price,
 * description, quantity and "Agregar al carrito" sit in a column on the
 * left while its photos scroll sideways on the right; on a phone the photos
 * come first; "Compartir" (FER-019) is a small circle on the photos, beside
 * the magnifier, and beside it, quietly, the way to the shipping and the
 * exchanges pages (FER-103: Lucas wanted them there, not by the buy
 * action, and never louder than it). Under the price, the running promotion it is in, as the
 * accent pill "3 x $ 600 · Ver la promo" that leads to its page (FER-092).
 * Then a question by WhatsApp, a festive moss band, and the articles beside
 * it in a row. All of it is in the server's HTML, so a search engine or an
 * assistant reads it without running the script.
 */
function StoreArticle({
  article,
  copy,
  locale,
  related,
  shareUrl,
  whatsappHref,
}: StoreArticleProps) {
  const catalog = localizePath(ALL_ARTICLES_PATH, locale);
  const inCategory = article.category
    ? localizePath(article.category.path, locale)
    : null;
  const labels = { card: copy.articleCard, price: copy.price };
  const relatedCard = (item: StoreRelatedArticle) => ({
    content: (
      <StoreArticleCard
        amount={item.priceAmount}
        currency={item.currencyCode}
        headingLevel="h3"
        href={localizePath(articlePath(item.slug), locale)}
        image={item.cover ? { alt: item.cover.alt, src: item.cover.url } : null}
        labels={labels}
        locale={locale}
        name={item.title}
        nameLang={item.lang}
        // The browser may swap the cards once it draws its own pick: two
        // lines each keep the row's height.
        nameLines="two"
        promotion={item.promotion}
        sizes={STORE_CARD_SIZES.row}
        unavailable={!item.isAvailable}
      />
    ),
    id: String(item.id),
  });

  return (
    <div
      className="flex flex-col text-store-foreground"
      data-slot="store-article"
      data-testid="store-article"
    >
      <StoreArticleMain
        article={article}
        copy={copy}
        galleryActions={
          <>
            <StoreShareButton
              // Its note ("Enlace copiado") opens under it, where the
              // second link sits once they wrap: the note goes over it.
              className="z-10"
              title={article.title}
              url={shareUrl}
            />
            {/* Clear of the photos' right edge when they wrap on a phone. */}
            <ul
              className="mr-2.5 flex min-w-0 flex-wrap gap-2 md:mr-4.5"
              data-slot="store-article-policies"
              data-testid="store-article-policies"
            >
              <li>
                <Link
                  className={POLICY_LINK_CLASS}
                  href={localizePath(POLICY_PATHS.shipping, locale)}
                >
                  {copy.shell.policies.shipping}
                </Link>
              </li>
              <li>
                <Link
                  className={POLICY_LINK_CLASS}
                  href={localizePath(POLICY_PATHS.exchanges, locale)}
                >
                  {interpolate(copy.article.exchanges, {
                    days: EXCHANGE_WINDOW_DAYS,
                  })}
                </Link>
              </li>
            </ul>
          </>
        }
        locale={locale}
        priceNote={
          article.promotion ? (
            <Link
              // In its promotion's colors, as its mark on the photos.
              className="mt-3 inline-flex w-fit items-center gap-2 rounded-full bg-[var(--store-mark,var(--store-accent))] px-4 py-2 text-sm font-semibold text-[var(--store-mark-ink,var(--store-foreground))] hover:brightness-95 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-store-foreground"
              data-testid="store-article-promotion"
              href={localizePath(promotionPath(article.promotion.slug), locale)}
              {...markProps(article.promotion)}
            >
              <Gift aria-hidden="true" className="size-4 shrink-0" />
              <span>
                <span className="font-display font-extrabold uppercase">
                  {bundleLabel(article.promotion, {
                    currency: article.currencyCode,
                    locale,
                    template: copy.articleCard.promotionRule,
                  })}
                </span>
                {" · "}
                <span className="underline underline-offset-2">
                  {copy.article.promotion}
                </span>
              </span>
            </Link>
          ) : null
        }
      >
        {article.isAvailable ? (
          <StoreArticlePurchase
            className="mt-6"
            priceAmount={article.priceAmount}
            productId={article.id}
            title={article.title}
          />
        ) : (
          <p className="mt-6.5 text-base">{copy.article.unavailableBody}</p>
        )}
        {whatsappHref ? (
          <StoreButton asChild className="mt-5 self-start" variant="outline">
            <a
              data-testid="store-article-whatsapp"
              href={whatsappHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              <MessageCircle aria-hidden="true" />
              {copy.article.askWhatsapp}
              <span className="sr-only"> {copy.shell.newTab}</span>
            </a>
          </StoreButton>
        ) : null}
      </StoreArticleMain>
      <StoreArticleBand
        greeting={copy.article.bandGreeting}
        pauseLabel={copy.article.bandPause}
      />
      <StoreRelatedRow
        others={related.others.map(relatedCard)}
        same={related.same.map(relatedCard)}
        title={copy.article.related}
        viewAllHref={inCategory ?? catalog}
      />
    </div>
  );
}

export { StoreArticle };
