import { ORPCError } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidateCollections } from "./use-collections";

/**
 * Deletes a list (FER-095), then reads the list screens again, after a
 * refusal too: one deleted from another tab is gone either way. The
 * deleted one's own read is dropped first: read again, it would only be
 * refused, while its editor waits to move on.
 */
export function useDeleteCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.collection.delete.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async (_deleted, error, { id }) => {
      if (
        error === null ||
        (error instanceof ORPCError && error.code === "NOT_FOUND")
      ) {
        queryClient.removeQueries({
          queryKey: orpc.collection.get.queryKey({ input: { id } }),
        });
      }

      await invalidateCollections(queryClient);
    },
  });
}
