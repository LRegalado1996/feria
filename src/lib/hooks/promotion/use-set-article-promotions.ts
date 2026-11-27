import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Puts an article in exactly the promotions named, from its form
 * (FER-090), then reads the promotion screens again, after a refusal too.
 */
export function useSetArticlePromotions() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.setForArticle.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
