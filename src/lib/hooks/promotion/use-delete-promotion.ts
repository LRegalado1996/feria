import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Deletes a promotion (FER-090), then reads the promotion screens again,
 * after a refusal too: one deleted from another tab is gone either way.
 */
export function useDeletePromotion() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.delete.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
