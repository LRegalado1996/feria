import { describe, expect, test, vi } from "vitest";

import { db } from "@/server/db";
import {
  CONNECT_RETRY,
  CONNECT_TIMEOUT_MS,
  IDLE_TIMEOUT_MS,
} from "@/server/db/connect-retry";
import { createMockDatabase, type MockDatabase } from "@/server/test/context";
import { renderQuery } from "@/server/test/render-sql";

import {
  createStorefrontSwitch,
  forgetStorefrontSwitch,
  isStorefrontClosed,
  SWITCH_OUTAGE_MS,
  SWITCH_STATEMENT_TIMEOUT_MS,
  SWITCH_TIMEOUT_MS,
  SWITCH_TTL_MS,
} from "./storefront-switch";

const { captureExceptionWithScope } = vi.hoisted(() => ({
  captureExceptionWithScope: vi.fn<
    (error: unknown, scope: { action: string }) => string | null
  >(() => null),
}));

vi.mock("@/lib/sentry", () => ({ captureExceptionWithScope }));

// The region's copy is `region-copy.test.ts`'s: here, that the switch is read
// through it and dropped from it. It goes to the database, as off Vercel.
const { copy } = vi.hoisted(() => ({
  copy: {
    forget: vi.fn<() => void>(),
    read: vi.fn(async (_key: string, read: () => Promise<unknown>) => ({
      isCopy: false,
      value: await read(),
    })),
  },
}));

vi.mock("./region-copy", () => ({ regionCopyOf: () => copy }));

const TTL = 5000;
const TIMEOUT = 2000;
const OUTAGE_WINDOW = 8000;

/** A read that answers `published` after `ms` on the test's clock. */
interface SlowAnswer {
  ms: number;
  published: boolean;
}

/**
 * The module's own switch over `@/server/db`, the passive double for every
 * unit test (setup-common), at `2026-11-18T12:00:00Z`. Its transaction
 * hands out a handle of its own (`tx`), so what ran inside the limited
 * transaction shows apart from what ran on the root client; that handle's
 * first read fails with `outage`, its second answers `published: false`
 * (the coming-soon page is off). `at` moves the clock.
 */
function setupModuleSwitch() {
  vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
  const database = db as unknown as MockDatabase;
  const tx = createMockDatabase();
  database.$.transaction.mockImplementation(async (callback: unknown) =>
    typeof callback === "function" ? await callback(tx) : undefined
  );
  const outage = new Error("connection refused");
  tx.$["select.limit"]
    .mockRejectedValueOnce(outage)
    .mockResolvedValueOnce([{ published: false }]);

  return {
    at: (iso: string) => {
      vi.setSystemTime(new Date(iso));
    },
    database,
    outage,
    tx,
  };
}

/**
 * A switch over a database double: `answers` are what each read returns in
 * turn (`true` published, an `Error` thrown, `"hang"` never settling, or a
 * slow answer that moves the clock before it returns), on a clock the test
 * moves; `fakeTimers` also puts the time limit's timer on the test's clock.
 */
function setup(
  answers: (boolean | Error | SlowAnswer | "hang")[],
  { fakeTimers = false }: { fakeTimers?: boolean } = {}
) {
  if (fakeTimers) {
    vi.useFakeTimers();
  }

  const clock = { now: 1_000_000 };
  const queue = [...answers];
  const read = vi.fn(async (): Promise<boolean> => {
    const answer = queue.shift();

    if (answer === "hang") {
      return await new Promise<boolean>(() => {});
    }

    if (answer instanceof Error) {
      throw answer;
    }

    if (answer === undefined) {
      throw new Error("read more often than the test expected");
    }

    if (typeof answer === "object") {
      clock.now += answer.ms;

      return answer.published;
    }

    return answer;
  });
  const report = vi.fn<(error: unknown) => void>();
  const storefront = createStorefrontSwitch({
    now: () => clock.now,
    outageMs: OUTAGE_WINDOW,
    read,
    report,
    timeoutMs: TIMEOUT,
    ttlMs: TTL,
  });

  return {
    advance: (ms: number) => {
      clock.now += ms;
    },
    read,
    report,
    storefront,
  };
}

describe("createStorefrontSwitch", () => {
  test.each([
    [true, true],
    [false, false],
  ])("published %s reads as closed %s", async (published, closed) => {
    const { storefront } = setup([published]);

    await expect(storefront.isClosed()).resolves.toBe(closed);
  });

  test("trusts what it read for the window, and reads again once it has passed", async () => {
    const { advance, read, storefront } = setup([true, false]);

    await expect(storefront.isClosed()).resolves.toBe(true);
    advance(TTL - 1);
    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(read.mock.calls).toEqual([[]]);

    advance(1);
    await expect(storefront.isClosed()).resolves.toBe(false);
    expect(read.mock.calls).toEqual([[], []]);
  });

  test("a slow answer is trusted for what is left of the window it was asked in, not a window past it", async () => {
    const SLOW = 4000;
    const { advance, read, storefront } = setup([
      { ms: SLOW, published: true },
      false,
    ]);

    await expect(storefront.isClosed()).resolves.toBe(true);
    advance(TTL - SLOW - 1);
    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(read.mock.calls).toEqual([[]]);

    advance(1);
    await expect(storefront.isClosed()).resolves.toBe(false);
    expect(read.mock.calls).toEqual([[], []]);
  });

  test("a slow failure keeps the store closed for a whole window from when it failed", async () => {
    const SLOW = 4000;
    const outage = new Error("connection refused");
    const { advance, read, report, storefront } = setup([false]);
    read.mockImplementationOnce(async () => {
      advance(SLOW);
      return await Promise.reject(outage);
    });

    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(report).toHaveBeenCalledExactlyOnceWith(outage);
    advance(OUTAGE_WINDOW - 1);
    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(read.mock.calls).toEqual([[]]);

    advance(1);
    await expect(storefront.isClosed()).resolves.toBe(false);
    expect(read.mock.calls).toEqual([[], []]);
  });

  test("requests that arrive together share one read", async () => {
    const { read, storefront } = setup([false]);

    await expect(
      Promise.all([storefront.isClosed(), storefront.isClosed()])
    ).resolves.toEqual([false, false]);
    expect(read.mock.calls).toEqual([[]]);
  });

  test("fails closed: a read that throws is reported, and the store is closed for the window", async () => {
    const outage = new Error("connection refused");
    const { advance, read, report, storefront } = setup([outage, false]);

    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(report).toHaveBeenCalledExactlyOnceWith(outage);

    // The outage costs one read per window, not one per request.
    advance(OUTAGE_WINDOW - 1);
    await expect(storefront.isClosed()).resolves.toBe(true);
    expect(read.mock.calls).toEqual([[]]);

    advance(1);
    await expect(storefront.isClosed()).resolves.toBe(false);
  });

  test("fails closed when the database does not answer in time", async () => {
    const { report, storefront } = setup(["hang"], { fakeTimers: true });

    const closed = storefront.isClosed();
    await vi.advanceTimersByTimeAsync(TIMEOUT - 1);
    expect(report).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(closed).resolves.toBe(true);
    expect(report).toHaveBeenCalledExactlyOnceWith(
      new Error(`The storefront switch took over ${TIMEOUT} ms`)
    );
  });
});

describe("isStorefrontClosed", () => {
  // One test: the switch it reads is the module's own, remembered across calls.
  test("reads the switch's one column through the service, failing closed with a report, then trusting the next answer for its window", async () => {
    const { at, database, outage, tx } = setupModuleSwitch();

    await expect(isStorefrontClosed()).resolves.toBe(true);
    expect(captureExceptionWithScope).toHaveBeenCalledExactlyOnceWith(outage, {
      action: "ComingSoon.read_switch",
    });

    at("2026-11-18T12:00:05.000Z");
    await expect(isStorefrontClosed()).resolves.toBe(false);
    // Each read runs in its own transaction, under a server-side limit set
    // before it, so Postgres cancels a stalled one and frees its connection.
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
    expect(tx.$["select.limit"].mock.calls).toEqual([[1], [1]]);
    // Through the region's copy, which spares it most of these reads.
    expect(copy.read.mock.calls).toEqual([
      ["published", expect.any(Function)],
      ["published", expect.any(Function)],
    ]);
    expect(database.$.execute).not.toHaveBeenCalled();
    expect(database.$["select.limit"]).not.toHaveBeenCalled();
    // Short enough for a flip to show in seconds; long enough to spare the
    // database a read per page. The server gives up before the proxy does.
    expect([
      SWITCH_TTL_MS,
      SWITCH_OUTAGE_MS,
      SWITCH_TIMEOUT_MS,
      SWITCH_STATEMENT_TIMEOUT_MS,
    ]).toEqual([2000, 5000, 7000, 4000]);
  });

  test("past one hung connection attempt, leaves the retry and the read their time", () => {
    // What a second attempt and the read's four round trips may take from
    // the proxy's region, the farthest from the database, with room to spare.
    const RETRY_AND_READ_MS = 3500;
    // A first attempt that hangs to its limit, and the longest backoff
    // before the second (`backoffMs`: at most the base delay).
    const lost = CONNECT_TIMEOUT_MS + CONNECT_RETRY.baseDelayMs;

    expect(SWITCH_TIMEOUT_MS - lost).toBeGreaterThanOrEqual(RETRY_AND_READ_MS);
  });

  test("a window's read finds the last one's connection still open while traffic is steady", () => {
    // A request reaching the proxy at least this often: the pool closes an
    // idle connection only after the next window's read has taken it, so
    // steady traffic opens no new connection per window (FER-100).
    const STEADY_GAP_MS = 2000;

    expect(IDLE_TIMEOUT_MS - SWITCH_TTL_MS).toBeGreaterThanOrEqual(
      STEADY_GAP_MS
    );
  });
});

describe("forgetStorefrontSwitch", () => {
  test("drops the region's copy, so a flip is read again everywhere", () => {
    forgetStorefrontSwitch();

    expect(copy.forget).toHaveBeenCalledExactlyOnceWith();
  });
});
