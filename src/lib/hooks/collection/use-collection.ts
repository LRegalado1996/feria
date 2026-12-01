import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/**
 * One list, whole, for its editor (FER-095): its texts, address, cover,
 * articles in order and the store's articles it can hold.
 */
export function useCollection(id: number) {
  return useQuery(orpc.collection.get.queryOptions({ input: { id } }));
}

/** What `collection.get` answers. */
export type CollectionDetail = NonNullable<
  ReturnType<typeof useCollection>["data"]
>;
