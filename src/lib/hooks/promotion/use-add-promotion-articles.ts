import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Adds articles to a promotion (FER-090), then reads the promotion screens
 * again, after a refusal too: an article deleted meanwhile leaves the list.
 */
export function useAddPromotionArticles() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.addArticles.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
