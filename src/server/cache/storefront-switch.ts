import { z } from "zod";

import { captureExceptionWithScope } from "@/lib/sentry";
import { within } from "@/lib/utils/within";
import { regionCopyOf } from "@/server/cache/region-copy";
import { db } from "@/server/db";
import { withStatementTimeout } from "@/server/db/statement-timeout";
import { isComingSoonPublished } from "@/server/services/coming-soon";

/**
 * How long one instance trusts the switch it read. Next runs no `"use cache"`
 * in the proxy and the proxy shares no memory with the functions that save,
 * so nothing can reach this: a busy instance asks once per window, not once
 * per page. It asks the region's copy (`region-copy.ts`), which a flip drops
 * everywhere (`forgetStorefrontSwitch`), and the database only when there is
 * none. With `COPY_SETTLE_MS`, it is how soon every instance sees a flip:
 * within this window, five seconds at the very most.
 */
export const SWITCH_TTL_MS = 2000;

/**
 * How long a page request waits for the switch before it gives up and
 * treats the store as closed. Past a first connection attempt that hangs to
 * its limit and the pool's backoff, it leaves close to four seconds for the
 * second attempt and the read: with a wait as short as one attempt, the
 * retry could never save a read, and a cold instance showed an open store as
 * closed. Two attempts that both hang still end here, closed and reported.
 *
 * A longer wait rarely makes an answer older: the wait is mostly for the
 * connection, and the answer is as old as its statement, which Postgres
 * cancels at `SWITCH_STATEMENT_TIMEOUT_MS`, inside the window. Only an
 * answer held up on its way back can reach the requests waiting for it
 * older than the window, and never older than this wait; it is not kept
 * (`until` counts from when it was asked), so the next request reads again.
 */
export const SWITCH_TIMEOUT_MS = 7000;

/**
 * How long Postgres runs the switch's query before it cancels it: under the
 * proxy's wait, so a stalled read hands its connection back before another
 * starts (one runs at a time), and a stall cannot fill the pool. It times the
 * statement alone, not the connection it waits for.
 */
export const SWITCH_STATEMENT_TIMEOUT_MS = 4000;

/**
 * How long a read that failed counts as closed: longer than a good one, so an
 * outage holds the fewest requests for `SWITCH_TIMEOUT_MS` each.
 */
export const SWITCH_OUTAGE_MS = 5000;

interface StorefrontSwitchOptions {
  now: () => number;
  /** How long a read that failed counts as closed. */
  outageMs: number;
  /** Whether the coming-soon page is published (the store closed). */
  read: () => Promise<boolean>;
  report: (error: unknown) => void;
  timeoutMs: number;
  ttlMs: number;
}

/**
 * The switch as the proxy reads it: remembered for `ttlMs`, one read at a
 * time however many requests arrive together. A value is as old as the read
 * that asked for it, so a slow answer is trusted for what is left of its
 * window, never a whole window past it. It fails closed: a read that throws
 * or outlasts `timeoutMs` is reported and answers "closed" for `outageMs`
 * from the failure, so an outage hides the store from the public instead of
 * opening it, and costs one wait per `outageMs` rather than one per request.
 */
export function createStorefrontSwitch({
  now,
  outageMs,
  read,
  report,
  timeoutMs,
  ttlMs,
}: StorefrontSwitchOptions) {
  let known: { closed: boolean; until: number } | null = null;
  let pending: Promise<boolean> | null = null;

  async function load(): Promise<{ closed: boolean; until: number }> {
    const askedAt = now();

    try {
      const closed = await within(read(), timeoutMs, "The storefront switch");

      return { closed, until: askedAt + ttlMs };
    } catch (error) {
      report(error);

      return { closed: true, until: now() + outageMs };
    }
  }

  async function refresh(): Promise<boolean> {
    known = await load();
    pending = null;

    return known.closed;
  }

  return {
    async isClosed(): Promise<boolean> {
      if (known && now() < known.until) {
        return known.closed;
      }

      pending ??= refresh();

      return await pending;
    },
  };
}

const switchCopy = regionCopyOf({
  action: "ComingSoon.keep_switch",
  name: "storefront-switch",
  schema: z.boolean(),
});

async function readSwitch(): Promise<boolean> {
  return await withStatementTimeout(
    db,
    SWITCH_STATEMENT_TIMEOUT_MS,
    async (tx) => await isComingSoonPublished(tx)
  );
}

const storefrontSwitch = createStorefrontSwitch({
  now: () => Date.now(),
  outageMs: SWITCH_OUTAGE_MS,
  read: async () => (await switchCopy.read("published", readSwitch)).value,
  report: (error) => {
    captureExceptionWithScope(error, {
      action: "ComingSoon.read_switch",
    });
  },
  timeoutMs: SWITCH_TIMEOUT_MS,
  ttlMs: SWITCH_TTL_MS,
});

/**
 * Whether the public sees only the coming-soon page (FER-034): its switch,
 * read for the proxy. While the database cannot say, the region's copy does,
 * so an outage leaves the store as it was; without one, it is closed.
 */
export async function isStorefrontClosed(): Promise<boolean> {
  return await storefrontSwitch.isClosed();
}

/** Has every region read the switch again, after a flip. */
export function forgetStorefrontSwitch(): void {
  switchCopy.forget();
}
