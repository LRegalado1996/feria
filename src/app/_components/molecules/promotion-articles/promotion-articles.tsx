"use client";

import { ImageOff, Plus, X } from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";

import { Button } from "@/app/_components/atoms/button";
import { Input } from "@/app/_components/atoms/input";
import { reportError } from "@/lib/errors/client";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { cn } from "@/lib/utils";
import { type Currency, formatPrice } from "@/lib/utils/format";

/** One of the store's articles, as the promotion's editor offers it. */
export interface PromotionArticlesCandidate {
  productId: number;
  status: "draft" | "published";
  titleEn: string | null;
  titleEs: string;
}

/** One article of the promotion, as its editor lists it. */
export interface PromotionArticlesItem extends PromotionArticlesCandidate {
  image: { height: number; url: string; width: number } | null;
  isAvailable: boolean;
  priceAmount: number | null;
}

/** A category the shortcut offers: a group is named as one. */
export interface PromotionArticlesCategory {
  id: number;
  isGroup: boolean;
  name: string;
}

export interface PromotionArticlesProps {
  articles: readonly PromotionArticlesItem[];
  candidates: readonly PromotionArticlesCandidate[];
  categories: readonly PromotionArticlesCategory[];
  className?: string;
  currency: Currency;
  /** Adds one article; resolves once the screen said how it ended. */
  onAdd: (article: PromotionArticlesCandidate) => Promise<unknown>;
  /**
   * Adds a category's articles; resolves once the screen said how it
   * ended: `true` when they were added.
   */
  onAddCategory: (categoryId: number) => Promise<boolean>;
  /** Takes an article out; resolves once the screen said how it ended. */
  onRemove: (article: PromotionArticlesItem) => Promise<unknown>;
}

/** How many matches the search shows at once. */
const SEARCH_SHOWN = 8;

const SELECT_CLASS =
  "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base disabled:opacity-50 md:h-9 md:text-sm";

/** An article's title in `locale`, else its Spanish one. */
function titleOf(article: PromotionArticlesCandidate, locale: Locale): string {
  return locale === "en" && article.titleEn !== null
    ? article.titleEn
    : article.titleEs;
}

/** Folded for a search: lowercase, without accents. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * The price most of the promotion's articles have, the one the combo was
 * set for: an article at another price is pointed out. `null` while no
 * price repeats more than another (one article, or all different).
 */
function usualPrice(articles: readonly PromotionArticlesItem[]): number | null {
  const counts = new Map<number, number>();

  for (const { priceAmount } of articles) {
    if (priceAmount !== null) {
      counts.set(priceAmount, (counts.get(priceAmount) ?? 0) + 1);
    }
  }

  let usual: number | null = null;
  let most = 0;
  let tied = false;

  for (const [price, count] of counts) {
    if (count > most) {
      usual = price;
      most = count;
      tied = false;
    } else if (count === most) {
      tied = true;
    }
  }

  return tied ? null : usual;
}

/**
 * A promotion's articles in its editor (FER-090): the shortcut that adds
 * every article a category holds now (Lucas's, 2026-11-26), a search over
 * the store's other articles that adds one at a time, and the list, each
 * with its photo, price and what to know about it (a draft, sold out, a
 * price other than the rest), and a named button that takes it out. While
 * a request is on its way its control waits; how it ended is the screen's
 * to say.
 */
function PromotionArticles({
  articles,
  candidates,
  categories,
  className,
  currency,
  onAdd,
  onAddCategory,
  onRemove,
}: PromotionArticlesProps) {
  const { promotions } = useDictionary();
  const copy = promotions.articles;
  const locale = useLocale();
  const ids = useId();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const usual = usualPrice(articles);
  const folded = fold(query.trim());
  const matches =
    folded === ""
      ? []
      : candidates.filter((candidate) =>
          [candidate.titleEs, candidate.titleEn ?? ""].some((title) =>
            fold(title).includes(folded)
          )
        );

  const run = async (key: string, work: () => Promise<unknown>) => {
    setBusy((was) => new Set(was).add(key));

    try {
      await work();
    } catch (error) {
      // The screen says its own failures; one that slips through is still
      // reported, and its control comes back.
      reportError(error, { action: "Promotions.change_articles" });
    }

    setBusy((was) => {
      const next = new Set(was);
      next.delete(key);

      return next;
    });
  };

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className={cn("flex min-w-0 flex-col gap-5", className)}
      data-slot="promotion-articles"
      data-testid="promotion-articles"
    >
      <div className="space-y-1">
        <h2
          className="flex flex-wrap items-baseline gap-2 text-base font-semibold"
          id={`${ids}-heading`}
        >
          {copy.heading}
          <span
            className="text-sm font-normal text-muted-foreground tabular-nums"
            data-testid="promotion-articles-count"
          >
            {articles.length}
          </span>
        </h2>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </div>
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor={`${ids}-category`}>
          {copy.category}
        </label>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <select
            className={SELECT_CLASS}
            // Shut while its add travels: a choice made meanwhile would be
            // cleared with it, unsent.
            disabled={busy.has("category")}
            id={`${ids}-category`}
            onChange={(event) => {
              setCategoryId(event.currentTarget.value);
            }}
            value={categoryId}
          >
            <option value="">{copy.categoryPlaceholder}</option>
            {categories.map((category) => (
              <option key={category.id} value={String(category.id)}>
                {category.isGroup
                  ? interpolate(copy.categoryGroup, { name: category.name })
                  : category.name}
              </option>
            ))}
          </select>
          <Button
            className="shrink-0"
            data-testid="promotion-add-category"
            disabled={categoryId === "" || busy.has("category")}
            onClick={() => {
              void run("category", async () => {
                // A failed add keeps the choice, to send again as it is.
                if (await onAddCategory(Number(categoryId))) {
                  setCategoryId("");
                }
              });
            }}
            type="button"
            variant="outline"
          >
            {busy.has("category") ? copy.categoryPending : copy.categorySubmit}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{copy.categoryHint}</p>
      </div>
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor={`${ids}-search`}>
          {copy.search}
        </label>
        <Input
          autoComplete="off"
          id={`${ids}-search`}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
          }}
          type="search"
          value={query}
        />
        {folded === "" ? null : (
          <div data-testid="promotion-search-results">
            {matches.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {copy.searchEmpty}
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {matches.slice(0, SEARCH_SHOWN).map((candidate) => {
                  const title = titleOf(candidate, locale);
                  const key = `add:${String(candidate.productId)}`;

                  return (
                    <li
                      className="flex min-w-0 items-center gap-2 py-1 pr-1 pl-3"
                      key={candidate.productId}
                    >
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {title}
                      </span>
                      {candidate.status === "draft" ? (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {copy.draft}
                        </span>
                      ) : null}
                      <Button
                        aria-label={interpolate(copy.addOne, { title })}
                        disabled={busy.has(key)}
                        onClick={() => {
                          void run(key, async () => {
                            await onAdd(candidate);
                          });
                        }}
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {matches.length > SEARCH_SHOWN ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {copy.searchMore}
              </p>
            ) : null}
          </div>
        )}
      </div>
      {articles.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
      ) : (
        <ul className="divide-y" data-testid="promotion-article-list">
          {articles.map((article) => {
            const title = titleOf(article, locale);
            const key = `remove:${String(article.productId)}`;
            const otherPrice =
              usual !== null &&
              article.priceAmount !== null &&
              article.priceAmount !== usual;

            return (
              <li
                className="flex min-w-0 items-center gap-3 py-2"
                data-testid="promotion-article"
                key={article.productId}
              >
                <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                  {article.image ? (
                    <Image
                      alt=""
                      className="object-contain"
                      fill
                      sizes="3rem"
                      src={article.image.url}
                    />
                  ) : (
                    <ImageOff
                      aria-hidden="true"
                      className="size-4 text-muted-foreground"
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-medium">{title}</p>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      {article.priceAmount === null
                        ? copy.noPrice
                        : formatPrice(article.priceAmount, currency, locale)}
                    </span>
                    {article.status === "draft" ? (
                      <span className="rounded-full bg-muted px-2 py-0.5">
                        {copy.draft}
                      </span>
                    ) : null}
                    {article.isAvailable ? null : (
                      <span className="rounded-full bg-muted px-2 py-0.5">
                        {copy.soldOut}
                      </span>
                    )}
                    {otherPrice ? (
                      <span
                        className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                        data-testid="promotion-article-other-price"
                      >
                        {copy.otherPrice}
                      </span>
                    ) : null}
                  </p>
                </div>
                <Button
                  aria-label={interpolate(copy.remove, { title })}
                  disabled={busy.has(key)}
                  onClick={() => {
                    void run(key, async () => {
                      await onRemove(article);
                    });
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {usual !== null &&
      articles.some(
        (article) =>
          article.priceAmount !== null && article.priceAmount !== usual
      ) ? (
        <p className="text-xs text-muted-foreground">{copy.otherPriceHint}</p>
      ) : null}
    </section>
  );
}

export { PromotionArticles };
