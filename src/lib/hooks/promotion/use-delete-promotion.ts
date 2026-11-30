import { ORPCError } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidatePromotions } from "./use-promotions";

/**
 * Deletes a promotion (FER-090), then reads the promotion screens again,
 * after a refusal too: one deleted from another tab is gone either way.
 * The deleted one's own read is dropped first: read again, it would only
 * be refused, after the retries, while its editor waits to move on.
 */
export function useDeletePromotion() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.promotion.delete.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async (_deleted, error, { id }) => {
      if (
        error === null ||
        (error instanceof ORPCError && error.code === "NOT_FOUND")
      ) {
        queryClient.removeQueries({
          queryKey: orpc.promotion.get.queryKey({ input: { id } }),
        });
      }

      await invalidatePromotions(queryClient);
    },
  });
}
