import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Adds every article a category holds now to a promotion (FER-090), then
 * reads the promotion screens again, after a refusal too.
 */
export function useAddPromotionCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.addCategory.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
