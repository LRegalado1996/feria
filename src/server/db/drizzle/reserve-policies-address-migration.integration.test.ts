import { readFileSync } from "node:fs";

import { inArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";

import { type DatabaseClient, db } from "@/server/db";
import { category, collection, page } from "@/server/db/schema";
import { theStoreId, uniqueTag } from "@/server/test/one-store";
import {
  backendPid,
  deferred,
  readyOrFailed,
  releaseHeldWriters,
  releaseOnTeardown,
  waitUntilAdvisoryBlocked,
} from "@/server/test/two-writers";

vi.mock("@/env", () => ({
  env: {
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: "test",
  },
}));

// Migration 0040 (FER-103) renames a category, a page or a list that holds
// `politicas`, the policy pages' address from now on: it rewrites rows, so
// it must converge when replayed (docs/agents/database.md § Migrations).
// The test writes the state the migration met inside a transaction it
// rolls back, so the worker's database is left as it was.

const MIGRATION = readFileSync(
  new URL("0040_reserve_policies_address.sql", import.meta.url),
  "utf-8"
);

const ROLLED_BACK = "Rolled back on purpose: this test keeps nothing";

// The two-writer test commits its rows: deleted by id after it.
const created: { categoryIds: number[]; collectionIds: number[] } = {
  categoryIds: [],
  collectionIds: [],
};

afterEach(async () => {
  await releaseHeldWriters();
  await db
    .delete(category)
    .where(inArray(category.id, created.categoryIds.splice(0)));
  await db
    .delete(collection)
    .where(inArray(collection.id, created.collectionIds.splice(0)));
});

/** Every statement of the migration, in order, as the migrator runs them. */
async function applyMigration(tx: DatabaseClient) {
  for (const statement of MIGRATION.split("--> statement-breakpoint")) {
    if (statement.trim() !== "") {
      await tx.execute(sql.raw(statement));
    }
  }
}

/**
 * Runs `scenario` on the store in a transaction it then rolls back, failing
 * on its own error.
 */
async function rolledBack(
  scenario: (tx: DatabaseClient, storeId: number) => Promise<void>
) {
  const storeId = await theStoreId(db);
  const run = db.transaction(async (tx) => {
    await scenario(tx, storeId);

    throw new Error(ROLLED_BACK);
  });

  // A failed expectation inside rejects with its own message instead.
  await expect(run).rejects.toThrow(ROLLED_BACK);
}

/** A category of the store at `slug`, as a build before 0040 wrote it. */
async function addCategory(tx: DatabaseClient, storeId: number, slug: string) {
  const [row] = await tx
    .insert(category)
    .values({ position: 10_000, slug, storeId })
    .returning({ id: category.id });

  return row?.id ?? 0;
}

/** A page of the store at `slug`, as a build before 0040 wrote it. */
async function addPage(tx: DatabaseClient, storeId: number, slug: string) {
  const [row] = await tx
    .insert(page)
    .values({ slug, storeId })
    .returning({ id: page.id });

  return row?.id ?? 0;
}

/** A list of the store at `slug`, as a build before 0040 wrote it. */
async function addCollection(
  tx: DatabaseClient,
  storeId: number,
  slug: string
) {
  const [row] = await tx
    .insert(collection)
    .values({ position: 10_000, slug, storeId })
    .returning({ id: collection.id });

  return row?.id ?? 0;
}

async function categorySlugs(tx: DatabaseClient, ids: number[]) {
  const rows = await tx
    .select({ id: category.id, slug: category.slug })
    .from(category)
    .where(inArray(category.id, ids));

  return ids.map((id) => rows.find((row) => row.id === id)?.slug);
}

async function pageSlugs(tx: DatabaseClient, ids: number[]) {
  const rows = await tx
    .select({ id: page.id, slug: page.slug })
    .from(page)
    .where(inArray(page.id, ids));

  return ids.map((id) => rows.find((row) => row.id === id)?.slug);
}

async function collectionSlugs(tx: DatabaseClient, ids: number[]) {
  const rows = await tx
    .select({ id: collection.id, slug: collection.slug })
    .from(collection)
    .where(inArray(collection.id, ids));

  return ids.map((id) => rows.find((row) => row.id === id)?.slug);
}

/**
 * Whether another connection could take the store's category lock right
 * now: `false` while the transaction under test holds it. The probe's own
 * lock, when it gets one, ends with its statement.
 */
async function categoryLockIsFree(storeId: number) {
  const { rows } = await db.execute<{ free: boolean }>(
    sql`select pg_try_advisory_xact_lock(hashtext(${`category:${storeId}`})) as free`
  );

  return rows[0]?.free;
}

describe("migration 0040: no category, page or list at the policy pages' address", () => {
  test("a category at politicas takes the first address free among categories, pages and lists, the others stay, and a replay changes nothing", async () => {
    await rolledBack(async (tx, storeId) => {
      const own = `anillos-${uniqueTag()}`;
      const clash = await addCategory(tx, storeId, "politicas");
      const kept = await addCategory(tx, storeId, own);
      // A page already at `politicas-2` and a list at `politicas-3`: the
      // category skips both.
      const takenByPage = await addPage(tx, storeId, "politicas-2");
      const takenByList = await addCollection(tx, storeId, "politicas-3");

      await applyMigration(tx);
      await applyMigration(tx);

      expect(await categorySlugs(tx, [clash, kept])).toEqual([
        "politicas-4",
        own,
      ]);
      expect(await pageSlugs(tx, [takenByPage])).toEqual(["politicas-2"]);
      expect(await collectionSlugs(tx, [takenByList])).toEqual(["politicas-3"]);
    });
  });

  test("a page at politicas takes the first address free among pages, categories and lists, and a replay changes nothing", async () => {
    await rolledBack(async (tx, storeId) => {
      const own = `regalos-${uniqueTag()}`;
      const clash = await addPage(tx, storeId, "politicas");
      const kept = await addPage(tx, storeId, own);
      // A category already at `politicas-2`: the page skips it.
      const taken = await addCategory(tx, storeId, "politicas-2");

      await applyMigration(tx);
      await applyMigration(tx);

      expect(await pageSlugs(tx, [clash, kept])).toEqual(["politicas-3", own]);
      expect(await categorySlugs(tx, [taken])).toEqual(["politicas-2"]);
    });
  });

  test("a list at politicas takes the first address free among lists, categories and pages, and a replay changes nothing", async () => {
    await rolledBack(async (tx, storeId) => {
      const own = `ojo-turco-${uniqueTag()}`;
      const clash = await addCollection(tx, storeId, "politicas");
      const kept = await addCollection(tx, storeId, own);
      // A category already at `politicas-2`: the list skips it.
      const taken = await addCategory(tx, storeId, "politicas-2");

      await applyMigration(tx);
      await applyMigration(tx);

      expect(await collectionSlugs(tx, [clash, kept])).toEqual([
        "politicas-3",
        own,
      ]);
      expect(await categorySlugs(tx, [taken])).toEqual(["politicas-2"]);
    });
  });

  test("a store with none is left as it was", async () => {
    await rolledBack(async (tx, storeId) => {
      const own = `aros-${uniqueTag()}`;
      const kept = await addCategory(tx, storeId, own);

      await applyMigration(tx);

      expect(await categorySlugs(tx, [kept])).toEqual([own]);
    });
  });

  test("holds the store's category lock from before it looks for rows to rename, so no category, page or list picks its address meanwhile", async () => {
    await rolledBack(async (tx, storeId) => {
      expect(await categoryLockIsFree(storeId)).toBe(true);

      // Even with no row at `politicas` yet: one could arrive before the
      // table lock.
      await applyMigration(tx);

      expect(await categoryLockIsFree(storeId)).toBe(false);
    });
  });

  test("a category whose address was picked before the migration started is written first, and the renamed list skips it", async () => {
    const storeId = await theStoreId(db);
    const clash = await addCollection(db, storeId, "politicas");
    created.collectionIds.push(clash);
    const held = deferred();
    const locked = deferred<number>();
    // A build before 0040 creating a category named "Políticas": under the
    // store's category lock it has read `politicas-2` as free, and has not
    // written it yet.
    const writer = db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`category:${storeId}`}))`
      );
      locked.resolve(await backendPid(tx));
      await held.promise;
      const id = await addCategory(tx, storeId, "politicas-2");
      created.categoryIds.push(id);

      return id;
    });
    releaseOnTeardown(
      () => {
        held.resolve(undefined);
      },
      async () => await writer
    );
    const holder = await readyOrFailed(locked.promise, writer);
    const waiting = deferred<number>();
    const migration = db.transaction(async (tx) => {
      waiting.resolve(await backendPid(tx));
      await applyMigration(tx);
    });

    try {
      // The migration waits on the lock before it looks at any address.
      // Took the table lock first instead, it would rename the list to
      // `politicas-2` while the writer still waited to write its category
      // there (or the two would deadlock).
      await waitUntilAdvisoryBlocked(db, await waiting.promise, holder);
    } finally {
      held.resolve(undefined);
    }

    const [kept] = await Promise.all([writer, migration]);

    expect(await categorySlugs(db, [kept])).toEqual(["politicas-2"]);
    expect(await collectionSlugs(db, [clash])).toEqual(["politicas-3"]);
  });
});
