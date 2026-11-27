import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Saves a promotion's whole edit (FER-090), then reads the promotion
 * screens again, after a refusal too: an address another tab took shows as
 * it is now.
 */
export function useUpdatePromotion() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.update.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
