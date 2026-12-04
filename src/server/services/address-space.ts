import { ORPCError } from "@orpc/server";
import { and, eq, ne } from "drizzle-orm";

import { RESERVED_CATEGORY_SLUGS } from "@/lib/schemas/catalog";
import { isPageSlug } from "@/lib/schemas/page";
import type { DatabaseClient } from "@/server/db";
import { category, collection, page } from "@/server/db/schema";

/** The store a read is about, already resolved and trusted. */
interface StoreScope {
  storeId: number;
}

/**
 * The page or list a write gives an address to: on an edit it keeps its
 * own, so its own row is left out of the ones that hold one.
 */
export type AddressOwner = {
  id: number;
  kind: "collection" | "page";
} | null;

/**
 * Every address taken in the store's one space of top-level addresses
 * (`/<slug>`, the same under `/en`): the site's own paths
 * (`RESERVED_CATEGORY_SLUGS`) and the slug of every category and group
 * (FER-043), every page (FER-060) and every list (FER-095), but `owner`'s.
 * Read under the categories' lock (`lockStoreCategories`), which every
 * writer of an address holds until it commits, so two of them never both
 * read one as free.
 */
export async function takenAddresses(
  tx: DatabaseClient,
  { owner, storeId }: StoreScope & { owner: AddressOwner }
): Promise<Set<string>> {
  const categories = await tx
    .select({ slug: category.slug })
    .from(category)
    .where(eq(category.storeId, storeId));
  const pages = await tx
    .select({ slug: page.slug })
    .from(page)
    .where(
      and(
        eq(page.storeId, storeId),
        owner?.kind === "page" ? ne(page.id, owner.id) : undefined
      )
    );
  const collections = await tx
    .select({ slug: collection.slug })
    .from(collection)
    .where(
      and(
        eq(collection.storeId, storeId),
        owner?.kind === "collection" ? ne(collection.id, owner.id) : undefined
      )
    );

  return new Set([
    ...RESERVED_CATEGORY_SLUGS,
    ...categories.map((row) => row.slug),
    ...pages.map((row) => row.slug),
    ...collections.map((row) => row.slug),
  ]);
}

/**
 * Refuses an address a page or a list (`owner`) cannot take: one the site
 * answers itself or no address at all (BAD_REQUEST), or one a category, a
 * group, a page or a list already holds (CONFLICT). Under the categories'
 * lock, as `takenAddresses`.
 */
export async function assertAddressFree(
  tx: DatabaseClient,
  { owner, slug, storeId }: StoreScope & { owner: AddressOwner; slug: string }
) {
  if (!isPageSlug(slug)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "That address is one the site uses",
    });
  }

  if ((await takenAddresses(tx, { owner, storeId })).has(slug)) {
    throw new ORPCError("CONFLICT", {
      message: "Another page, list or category already has that address",
    });
  }
}
