import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Creates a promotion (FER-090), then reads the promotion screens again:
 * it shows in the list.
 */
export function useCreatePromotion() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.create.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSuccess: async () => {
      await invalidatePromotions(queryClient);
    },
  });
}
