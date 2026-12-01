import { and, eq } from "drizzle-orm";

import { categoryPath } from "@/lib/catalog/paths";
import type { StoreAddresses } from "@/lib/catalog/store-address";
import type { DatabaseClient } from "@/server/db";
import { collection, page, promotion } from "@/server/db/schema";
import { runsOn } from "@/server/services/promotion";

/**
 * Every address of the store that a one- or two-segment route answers
 * (FER-069): each category and group at its page's address, shown or not,
 * each page built from sections, drafts included, with which one is the
 * home, each published list (FER-096: a draft has no page), and the
 * promotions running on `today` (FER-093), the only ones with a page.
 * `null` before the store's row exists. Slugs and published flags only:
 * the proxy reads it on its way to a page, and keeps it.
 */
export async function listStoreAddresses(
  db: DatabaseClient,
  { today }: { today: string }
): Promise<StoreAddresses | null> {
  const found = await db.query.store.findFirst({
    columns: { homePageId: true, id: true },
    with: {
      categories: {
        columns: { slug: true },
        with: { parent: { columns: { slug: true } } },
      },
    },
  });

  if (!found) {
    return null;
  }

  const pages = await db.query.page.findMany({
    columns: { id: true, isPublished: true, slug: true },
    where: eq(page.storeId, found.id),
  });
  const collections = await db
    .select({ slug: collection.slug })
    .from(collection)
    .where(
      and(eq(collection.storeId, found.id), eq(collection.isPublished, true))
    );
  const promotions = await db
    .select({ slug: promotion.slug })
    .from(promotion)
    .where(and(eq(promotion.storeId, found.id), runsOn(today)));

  return {
    categories: found.categories.map((entry) => ({
      path: categoryPath({
        parentSlug: entry.parent?.slug ?? null,
        slug: entry.slug,
      }),
      slug: entry.slug,
    })),
    collections: collections.map((entry) => entry.slug),
    pages: pages.map((entry) => ({
      isHome: entry.id === found.homePageId,
      isPublished: entry.isPublished,
      slug: entry.slug,
    })),
    promotions: promotions.map((entry) => entry.slug),
  };
}
