import { ORPCError } from "@orpc/client";
import { type QueryClient, useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";
import { COLLECTION_NOT_FOUND } from "@/lib/schemas/collection";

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
 * Tells the list `id`'s own screen that the list is gone, as a write just
 * found out: its read ends refused, the way the server would refuse it, and
 * keeps what it last held. That screen may be hidden by now and shown again
 * by the browser's Back (Next keeps it mounted). `id` as a write's input
 * carries it, which the server coerces.
 */
export function markCollectionGone(queryClient: QueryClient, id: unknown) {
  queryClient
    .getQueryCache()
    .find({ queryKey: orpc.collection.get.queryKey({ input: { id } }) })
    ?.setState({
      error: new ORPCError("NOT_FOUND", { message: COLLECTION_NOT_FOUND }),
      status: "error",
    });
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
