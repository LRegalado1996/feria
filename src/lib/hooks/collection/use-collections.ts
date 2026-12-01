import { type QueryClient, useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/** The query key of the store's lists, for the writes beside it. */
export function collectionsKey() {
  return orpc.collection.list.queryKey();
}

/**
 * Reads every list screen again after a write to one (FER-095): the lists
 * (their counts, names and order) and each list's editor.
 */
export async function invalidateCollections(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: collectionsKey() }),
    queryClient.invalidateQueries({ queryKey: orpc.collection.get.key() }),
  ]);
}

/**
 * The store's lists for the admin (FER-095), in their order, each with its
 * address, names, whether it is published and how many articles it holds.
 */
export function useCollections() {
  return useQuery(orpc.collection.list.queryOptions());
}

/** One row of what `collection.list` answers. */
export type CollectionRow = NonNullable<
  ReturnType<typeof useCollections>["data"]
>[number];
