import { useQuery } from "@tanstack/react-query";

import type { Locale } from "@/lib/i18n/config";
import { type client, orpc } from "@/lib/orpc/client";
import { SUGGESTION_PROMOTIONS_MAX } from "@/lib/schemas/cart";

/** What the cart suggests for one promotion it is one article short of. */
export type PromotionSuggestion = Awaited<
  ReturnType<typeof client.catalog.cartSuggestions>
>[number];

/**
 * The articles that would complete the promotions the cart is one article
 * short of (FER-094): read once a message shows and again whenever the cart
 * or its promotions change; nothing is asked while no promotion is short.
 * At most the first `SUGGESTION_PROMOTIONS_MAX` are asked for, the most
 * one ask takes: a cart short of more never loses every row to a refusal.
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
  return useQuery({
    ...orpc.catalog.cartSuggestions.queryOptions({
      input: {
        cartIds,
        locale,
        promotionIds: promotionIds.slice(0, SUGGESTION_PROMOTIONS_MAX),
      },
    }),
    enabled: cartIds.length > 0 && promotionIds.length > 0,
  });
}
