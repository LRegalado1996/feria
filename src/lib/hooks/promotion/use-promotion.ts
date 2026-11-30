import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/**
 * One promotion, whole, for its editor (FER-090): its rule, days, address,
 * texts, cover and articles.
 */
export function usePromotion(id: number) {
  return useQuery(orpc.promotion.get.queryOptions({ input: { id } }));
}

/** What `promotion.get` answers. */
export type PromotionDetail = NonNullable<
  ReturnType<typeof usePromotion>["data"]
>;
