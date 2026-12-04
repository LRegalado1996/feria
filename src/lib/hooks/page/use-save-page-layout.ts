import { useMutation, useQueryClient } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

import { pageCurationKey } from "./use-page-curation";

/**
 * Saves a page's order (FER-020, FER-058): its cover, its blocks, the best
 * sellers and the featured articles; then reads the pages again, after a
 * refusal too. An order that names what another tab deleted (a list, FER-097)
 * is refused for as long as it names it, and only the page's own data tells
 * the screen what is gone.
 */
export function useSavePageLayout() {
  const queryClient = useQueryClient();

  return useMutation({
    ...orpc.page.saveLayout.mutationOptions(),
    // The screen says the failure in a toast, and reports it.
    meta: { suppressGlobalErrorReport: true },
    // Not waited for: a refusal is said at once, not once a read that may
    // fail too has been tried again.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: pageCurationKey() });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: pageCurationKey() });
    },
  });
}
