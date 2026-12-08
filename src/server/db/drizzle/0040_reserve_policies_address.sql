-- FER-103: `/politicas` is where the store's policy pages live (shipping,
-- exchanges, terms), a path of the site from now on
-- (`RESERVED_CATEGORY_SLUGS`). A category, a page built from sections or a
-- list made before could hold that address, and a group there would have
-- its categories shadowed by the policy pages (`/politicas/envios`). Each
-- such row takes the first `politicas-2`, `politicas-3`... that neither a
-- category, a page nor a list of its store has, since the three share one
-- address space (FER-060, FER-095), as `firstFreeSlug` names a new one.
-- Only rows are renamed: the build still serving while this runs can still
-- write the address, and the site's own pages then win over it until that
-- row is renamed by hand. Running it twice converges
-- (reserve-policies-address-migration.integration.test.ts).
--
-- First, every store's category lock, the one `lockStoreCategories`
-- takes before a category, a page or a list picks its address: one being
-- created while this runs has read the addresses already, and could take
-- the very `politicas-2` another row is renamed to here (each table's
-- unique constraint sees only its own rows). With the lock, that write
-- finishes before the rename, or reads the addresses after it. Every
-- store, not only those with a `politicas` row found now: one could gain
-- its row between that look and the table lock.
DO $$
DECLARE
  held record;
BEGIN
  FOR held IN
    SELECT "id" FROM "store" ORDER BY "id"
  LOOP
    PERFORM pg_advisory_xact_lock(hashtext('category:' || held."id"));
  END LOOP;
END $$;--> statement-breakpoint
LOCK TABLE "category", "page", "collection" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
DO $$
DECLARE
  clash record;
  suffix integer;
BEGIN
  FOR clash IN
    SELECT 'category' AS "kind", "id", "storeId" FROM "category"
    WHERE "slug" = 'politicas'
    UNION ALL
    SELECT 'collection' AS "kind", "id", "storeId" FROM "collection"
    WHERE "slug" = 'politicas'
    UNION ALL
    SELECT 'page' AS "kind", "id", "storeId" FROM "page"
    WHERE "slug" = 'politicas'
    ORDER BY "kind", "id"
  LOOP
    suffix := 2;
    WHILE EXISTS (
      SELECT 1 FROM "category"
      WHERE "storeId" = clash."storeId" AND "slug" = 'politicas-' || suffix
    ) OR EXISTS (
      SELECT 1 FROM "page"
      WHERE "storeId" = clash."storeId" AND "slug" = 'politicas-' || suffix
    ) OR EXISTS (
      SELECT 1 FROM "collection"
      WHERE "storeId" = clash."storeId" AND "slug" = 'politicas-' || suffix
    ) LOOP
      suffix := suffix + 1;
    END LOOP;

    IF clash."kind" = 'category' THEN
      UPDATE "category"
      SET "slug" = 'politicas-' || suffix, "updatedAt" = now()
      WHERE "id" = clash."id";
    ELSIF clash."kind" = 'collection' THEN
      UPDATE "collection"
      SET "slug" = 'politicas-' || suffix, "updatedAt" = now()
      WHERE "id" = clash."id";
    ELSE
      UPDATE "page"
      SET "slug" = 'politicas-' || suffix, "updatedAt" = now()
      WHERE "id" = clash."id";
    END IF;
  END LOOP;
END $$;
