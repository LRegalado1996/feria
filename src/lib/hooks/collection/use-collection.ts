import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";
import { isCollectionGone } from "@/lib/schemas/collection";

/** How often a failed read is tried again: TanStack Query's own default. */
const RETRIES = 3;

/**
 * One list, whole, for its editor (FER-095): its texts, address, cover,
 * articles in order and the store's articles it can hold. A list found gone
 * never comes back (an id is never used twice), so its refusal is the last
 * answer: not retried, not reported and never asked for again, with what the
 * list last held kept beside it.
 */
export function useCollection(id: number) {
  return useQuery({
    ...orpc.collection.get.queryOptions({ input: { id } }),
    enabled: ({ state }) => !isCollectionGone(state.error),
    meta: { suppressGlobalErrorReport: isCollectionGone },
    retry: (failures, error) => failures < RETRIES && !isCollectionGone(error),
  });
}

/** What `collection.get` answers. */
export type CollectionDetail = NonNullable<
  ReturnType<typeof useCollection>["data"]
>;
