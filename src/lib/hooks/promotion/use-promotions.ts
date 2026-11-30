import { type QueryClient, useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/** The key of the promotions' list, for the writes beside it. */
export function promotionsKey() {
  return orpc.promotion.list.key();
}

/**
 * Reads every promotion screen again after a write to one (FER-090): the
 * list (its counts and states), each promotion's editor and each article's
 * list of promotions, which all show what a write may change.
 */
export async function invalidatePromotions(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: promotionsKey() }),
    queryClient.invalidateQueries({ queryKey: orpc.promotion.get.key() }),
    queryClient.invalidateQueries({
      queryKey: orpc.promotion.forArticle.key(),
    }),
  ]);
}

/**
 * The store's promotions for the admin's list (FER-090), newest first,
 * each with its names, rule, state and how many articles it holds, and the
 * currency their prices are in.
 */
export function usePromotions() {
  return useQuery(orpc.promotion.list.queryOptions());
}

/** One row of what `promotion.list` answers. */
export type PromotionRow = NonNullable<
  ReturnType<typeof usePromotions>["data"]
>["promotions"][number];
