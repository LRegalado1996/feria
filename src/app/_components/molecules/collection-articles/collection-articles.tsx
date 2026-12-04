"use client";

import {
  ArrowDown,
  ArrowUp,
  ImageOff,
  Plus,
  TriangleAlert,
  X,
} from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";
import { type Control, useFieldArray, useFormState } from "react-hook-form";

import { Button } from "@/app/_components/atoms/button";
import { Input } from "@/app/_components/atoms/input";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { useFocusAfterChange } from "@/lib/hooks/ui/use-focus-after-change";
import { interpolate } from "@/lib/i18n/interpolate";
import {
  COLLECTION_PRODUCTS_MAX,
  type CollectionFormFields,
  type CollectionFormValues,
} from "@/lib/schemas/collection";
import { cn } from "@/lib/utils";
import { formatInteger } from "@/lib/utils/format";

/** One of the store's articles, as the list's editor shows and offers it. */
export interface CollectionArticlesArticle {
  image: { height: number; url: string; width: number } | null;
  isAvailable: boolean;
  productId: number;
  status: "draft" | "published";
  /** `null` when the article has no English title. */
  titleEn: string | null;
  titleEs: string;
}

export interface CollectionArticlesProps {
  /** Every article of the store: the ones the list holds, and can. */
  catalog: readonly CollectionArticlesArticle[];
  className?: string;
  /** The list's form, whose `products` this edits in place. */
  control: Control<CollectionFormFields, unknown, CollectionFormValues>;
}

/** How many matches the search shows at once. */
const SEARCH_SHOWN = 8;

const CHIP = "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground";

/** Folded for a search: lowercase, without accents. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * A list's articles in its editor (FER-095): a search over the store's
 * articles not in it yet that adds one at a time, and the list in its
 * order, each with its photo, its title, what to know about it (a draft,
 * sold out, deleted from the store since the screen was read) and buttons
 * named with it that move it up or down or take it out. The first can't
 * go up nor the last down: those are `aria-disabled` and ignore a press,
 * so the button that moved an article to an end keeps focus, which every
 * change puts back where the next press is (the moved article's button,
 * the next article's, or the search). Each change is said in a polite
 * region. It edits the form's `products`; the form saves them.
 */
function CollectionArticles({
  catalog,
  className,
  control,
}: CollectionArticlesProps) {
  const { lists } = useDictionary();
  const copy = lists.articles;
  const locale = useLocale();
  const ids = useId();
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const { append, fields, move, remove } = useFieldArray({
    control,
    name: "products",
  });
  const { errors } = useFormState({ control, name: "products" });
  // Where focus goes once a change is drawn: a move or a removal can take
  // the pressed button out of the page.
  const focus = useFocusAfterChange();
  const order = fields.map((field) => field.productId);
  const byId = new Map(catalog.map((article) => [article.productId, article]));
  const held = new Set(order);
  const full = fields.length >= COLLECTION_PRODUCTS_MAX;
  const folded = fold(query.trim());
  const matches =
    folded === ""
      ? []
      : catalog.filter(
          (article) =>
            !held.has(article.productId) &&
            [article.titleEs, article.titleEn ?? ""].some((title) =>
              fold(title).includes(folded)
            )
        );
  const productsError =
    errors.products?.message ?? errors.products?.root?.message;

  /**
   * What names an article: its title in the page's language, else its
   * Spanish one, else a stand-in in italics (one with no title yet, one
   * deleted from the store since the screen was read).
   */
  const nameOf = (productId: number): { stand: boolean; title: string } => {
    const article = byId.get(productId);

    if (!article) {
      return { stand: true, title: copy.goneTitle };
    }

    const title =
      locale === "en" && article.titleEn !== null
        ? article.titleEn
        : article.titleEs;

    return title === ""
      ? { stand: true, title: copy.untitled }
      : { stand: false, title };
  };
  const titleOf = (productId: number) => nameOf(productId).title;

  const say = (template: string, values: Record<string, string>) => {
    setAnnouncement(interpolate(template, values));
  };

  /** Moves the row at `index` one place; a press past either end does nothing. */
  const moveRow = (
    index: number,
    moved: { productId: number },
    offset: -1 | 1
  ) => {
    const to = index + offset;

    if (to < 0 || to >= fields.length) {
      return;
    }

    const next = [...order];
    next.splice(to, 0, ...next.splice(index, 1));
    focus.expect(
      `${offset < 0 ? "up" : "down"}:${String(moved.productId)}`,
      next
    );
    move(index, to);
    say(copy.moved, {
      position: formatInteger(to + 1, locale),
      title: titleOf(moved.productId),
      total: formatInteger(fields.length, locale),
    });
  };

  const removeRow = (index: number, removed: { productId: number }) => {
    const next = fields[index + 1] ?? fields[index - 1];
    focus.expect(
      next ? `remove:${String(next.productId)}` : "search",
      order.filter((_, at) => at !== index)
    );
    remove(index);
    say(copy.removed, { title: titleOf(removed.productId) });
  };

  // Offered only for an article the list does not hold, and shut while
  // the list is full.
  const add = (article: CollectionArticlesArticle) => {
    // Its button leaves the results: the search is where the next one is.
    focus.expect("search", [...order, article.productId]);
    append({ productId: article.productId }, { shouldFocus: false });
    say(copy.added, { title: titleOf(article.productId) });
  };

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className={cn("flex min-w-0 flex-col gap-5", className)}
      data-slot="collection-articles"
      data-testid="collection-articles"
    >
      <div className="space-y-1">
        <h2
          className="flex flex-wrap items-baseline gap-2 text-base font-semibold"
          id={`${ids}-heading`}
        >
          {copy.heading}
          <span
            className="text-sm font-normal text-muted-foreground tabular-nums"
            data-testid="collection-articles-count"
          >
            {interpolate(copy.count, {
              count: formatInteger(fields.length, locale),
              max: formatInteger(COLLECTION_PRODUCTS_MAX, locale),
            })}
          </span>
        </h2>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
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
          ref={focus.target("search", order)}
          type="search"
          value={query}
        />
        {full ? (
          <p className="text-xs text-muted-foreground">
            {interpolate(copy.full, {
              max: formatInteger(COLLECTION_PRODUCTS_MAX, locale),
            })}
          </p>
        ) : null}
        {folded === "" ? null : (
          <div data-testid="collection-search-results">
            {matches.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {copy.searchEmpty}
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {matches.slice(0, SEARCH_SHOWN).map((article) => {
                  const title = titleOf(article.productId);

                  return (
                    <li
                      className="flex min-w-0 items-center gap-2 py-1 pr-1 pl-3"
                      key={article.productId}
                    >
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {title}
                      </span>
                      {article.status === "draft" ? (
                        <span className={cn(CHIP, "shrink-0")}>
                          {copy.draft}
                        </span>
                      ) : null}
                      <Button
                        aria-label={interpolate(copy.addOne, { title })}
                        disabled={full}
                        onClick={() => {
                          add(article);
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
      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
      ) : (
        <ol className="divide-y" data-testid="collection-article-list">
          {fields.map((field, index) => {
            const article = byId.get(field.productId);
            const { stand, title } = nameOf(field.productId);
            const key = String(field.productId);
            const named = (template: string) =>
              interpolate(template, { title });

            return (
              <li
                className="flex min-w-0 items-center gap-2 py-2 first:pt-0 last:pb-0"
                data-testid="collection-article"
                key={field.id}
              >
                <span className="w-6 shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatInteger(index + 1, locale)}
                </span>
                <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                  {article?.image ? (
                    <Image
                      alt=""
                      className="object-contain"
                      fill
                      sizes="2.5rem"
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
                  <p
                    className={cn(
                      "truncate text-sm font-medium",
                      stand && "italic"
                    )}
                    data-testid="collection-article-title"
                  >
                    {title}
                  </p>
                  {article?.status === "draft" ||
                  article?.isAvailable === false ? (
                    <p className="flex flex-wrap items-center gap-2">
                      {article.status === "draft" ? (
                        <span className={CHIP}>{copy.draft}</span>
                      ) : null}
                      {article.isAvailable ? null : (
                        <span className={CHIP}>{copy.soldOut}</span>
                      )}
                    </p>
                  ) : null}
                  {article ? null : (
                    <p
                      className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
                      data-testid="collection-article-gone"
                    >
                      <TriangleAlert
                        aria-hidden="true"
                        className="mt-px size-3.5 shrink-0"
                      />
                      {copy.gone}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center">
                  <Button
                    aria-disabled={index === 0 || undefined}
                    aria-label={named(copy.up)}
                    className="aria-disabled:opacity-50"
                    onClick={() => {
                      moveRow(index, field, -1);
                    }}
                    ref={focus.target(`up:${key}`, order)}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    aria-disabled={index === fields.length - 1 || undefined}
                    aria-label={named(copy.down)}
                    className="aria-disabled:opacity-50"
                    onClick={() => {
                      moveRow(index, field, 1);
                    }}
                    ref={focus.target(`down:${key}`, order)}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    aria-label={named(copy.remove)}
                    onClick={() => {
                      removeRow(index, field);
                    }}
                    ref={focus.target(`remove:${key}`, order)}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {productsError ? (
        <p className="text-sm text-destructive" role="alert">
          {productsError}
        </p>
      ) : null}
      <output aria-live="polite" className="sr-only">
        {announcement}
      </output>
    </section>
  );
}

export { CollectionArticles };
