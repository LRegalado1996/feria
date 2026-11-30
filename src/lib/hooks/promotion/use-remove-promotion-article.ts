import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Takes an article out of a promotion (FER-090), then reads the promotion
 * screens again, after a refusal too: one taken out from another tab is
 * gone either way.
 */
export function useRemovePromotionArticle() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.removeArticle.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
