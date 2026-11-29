import { useMutation, useQueryClient } from "@tanstack/react-query";

import { type client, orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

type ArticlePromotions = Awaited<
  ReturnType<typeof client.promotion.forArticle>
>;

/**
 * Puts an article in exactly the promotions named, from its form
 * (FER-090), then reads the promotion screens again, after a refusal too.
 * The article's list takes the saved set first: a re-read that fails would
 * otherwise leave its boxes on the set from before the save, and the next
 * tap would send that set back, undoing this one.
 */
export function useSetArticlePromotions() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.setForArticle.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSuccess: ({ productId, promotionIds }) => {
      queryClient.setQueryData<ArticlePromotions>(
        orpc.promotion.forArticle.queryKey({ input: { productId } }),
        (current) =>
          current && {
            ...current,
            promotions: current.promotions.map((row) => ({
              ...row,
              included: promotionIds.includes(row.id),
            })),
          }
      );
    },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
