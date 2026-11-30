"use client";

import { ImageOff, Plus } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";

import { StoreButton } from "@/app/_components/atoms/store-button";
import { StorePriceTag } from "@/app/_components/atoms/store-price-tag";
import { addOutcomeMessage } from "@/lib/catalog/add-outcome";
import {
  type CartNudge,
  useCart,
  usePromotionSuggestions,
} from "@/lib/hooks/cart";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel } from "@/lib/promotion/labels";
import { cn } from "@/lib/utils";
import type { Currency } from "@/lib/utils/format";

export interface StorePromotionSuggestionsProps {
  /** The cart's articles: never suggested, and their categories go first. */
  cartIds: number[];
  className?: string;
  /** The cart's currency, which a promotion's rule is said in. */
  currency: Currency;
  /** The promotions the cart is one article short of (FER-091's messages). */
  nudges: readonly CartNudge[];
}

/**
 * Under the cart's message that one more article completes a combo
 * (FER-094): for each such promotion, a short row that scrolls sideways of
 * its articles that can be bought and are not in the cart, those of the
 * cart's categories first, each with its photo, name, price and an
 * "Agregar" named with the article. Adding puts one unit in the cart where
 * the shopper is, the panel or the checkout, without opening anything: the
 * cart's lines and its total show the combo. The row then leaves with the
 * message, so focus moves to the polite line that says what adding did,
 * which also says why it could not (the cap, a full cart).
 */
function StorePromotionSuggestions({
  cartIds,
  className,
  currency,
  nudges,
}: StorePromotionSuggestionsProps) {
  const { storefront } = useDictionary();
  const copy = storefront.cart.promotions;
  const locale = useLocale();
  const { add } = useCart();
  const { data } = usePromotionSuggestions({
    cartIds,
    locale,
    promotionIds: nudges.map((nudge) => nudge.promotion.id),
  });
  const [status, setStatus] = useState({ count: 0, text: "" });
  const said = useRef<HTMLOutputElement>(null);
  const inCart = new Set(cartIds);
  const rows = nudges.flatMap(({ promotion }) => {
    const articles = (
      data?.find((row) => row.promotionId === promotion.id)?.articles ?? []
    ).filter((article) => !inCart.has(article.id));

    return articles.length > 0 ? [{ articles, promotion }] : [];
  });

  return (
    <div className={className} data-slot="store-promotion-suggestions">
      {rows.map(({ articles, promotion }) => {
        const headingId = `store-promotion-suggestions-${String(promotion.id)}`;

        return (
          <section
            aria-labelledby={headingId}
            className="mt-3 flex flex-col gap-2"
            data-testid="store-promotion-suggestions"
            key={promotion.id}
          >
            <h3 className="text-sm font-semibold" id={headingId}>
              {interpolate(copy.suggestions, {
                rule: bundleLabel(promotion, {
                  currency,
                  locale,
                  template: copy.rule,
                }),
              })}
            </h3>
            <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
              {articles.map((article) => (
                <li
                  className="flex w-32 shrink-0 snap-start flex-col"
                  data-testid="store-promotion-suggestion"
                  key={article.id}
                >
                  <div className="relative aspect-square overflow-hidden bg-store-surface">
                    {article.cover ? (
                      <Image
                        alt={article.cover.alt}
                        className="object-cover"
                        fill
                        sizes="8rem"
                        src={article.cover.url}
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-store-muted">
                        <ImageOff aria-hidden="true" className="size-8" />
                      </div>
                    )}
                  </div>
                  <p
                    // Two lines held for every name, one or two long, so
                    // the prices and the buttons of a row line up.
                    className="mt-2 line-clamp-2 min-h-[2lh] font-display text-xs leading-tight font-extrabold wrap-anywhere uppercase"
                    data-testid="store-promotion-suggestion-name"
                    lang={article.lang}
                  >
                    {article.title}
                  </p>
                  <StorePriceTag
                    amount={article.priceAmount}
                    className="mt-1"
                    currency={article.currencyCode}
                    labels={storefront.price}
                    locale={locale}
                  />
                  <StoreButton
                    // Its visible word first, so a voice command that says
                    // it works; the article tells the buttons apart.
                    aria-label={interpolate(copy.addTitle, {
                      title: article.title,
                    })}
                    className="mt-2 w-full px-3"
                    onClick={() => {
                      const { outcome } = add(
                        article.id,
                        1,
                        article.priceAmount
                      );
                      const text =
                        outcome === "added"
                          ? interpolate(storefront.cart.panel.added, {
                              title: article.title,
                            })
                          : addOutcomeMessage(outcome, storefront.catalog);

                      setStatus((previous) => ({
                        count: previous.count + 1,
                        text,
                      }));

                      // Its button leaves with the row once the combo is
                      // complete: focus waits on what adding did.
                      if (outcome === "added") {
                        said.current?.focus();
                      }
                    }}
                    type="button"
                    variant="outline"
                  >
                    <Plus aria-hidden="true" />
                    {copy.add}
                  </StoreButton>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <output
        aria-live="polite"
        // Focus lands here after an add: a keyboard sees where, as on the
        // checkout's title.
        className={cn(
          "block text-sm focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-store-foreground",
          status.text && "mt-2"
        )}
        data-testid="store-promotion-suggestions-status"
        ref={said}
        tabIndex={-1}
      >
        {status.text}
        {/* An invisible mark that alternates, so a repeated message is new. */}
        {status.count % 2 === 1 ? "⁠" : null}
      </output>
    </div>
  );
}

export { StorePromotionSuggestions };
