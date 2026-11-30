import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { Locale } from "@/lib/i18n/config";
import { type client, orpc } from "@/lib/orpc/client";
import { CART_ITEMS_MAX, SUGGESTION_PROMOTIONS_MAX } from "@/lib/schemas/cart";

/** What the cart suggests for one promotion it is one article short of. */
export type PromotionSuggestion = Awaited<
  ReturnType<typeof client.catalog.cartSuggestions>
>[number];

/**
 * The articles that would complete the promotions the cart is one article
 * short of (FER-094): read once a message shows and again whenever the cart
 * or its promotions change, the last answer kept while the next loads.
 * Nothing is asked while no promotion is short, or once the cart holds
 * `CART_ITEMS_MAX` different articles: a suggestion is an article it does
 * not hold, which a full cart refuses. At most the first
 * `SUGGESTION_PROMOTIONS_MAX` are asked for, the most one ask takes: a
 * cart short of more never loses every row to a refusal.
 */
export function usePromotionSuggestions({
  cartIds,
  locale,
  promotionIds,
}: {
  cartIds: number[];
  locale: Locale;
  promotionIds: number[];
}) {
  const enabled =
    cartIds.length > 0 &&
    cartIds.length < CART_ITEMS_MAX &&
    promotionIds.length > 0;

  return useQuery({
    ...orpc.catalog.cartSuggestions.queryOptions({
      input: {
        cartIds,
        locale,
        promotionIds: promotionIds.slice(0, SUGGESTION_PROMOTIONS_MAX),
      },
    }),
    enabled,
    // The rows stay while the next cart's answer loads, never vanishing
    // under the shopper's finger; none outlives the last thing to ask.
    placeholderData: enabled ? keepPreviousData : undefined,
  });
}
