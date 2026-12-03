import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/**
 * One list, whole, for its editor (FER-095): its texts, address, cover,
 * articles in order and the store's articles it can hold. Off (`enabled:
 * false`) once the screen knows the list is gone: read again, a deleted
 * list would only be refused, retried and reported.
 */
export function useCollection(
  id: number,
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery({
    ...orpc.collection.get.queryOptions({ input: { id } }),
    enabled,
  });
}

/** What `collection.get` answers. */
export type CollectionDetail = NonNullable<
  ReturnType<typeof useCollection>["data"]
>;
