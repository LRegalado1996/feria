import type { RuntimeCache } from "@vercel/functions";
import { describe, expect, test, vi } from "vitest";
import type { z } from "zod";

import type { StoreAddresses } from "@/lib/catalog/store-address";
import { db } from "@/server/db";
import { IDLE_TIMEOUT_MS } from "@/server/db/connect-retry";
import { createMockDatabase, type MockDatabase } from "@/server/test/context";
import { renderQuery } from "@/server/test/render-sql";

import type { Answer, createRegionCopy } from "./region-copy";
import {
  ADDRESSES_STATEMENT_TIMEOUT_MS,
  ADDRESSES_TIMEOUT_MS,
  ADDRESSES_TTL_MS,
  createStoreAddressBook,
  currentStoreAddresses,
  storeAddressesSince,
} from "./store-addresses";

const { captureExceptionWithScope } = vi.hoisted(() => ({
  captureExceptionWithScope: vi.fn<
    (error: unknown, scope: { action: string }) => string | null
  >(() => null),
}));

vi.mock("@/lib/sentry", () => ({ captureExceptionWithScope }));

// The region's copies are `region-copy.test.ts`'s: here, which one is asked
// for and under what. Both go to the database, as they do off Vercel.
const { copy, kept } = vi.hoisted(() => {
  const ask = async (
    _key: string,
    read: () => Promise<unknown>
  ): Promise<{ isCopy: boolean; value: unknown }> => ({
    isCopy: false,
    value: await read(),
  });

  // What the module says a copy looks like, once, as it loads.
  const kept: { schema: z.ZodType<StoreAddresses | null> }[] = [];

  return { copy: { read: vi.fn(ask), refresh: vi.fn(ask) }, kept };
});

vi.mock("./region-copy", () => ({
  regionCopyOf: (options: { schema: z.ZodType<StoreAddresses | null> }) => {
    kept.push(options);

    return copy;
  },
}));

const TTL = 5000;
const TIMEOUT = 2000;

/** A store whose one address is the category `slug`. */
function makeAddresses(slug: string): StoreAddresses {
  return {
    categories: [{ path: `/${slug}`, slug }],
    collections: [],
    pages: [],
    promotions: [],
  };
}

const FIRST = makeAddresses("primera");
const SECOND = makeAddresses("segunda");

/**
 * A read that answers `addresses` once the test calls `settle`, or throws
 * once it calls `fail`.
 */
function deferredRead() {
  let settle: (addresses: StoreAddresses) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const answer = new Promise<StoreAddresses>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });

  return { answer, fail, settle };
}

/** What `current` asks for: the region's copy will do. */
const ANY = { fresh: false };
/** What `since` asks for: the database, now. */
const FRESH = { fresh: true };

/**
 * A book over a read double: `answers` are what each read returns in turn
 * (addresses, an `Error` thrown, `"hang"` never settling, or a promise the
 * test settles), from the database, or from the region's copy where
 * `hasCopy` and it will do. On a clock the test moves; `fakeTimers` also
 * puts the time limit's timer on the test's clock.
 */
function setup(
  answers: (Error | Promise<StoreAddresses> | StoreAddresses | "hang")[],
  {
    fakeTimers = false,
    hasCopy = false,
  }: { fakeTimers?: boolean; hasCopy?: boolean } = {}
) {
  if (fakeTimers) {
    vi.useFakeTimers();
  }

  const clock = { now: 1_000_000 };
  const queue = [...answers];
  const read = vi.fn(
    async ({
      fresh,
    }: {
      fresh: boolean;
    }): Promise<Answer<StoreAddresses | null>> => {
      const answer = queue.shift();

      if (answer === "hang") {
        return await new Promise<never>(() => {});
      }

      if (answer instanceof Error) {
        throw answer;
      }

      if (answer === undefined) {
        throw new Error("read more often than the test expected");
      }

      return { isCopy: hasCopy && !fresh, value: await answer };
    }
  );
  const report = vi.fn<(error: unknown) => void>();
  const book = createStoreAddressBook({
    now: () => clock.now,
    read,
    report,
    timeoutMs: TIMEOUT,
    ttlMs: TTL,
  });

  return {
    advance: (ms: number) => {
      clock.now += ms;
    },
    book,
    clock,
    read,
    report,
  };
}

describe("createStoreAddressBook: current", () => {
  test("trusts what it read for the window, and reads again once it has passed", async () => {
    const { advance, book, read } = setup([FIRST, SECOND]);

    await expect(book.current()).resolves.toBe(FIRST);
    advance(TTL - 1);
    await expect(book.current()).resolves.toBe(FIRST);
    expect(read.mock.calls).toEqual([[ANY]]);

    advance(1);
    await expect(book.current()).resolves.toBe(SECOND);
    expect(read.mock.calls).toEqual([[ANY], [ANY]]);
  });

  test("requests that arrive together share one read", async () => {
    const { book, read } = setup([FIRST]);

    await expect(
      Promise.all([book.current(), book.current()])
    ).resolves.toEqual([FIRST, FIRST]);
    expect(read.mock.calls).toEqual([[ANY]]);
  });

  test("fails open: a read that throws is reported and answers null for the window, one read per window", async () => {
    const outage = new Error("connection refused");
    const { advance, book, read, report } = setup([outage, FIRST]);

    await expect(book.current()).resolves.toBeNull();
    expect(report).toHaveBeenCalledExactlyOnceWith(outage);
    advance(TTL - 1);
    await expect(book.current()).resolves.toBeNull();
    expect(read.mock.calls).toEqual([[ANY]]);

    advance(1);
    await expect(book.current()).resolves.toBe(FIRST);
  });

  test("a slow failure counts its window from when it failed", async () => {
    const SLOW = 4000;
    const outage = new Error("connection refused");
    const { advance, book, read } = setup([FIRST]);
    read.mockImplementationOnce(async () => {
      advance(SLOW);
      return await Promise.reject(outage);
    });

    await expect(book.current()).resolves.toBeNull();
    advance(TTL - 1);
    await expect(book.current()).resolves.toBeNull();
    expect(read.mock.calls).toEqual([[ANY]]);

    advance(1);
    await expect(book.current()).resolves.toBe(FIRST);
  });

  test("answers null when the database does not answer in time", async () => {
    const { book, report } = setup(["hang"], { fakeTimers: true });

    const addresses = book.current();
    await vi.advanceTimersByTimeAsync(TIMEOUT - 1);
    expect(report).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(addresses).resolves.toBeNull();
    expect(report).toHaveBeenCalledExactlyOnceWith(
      new Error(`The store's addresses took over ${TIMEOUT} ms`)
    );
  });
});

describe("createStoreAddressBook: since", () => {
  test("a read that started at or after the time is enough: no new one", async () => {
    const { book, clock, read } = setup([FIRST]);
    const arrived = clock.now;

    await book.current();

    await expect(book.since(arrived)).resolves.toBe(FIRST);
    expect(read.mock.calls).toEqual([[ANY]]);
  });

  test("a read that started before the time is not: it reads again, and the new read is the one kept", async () => {
    const { advance, book, clock, read } = setup([FIRST, SECOND]);

    await book.current();
    advance(1);

    await expect(book.since(clock.now)).resolves.toBe(SECOND);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
    await expect(book.current()).resolves.toBe(SECOND);
  });

  test("joins a read that started at or after the time and is still running", async () => {
    const running = deferredRead();
    const { book, clock, read } = setup([running.answer]);
    const arrived = clock.now;

    const first = book.current();
    const fresh = book.since(arrived);
    running.settle(FIRST);

    await expect(Promise.all([first, fresh])).resolves.toEqual([FIRST, FIRST]);
    expect(read.mock.calls).toEqual([[ANY]]);
  });

  test("does not join a running read that started before the time, and an older read finishing last does not replace the newer", async () => {
    const older = deferredRead();
    const { advance, book, clock, read } = setup([older.answer, SECOND]);

    const stale = book.current();
    advance(1);
    await expect(book.since(clock.now)).resolves.toBe(SECOND);
    older.settle(FIRST);

    await expect(stale).resolves.toBe(FIRST);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
    await expect(book.current()).resolves.toBe(SECOND);
  });

  test("an older read failing after a newer one succeeded leaves the newer one kept", async () => {
    const older = deferredRead();
    const outage = new Error("connection reset");
    const { advance, book, clock, read, report } = setup([
      older.answer,
      SECOND,
    ]);

    const stale = book.current();
    advance(1);
    await expect(book.since(clock.now)).resolves.toBe(SECOND);
    advance(1);
    older.fail(outage);

    await expect(stale).resolves.toBeNull();
    expect(report).toHaveBeenCalledExactlyOnceWith(outage);
    // The newer read is still trusted for its window: no read, no null.
    await expect(book.current()).resolves.toBe(SECOND);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
  });

  test("a request after the newer read ended starts its own, while the older one still runs", async () => {
    const older = deferredRead();
    const { advance, book, clock, read } = setup([older.answer, SECOND, FIRST]);

    const stale = book.current();
    advance(1);
    await book.since(clock.now);
    advance(1);
    // The older read is still running, but it started before this request.
    await expect(book.since(clock.now)).resolves.toBe(FIRST);
    older.settle(SECOND);
    await stale;

    expect(read.mock.calls).toEqual([[ANY], [FRESH], [FRESH]]);
  });
});

describe("createStoreAddressBook: the region's copy", () => {
  test("is trusted for the window from when it was asked for, however old it is", async () => {
    const { advance, book, read } = setup([FIRST, SECOND], { hasCopy: true });

    await expect(book.current()).resolves.toBe(FIRST);
    advance(TTL - 1);
    await expect(book.current()).resolves.toBe(FIRST);
    expect(read.mock.calls).toEqual([[ANY]]);

    advance(1);
    await expect(book.current()).resolves.toBe(SECOND);
  });

  test("never answers since: a page made a moment ago is looked up in the database", async () => {
    const { book, clock, read } = setup([FIRST, SECOND], { hasCopy: true });
    const arrived = clock.now;
    await book.current();

    await expect(book.since(arrived)).resolves.toBe(SECOND);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
    // The newer answer is the one kept.
    await expect(book.current()).resolves.toBe(SECOND);
  });

  test("on its way when since asks, does not answer it either", async () => {
    const running = deferredRead();
    const { book, clock, read } = setup([running.answer, SECOND], {
      hasCopy: true,
    });

    const copied = book.current();
    const fresh = book.since(clock.now);
    running.settle(FIRST);

    await expect(Promise.all([copied, fresh])).resolves.toEqual([
      FIRST,
      SECOND,
    ]);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
  });

  test("requests that waited for it together share one read of the database", async () => {
    const running = deferredRead();
    const { book, clock, read } = setup([running.answer, SECOND], {
      hasCopy: true,
    });

    const copied = book.current();
    const waiting = Promise.all([book.since(clock.now), book.since(clock.now)]);
    running.settle(FIRST);

    await expect(waiting).resolves.toEqual([SECOND, SECOND]);
    await expect(copied).resolves.toBe(FIRST);
    expect(read.mock.calls).toEqual([[ANY], [FRESH]]);
  });
});

describe("the region's copy of the addresses", () => {
  /** A server's read while the region holds `stored`, as another wrote it. */
  async function setupCopy(stored: Partial<StoreAddresses>) {
    const [options] = kept;

    if (!options) {
      throw new Error("The addresses keep no copy in the region");
    }

    const actual = await vi.importActual<{
      createRegionCopy: typeof createRegionCopy;
    }>("./region-copy");
    const region: RuntimeCache = {
      delete: vi.fn<RuntimeCache["delete"]>(),
      expireTag: vi.fn<RuntimeCache["expireTag"]>(),
      get: async () =>
        await Promise.resolve(
          structuredClone({ askedAt: Date.now(), value: stored })
        ),
      set: vi.fn<RuntimeCache["set"]>(),
    };
    const database = vi.fn(async () => await Promise.resolve(FIRST));
    const regionCopy = actual.createRegionCopy({
      background: () => {},
      cache: () => region,
      now: () => Date.now(),
      report: vi.fn<(error: unknown) => void>(),
      schema: options.schema,
      tag: "store-addresses",
    });

    return {
      database,
      read: async () => await regionCopy.read("2026-12-04", database),
    };
  }

  test("written by the previous deployment, with no lists (FER-096), answers nothing: the database is asked", async () => {
    const { collections: _none, ...previous } = SECOND;
    const { database, read } = await setupCopy(previous);

    // Read as it is, every published list would look like no page at all.
    await expect(read()).resolves.toMatchObject({
      isCopy: false,
      value: FIRST,
    });
    expect(database).toHaveBeenCalledOnce();
  });

  test("keeps the published lists another server read, and the database is not asked", async () => {
    const addresses = { ...SECOND, collections: ["ojo-turco", "verano"] };
    const { database, read } = await setupCopy(addresses);

    await expect(read()).resolves.toMatchObject({
      isCopy: true,
      value: addresses,
    });
    expect(database).not.toHaveBeenCalled();
  });
});

describe("currentStoreAddresses and storeAddressesSince", () => {
  // One test: the book they read is the module's own, remembered across calls.
  test("read the store's addresses through the service, under a server-side limit, and trust them for the window", async () => {
    // 22:00 on the 25th in Montevideo, already the 26th in UTC.
    vi.setSystemTime(new Date("2026-11-26T01:00:00.000Z"));
    const database = db as unknown as MockDatabase;
    const tx = createMockDatabase();
    database.$.transaction.mockImplementation(async (callback: unknown) =>
      typeof callback === "function" ? await callback(tx) : undefined
    );
    const outage = new Error("connection refused");
    tx.query.store.findFirst
      .mockRejectedValueOnce(outage)
      .mockResolvedValueOnce({ categories: [], homePageId: null, id: 7 });
    // The published lists, then the promotions of the day.
    tx.$["select.where"]
      .mockResolvedValueOnce([{ slug: "ojo-turco" }])
      .mockResolvedValueOnce([{ slug: "combo" }]);

    await expect(currentStoreAddresses()).resolves.toBeNull();
    expect(captureExceptionWithScope).toHaveBeenCalledExactlyOnceWith(outage, {
      action: "Storefront.read_addresses",
    });

    await expect(storeAddressesSince(Date.now() + 1)).resolves.toEqual({
      categories: [],
      collections: ["ojo-turco"],
      pages: [],
      promotions: ["combo"],
    });
    // Under the store's day, so tomorrow's promotions are another copy; the
    // second answer had to be as new as its request, so it skipped the copy.
    expect(copy.read).toHaveBeenCalledExactlyOnceWith(
      "2026-11-25",
      expect.any(Function)
    );
    expect(copy.refresh).toHaveBeenCalledExactlyOnceWith(
      "2026-11-25",
      expect.any(Function)
    );
    // The promotions that run on the store's day, not UTC's.
    expect(renderQuery(tx.$["select.where"].mock.calls[1]?.[0]).params).toEqual(
      [7, true, "2026-11-25", "2026-11-25"]
    );
    expect(database.$.transaction.mock.calls).toEqual([
      [expect.any(Function)],
      [expect.any(Function)],
    ]);
    expect(
      tx.$.execute.mock.calls.map(([query]) => renderQuery(query))
    ).toEqual(
      Array.from({ length: 2 }, () => ({
        params: ["4000"],
        sql: "select set_config('statement_timeout', $1, true)",
      }))
    );
    expect(database.query.store.findFirst).not.toHaveBeenCalled();
    // A page let through can be a few seconds behind the admin; the
    // server gives up before the proxy does.
    expect([
      ADDRESSES_TTL_MS,
      ADDRESSES_TIMEOUT_MS,
      ADDRESSES_STATEMENT_TIMEOUT_MS,
    ]).toEqual([5000, 5000, 4000]);
  });

  test("a window's read finds the last one's connection still open while traffic is steady", () => {
    // A request reaching the proxy at least this often: the pool closes an
    // idle connection only after the next window's read has taken it, so
    // steady traffic opens no new connection per window (FER-100).
    const STEADY_GAP_MS = 2000;

    expect(IDLE_TIMEOUT_MS - ADDRESSES_TTL_MS).toBeGreaterThanOrEqual(
      STEADY_GAP_MS
    );
  });
});
