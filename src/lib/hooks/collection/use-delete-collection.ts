import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";
import { isCollectionGone } from "@/lib/schemas/collection";

import { invalidateCollections, markCollectionGone } from "./use-collections";

/**
 * Deletes a list (FER-095), then reads the list screens again, after a
 * refusal too: one deleted from another tab is gone either way. Its own
 * screen is told first, and reads it no more.
 */
export function useDeleteCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.collection.delete.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async (_deleted, error, { id }) => {
      if (error === null || isCollectionGone(error)) {
        markCollectionGone(queryClient, id);
      }

      await invalidateCollections(queryClient);
    },
  });
}
