import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";
import { isCollectionGone } from "@/lib/schemas/collection";

import { invalidateCollections, markCollectionGone } from "./use-collections";

/**
 * Saves a list's whole edit (FER-095), then reads the list screens again,
 * after a refusal too: an address another tab took, or an article another
 * admin deleted, shows as it is now. A list another tab deleted is told to
 * its own screen first, which then reads it no more.
 */
export function useUpdateCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.collection.update.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async (_saved, error, { id }) => {
      if (isCollectionGone(error)) {
        markCollectionGone(queryClient, id);
      }

      await invalidateCollections(queryClient);
    },
  });
}
