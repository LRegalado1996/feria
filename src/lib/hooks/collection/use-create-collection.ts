import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { invalidateCollections } from "./use-collections";

/**
 * Creates a list (FER-095), then reads the list screens again: it shows at
 * the end of the lists, at the address the server picked.
 */
export function useCreateCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.collection.create.mutationOptions(),
    // The screen says the failure itself, and reports it.
    meta: { suppressGlobalErrorReport: true },
    onSuccess: async () => {
      await invalidateCollections(queryClient);
    },
  });
}
