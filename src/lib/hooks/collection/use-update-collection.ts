import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidateCollections } from "./use-collections";

/**
 * Saves a list's whole edit (FER-095), then reads the list screens again,
 * after a refusal too: an address another tab took, or an article another
 * admin deleted, shows as it is now.
 */
export function useUpdateCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.collection.update.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSettled: async () => {
      await invalidateCollections(queryClient);
    },
  });
}
