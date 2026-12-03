import { z } from "zod";

import type { StoreAddresses } from "@/lib/catalog/store-address";
import { captureExceptionWithScope } from "@/lib/sentry";
import { businessDay } from "@/lib/utils/format";
import { within } from "@/lib/utils/within";
import { type Dated, regionCopyOf } from "@/server/cache/region-copy";
import { db } from "@/server/db";
import { withStatementTimeout } from "@/server/db/statement-timeout";
import { listStoreAddresses } from "@/server/services/store-address";

/**
 * How long one instance trusts the addresses it read to let a page
 * through, before it asks the region's copy (`region-copy.ts`) again. Next
 * runs no `"use cache"` in the proxy and the proxy shares no memory with the
 * functions that save, so a category or a page deleted from the admin still
 * reaches its route until the copy is read again (`COPY_REFRESH_MS` while
 * visitors keep coming), which answers it the way it did before FER-069 (the
 * not-found page, with a 200). Anything but a page let through is decided
 * on a read of the database that started after the request arrived (below).
 */
export const ADDRESSES_TTL_MS = 5000;

/**
 * How long a page request waits for the addresses before it gives up and
 * lets the request through to its route, which still answers it. Long
 * enough for a database waking from idle, like the launch switch's.
 */
export const ADDRESSES_TIMEOUT_MS = 5000;

/**
 * How long Postgres runs the read before it cancels it: under the wait, so
 * a stalled read hands its connection back before the next one starts.
 */
export const ADDRESSES_STATEMENT_TIMEOUT_MS = 4000;

interface StoreAddressBookOptions {
  now: () => number;
  /**
   * The store's addresses, `null` before its row exists, and when they were
   * read: now if `fresh`, else whenever the region's copy was.
   */
  read: (options: { fresh: boolean }) => Promise<Dated<StoreAddresses | null>>;
  report: (error: unknown) => void;
  timeoutMs: number;
  ttlMs: number;
}

interface Snapshot {
  /** `null` when the read failed or the store has no row yet. */
  addresses: StoreAddresses | null;
  /** When this server asked for it: which of two answers is newer. */
  askedAt: number;
  /** When the database was read for it: never after `askedAt`'s own read. */
  readAt: number;
  /** Until when `current()` trusts it. */
  until: number;
}

/**
 * The store's addresses as the proxy reads them. `current()` is the last
 * read, trusted for `ttlMs`; `since(time)` is a read that started at or
 * after `time`, so an address created a moment ago is never answered from
 * an older read. Requests that arrive together share one read. A read that
 * throws or outlasts `timeoutMs` is reported and answers `null`, "unknown",
 * which lets every request through for a window instead of turning a
 * database outage into a site of 404s, and costs one wait per window.
 */
export function createStoreAddressBook({
  now,
  read,
  report,
  timeoutMs,
  ttlMs,
}: StoreAddressBookOptions) {
  let known: Snapshot | null = null;
  let pending: { askedAt: number; snapshot: Promise<Snapshot> } | null = null;

  async function load(askedAt: number, fresh: boolean): Promise<Snapshot> {
    try {
      const found = await within(
        read({ fresh }),
        timeoutMs,
        "The store's addresses"
      );

      return {
        addresses: found.value,
        askedAt,
        readAt: found.askedAt,
        until: askedAt + ttlMs,
      };
    } catch (error) {
      report(error);

      // A failure is trusted for a window from when it was known, like the
      // launch switch's; it stays as old as its read for which is newer.
      return {
        addresses: null,
        askedAt,
        readAt: askedAt,
        until: now() + ttlMs,
      };
    }
  }

  async function start({ fresh }: { fresh: boolean }): Promise<Snapshot> {
    const askedAt = now();
    const snapshot = load(askedAt, fresh);
    pending = { askedAt, snapshot };
    const loaded = await snapshot;

    // Two reads can overlap (a fresh one asked for while another runs): the
    // one that started later is the one kept.
    if (!known || loaded.askedAt >= known.askedAt) {
      known = loaded;
    }

    if (pending?.snapshot === snapshot) {
      pending = null;
    }

    return loaded;
  }

  async function since(time: number): Promise<StoreAddresses | null> {
    if (known && known.readAt >= time) {
      return known.addresses;
    }

    if (!pending || pending.askedAt < time) {
      return (await start({ fresh: true })).addresses;
    }

    const running = await pending.snapshot;

    // What was running may be the region's copy, read before `time`. Look
    // again: whoever waited with this request may have asked by now.
    return running.readAt >= time ? running.addresses : await since(time);
  }

  return {
    /** The last answer while it is under `ttlMs` old, else a new one. */
    async current(): Promise<StoreAddresses | null> {
      if (known && now() < known.until) {
        return known.addresses;
      }

      return (await (pending?.snapshot ?? start({ fresh: false }))).addresses;
    },

    /** The addresses as the database had them at or after `time`. */
    since,
  };
}

const addressesCopy = regionCopyOf<StoreAddresses | null>({
  action: "Storefront.keep_addresses",
  name: "store-addresses",
  schema: z
    .object({
      categories: z.array(z.object({ path: z.string(), slug: z.string() })),
      pages: z.array(
        z.object({
          isHome: z.boolean(),
          isPublished: z.boolean(),
          slug: z.string(),
        })
      ),
      promotions: z.array(z.string()),
    })
    .nullable(),
});

const storeAddressBook = createStoreAddressBook({
  now: () => Date.now(),
  read: async ({ fresh }) => {
    // By the store's day, not UTC's (FER-093): a promotion's page answers
    // until the store's midnight, as the cart applies it.
    const today = businessDay(new Date());

    return await addressesCopy[fresh ? "refresh" : "read"](
      today,
      async () =>
        await withStatementTimeout(
          db,
          ADDRESSES_STATEMENT_TIMEOUT_MS,
          async (tx) => await listStoreAddresses(tx, { today })
        )
    );
  },
  report: (error) => {
    captureExceptionWithScope(error, { action: "Storefront.read_addresses" });
  },
  timeoutMs: ADDRESSES_TIMEOUT_MS,
  ttlMs: ADDRESSES_TTL_MS,
});

/** The store's addresses the proxy last had, trusted for a few seconds. */
export async function currentStoreAddresses(): Promise<StoreAddresses | null> {
  return await storeAddressBook.current();
}

/** The store's addresses from a database read at or after `time`. */
export async function storeAddressesSince(
  time: number
): Promise<StoreAddresses | null> {
  return await storeAddressBook.since(time);
}
