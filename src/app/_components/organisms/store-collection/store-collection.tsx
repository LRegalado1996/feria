import Link from "next/link";

import { StoreButton } from "@/app/_components/atoms/store-button";
import {
  StoreArticleCard,
  type StoreArticleCardPromotion,
} from "@/app/_components/molecules/store-article-card";
import { StoreArticleRow } from "@/app/_components/molecules/store-article-row";
import { StoreBreadcrumb } from "@/app/_components/molecules/store-breadcrumb";
import { StoreCatalogCover } from "@/app/_components/molecules/store-catalog-cover";
import { StoreCollectionCard } from "@/app/_components/molecules/store-collection-card";
import type { Dictionary } from "@/content";
import type { CatalogCover } from "@/lib/catalog/cover";
import { ALL_ARTICLES_PATH, articlePath } from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { localizePath } from "@/lib/i18n/paths";
import { cn } from "@/lib/utils";
import type { Currency } from "@/lib/utils/format";
import { paragraphsOf } from "@/lib/utils/paragraphs";

/** One of the list's articles, as the catalog's cards show them. */
export interface StoreCollectionArticle {
  cover: { alt: string; url: string } | null;
  currencyCode: Currency;
  id: number;
  isAvailable: boolean;
  lang: Locale;
  priceAmount: number;
  /** The running promotion it is marked with (FER-092). */
  promotion: StoreArticleCardPromotion | null;
  slug: string;
  title: string;
}

/** Another list of the store's, suggested at the end of the page. */
export interface StoreCollectionSuggestion {
  id: number;
  /** Its picture: its cover, or one of its articles' photos. */
  image: { url: string } | null;
  /** The language its name is in: Spanish when it has none here. */
  lang: Locale;
  name: string;
  slug: string;
}

export interface StoreCollectionProps {
  className?: string;
  collection: {
    /** Its published articles, in its own order. */
    articles: readonly StoreCollectionArticle[];
    cover: CatalogCover | null;
    /** Its intro text, in the language it has: the page's, else the other. */
    description: { lang: Locale; text: string } | null;
    /** The language its name is in: Spanish when it has none here. */
    lang: Locale;
    name: string;
    /** The other lists to visit next, in the lists' order. */
    others: readonly StoreCollectionSuggestion[];
  };
  /** The storefront's words, from `getDictionary` on the server. */
  copy: Dictionary["storefront"];
  locale: Locale;
}

/** The page's side margins: the catalog's, 16 px on a phone, 28 from md. */
const GUTTER_CLASS = "px-4 md:px-7";

/**
 * A list's page (FER-096), built as a catalog page is (`organisms/
 * store-catalog`): its cover the width of the window with its name over it
 * (the name alone, centered, without one), the trail home under it, its
 * intro text, one paragraph per blank line, in the alignment of its name;
 * its published articles as the catalog's cards in its grid, in the list's
 * order, a sold-out one marked as the catalog marks it; then "Seguí
 * recorriendo", the other lists as a row of cards, each leading to its
 * page. Its own texts carry the language they are in. Rendered on the
 * server and behind no boundary: a crawler that runs no script reads all
 * of it.
 */
function StoreCollection({
  className,
  collection,
  copy,
  locale,
}: StoreCollectionProps) {
  const cardLabels = { card: copy.articleCard, price: copy.price };
  const { cover, description } = collection;
  const paragraphs = description ? paragraphsOf(description.text) : [];
  const intro =
    description && paragraphs.length > 0
      ? { lang: description.lang, paragraphs }
      : null;
  // Over the cover it keeps to a measure of its own letters, as a catalog
  // page's title, so a word breaks only when a line cannot hold it.
  const title = (overCover: boolean) => (
    <h1
      className={cn(
        "font-display store-display-page leading-display font-extrabold wrap-anywhere uppercase",
        overCover && "max-w-[18ch]"
      )}
      data-testid="store-collection-name"
      lang={collection.lang}
    >
      {collection.name}
    </h1>
  );

  return (
    <div
      className={cn(
        "flex w-full flex-col text-store-foreground",
        // The row of other lists ends the page with its own room; without
        // it, the grid keeps the catalog's.
        collection.others.length === 0 && "pb-12 md:pb-18",
        className
      )}
      data-cover={cover !== null}
      data-slot="store-collection"
      data-testid="store-collection"
    >
      <header className="flex flex-col">
        {cover ? (
          <StoreCatalogCover cover={cover}>{title(true)}</StoreCatalogCover>
        ) : null}
        <StoreBreadcrumb
          className={`${GUTTER_CLASS} py-1.5`}
          items={[
            {
              href: localizePath("/", locale),
              name: copy.catalog.home,
            },
            { lang: collection.lang, name: collection.name },
          ]}
          label={copy.catalog.breadcrumb}
        />
        {cover ? null : (
          <div
            className={`${GUTTER_CLASS} flex flex-col items-center pt-4 pb-6 text-center md:pt-6 md:pb-9`}
          >
            {title(false)}
          </div>
        )}
      </header>
      {intro ? (
        <div
          className={cn(
            GUTTER_CLASS,
            "flex flex-col gap-4 text-base md:text-lg",
            // Under a centered name it is centered too; under a cover, it
            // starts where the trail does.
            cover
              ? "max-w-3xl pt-3 pb-8 md:pt-4 md:pb-10"
              : "mx-auto max-w-2xl pb-8 text-center md:pb-10"
          )}
          data-testid="store-collection-intro"
          lang={intro.lang}
        >
          {intro.paragraphs.map((paragraph) => (
            <p className="whitespace-pre-line" key={paragraph.key}>
              {paragraph.text}
            </p>
          ))}
        </div>
      ) : null}
      <div
        className={cn(
          GUTTER_CLASS,
          // Right under the trail, it keeps the distance an intro would.
          cover && !intro && "pt-3 md:pt-4"
        )}
      >
        {collection.articles.length === 0 ? (
          <div
            className="flex flex-col items-center gap-5 bg-store-surface px-6 py-12 text-center"
            data-testid="store-collection-empty"
          >
            <p className="max-w-prose text-base">{copy.collection.empty}</p>
            <StoreButton asChild>
              <Link href={localizePath(ALL_ARTICLES_PATH, locale)}>
                {copy.collection.browse}
              </Link>
            </StoreButton>
          </div>
        ) : (
          <ul
            // The catalog's grid: one article a row on a phone, two from
            // `sm`, four from `lg`.
            className="grid grid-cols-1 gap-x-2.5 gap-y-8 sm:grid-cols-2 sm:gap-y-6 md:gap-x-3.5 md:gap-y-9 lg:grid-cols-4"
            data-testid="store-collection-grid"
          >
            {collection.articles.map((article) => (
              <li className="min-w-0" key={article.id}>
                <StoreArticleCard
                  amount={article.priceAmount}
                  currency={article.currencyCode}
                  headingLevel="h2"
                  href={localizePath(articlePath(article.slug), locale)}
                  image={
                    article.cover
                      ? { alt: article.cover.alt, src: article.cover.url }
                      : null
                  }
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
      </div>
      {collection.others.length > 0 ? (
        <StoreArticleRow
          className="mt-6 md:mt-8"
          headingLevel="h2"
          items={collection.others.map((other) => ({
            content: (
              <StoreCollectionCard
                href={localizePath(`/${other.slug}`, locale)}
                image={other.image}
                name={other.name}
                nameLang={other.lang}
                noImage={copy.articleCard.noImage}
              />
            ),
            id: String(other.id),
          }))}
          title={copy.collection.keepExploring}
        />
      ) : null}
    </div>
  );
}

export { StoreCollection };
