import { getCache, type RuntimeCache, waitUntil } from "@vercel/functions";
import { z } from "zod";

import { captureExceptionWithScope } from "@/lib/sentry";
import { within } from "@/lib/utils/within";

/**
 * How long a read waits for the region's copy before it goes to the database
 * instead: the copy answers in a few milliseconds or is not worth waiting for.
 */
export const COPY_WAIT_MS = 300;

/**
 * Past this age a copy still answers, and is read again behind the answer: how
 * long a write whose `forget` was lost can stay unseen while requests come.
 */
export const COPY_REFRESH_MS = 300_000;

/**
 * Past this age a copy answers nothing. Long, so the first visitor after a
 * quiet hour does not wait either: that one answer may be old, if a `forget`
 * was lost, and the read behind it makes the next one right.
 */
export const COPY_LIFE_MS = 3_600_000;

/**
 * When `forget` drops the copies again. A read that started before the write
 * can put the old value back after the first drop; one that would take longer
 * than this is never kept, so the second drop covers every such read.
 */
export const COPY_SETTLE_MS = 3000;

/**
 * How long a server waits before it starts another renewal: one that fails or
 * hangs is not tried again behind every answer of an outage.
 */
export const COPY_RETRY_MS = 30_000;

/** How long each piece of work behind a response may keep the server up. */
export const COPY_WORK_MS = 10_000;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** What a read answers with: the region's copy, or the database just now. */
export interface Answer<T> {
  isCopy: boolean;
  value: T;
}

/** A value as it is kept: with when the read that made it started. */
interface Dated<T> {
  askedAt: number;
  value: T;
}

interface RegionCopyOptions<T> {
  /** Keeps the server up past the response until `work` is done. */
  background: (work: Promise<void>) => void;
  /** The region's cache, `null` where there is none. */
  cache: () => RuntimeCache | null;
  now: () => number;
  report: (error: unknown) => void;
  /** What a copy looks like: another deployment may have written it. */
  schema: z.ZodType<T>;
  /** What `forget` expires every copy by, in every region. */
  tag: string;
}

/**
 * What one server of a region read from the database, kept for the region's
 * other servers (Vercel's Runtime Cache), so a page request in São Paulo does
 * not wait for Virginia (FER-102). A copy is as old as the read that made it.
 * Without a cache, or when it fails or is slow, every read is the database's.
 */
export function createRegionCopy<T>({
  background,
  cache,
  now,
  report,
  schema,
  tag,
}: RegionCopyOptions<T>) {
  const kept = z.object({ askedAt: z.number(), value: schema });
  let renewedAt = Number.NEGATIVE_INFINITY;

  /**
   * Work no request waits for. A failure costs a read, never an answer, and
   * nothing here outlives `COPY_WORK_MS`.
   */
  async function settle(work: () => Promise<void>): Promise<void> {
    try {
      await within(work(), COPY_WORK_MS, "Work on the region's copy");
    } catch (error) {
      report(error);
    }
  }

  async function ask(read: () => Promise<T>): Promise<Dated<T>> {
    const askedAt = now();

    return { askedAt, value: await read() };
  }

  async function find(
    region: RuntimeCache,
    key: string
  ): Promise<Dated<T> | null> {
    try {
      const found = kept.safeParse(
        await within(region.get(key), COPY_WAIT_MS, "The region's copy")
      );

      return found.success && now() - found.data.askedAt < COPY_LIFE_MS
        ? found.data
        : null;
    } catch (error) {
      report(error);

      return null;
    }
  }

  async function keep(
    region: RuntimeCache,
    key: string,
    fresh: Dated<T>
  ): Promise<void> {
    const isLate = () => now() - fresh.askedAt >= COPY_SETTLE_MS;

    if (isLate()) {
      return;
    }

    try {
      await region.set(key, fresh, { tags: [tag], ttl: COPY_LIFE_MS / 1000 });
    } finally {
      // Too late for the second drop of a write it may be older than. One that
      // says it failed may have been kept all the same.
      if (isLate()) {
        await region.delete(key);
      }
    }
  }

  /** One drop now and one at `COPY_SETTLE_MS`, whatever the first comes to. */
  async function dropTwice(region: RuntimeCache): Promise<void> {
    await Promise.all(
      [0, COPY_SETTLE_MS].map(async (ms) => {
        await sleep(ms);
        await settle(async () => {
          await region.expireTag(tag);
        });
      })
    );
  }

  /** What `read` answers now, kept under `key` for the next request. */
  async function refresh(
    key: string,
    read: () => Promise<T>
  ): Promise<Answer<T>> {
    const region = cache();
    const fresh = await ask(read);

    if (region !== null) {
      background(
        settle(async () => {
          await keep(region, key, fresh);
        })
      );
    }

    return { isCopy: false, value: fresh.value };
  }

  return {
    /** The region's copy under `key`, else what `read` answers. */
    async read(key: string, read: () => Promise<T>): Promise<Answer<T>> {
      const region = cache();
      const copy = region && (await find(region, key));

      if (!copy) {
        return await refresh(key, read);
      }

      const isOld = now() - copy.askedAt >= COPY_REFRESH_MS;

      if (isOld && now() - renewedAt >= COPY_RETRY_MS) {
        renewedAt = now();
        background(
          settle(async () => {
            await keep(region, key, await ask(read));
          })
        );
      }

      return { isCopy: true, value: copy.value };
    },

    refresh,

    /**
     * Drops every copy in every region, after a write that changes what they
     * say. The write does not wait for it.
     */
    forget(): void {
      const region = cache();

      if (region !== null) {
        background(dropTwice(region));
      }
    },
  };
}

/** Where Vercel hands a request what its platform offers. */
const REQUEST_CONTEXT: unique symbol = Symbol.for("@vercel/request-context");

type GlobalWithRequestContext = typeof globalThis & {
  [REQUEST_CONTEXT]?: { get?: () => { cache?: RuntimeCache } | undefined };
};

const globalForRequest: GlobalWithRequestContext = globalThis;

/**
 * Every preview shares one cache with qa, and each has a database of its own:
 * the branch keeps their copies apart. In hex, since a tag travels both in a
 * header and in an address, where a comma, a slash or a `%` would not survive.
 */
function branch(): string {
  return Buffer.from(process.env.VERCEL_GIT_COMMIT_REF ?? "").toString("hex");
}

/**
 * The region's cache, `null` off Vercel. `getCache()` would answer there with
 * one in this server's memory, which no other server's `forget` reaches.
 */
function regionCache(namespace: string): RuntimeCache | null {
  return globalForRequest[REQUEST_CONTEXT]?.get?.()?.cache
    ? getCache({ namespace })
    : null;
}

/**
 * The region's copies of `name`, as the server keeps them. `action` files
 * what fails (`Domain.snake_action`).
 */
export function regionCopyOf<T>({
  action,
  name,
  schema,
}: {
  action: string;
  name: string;
  schema: z.ZodType<T>;
}) {
  const scope = `${name}:${branch()}`;

  return createRegionCopy({
    background: waitUntil,
    cache: () => regionCache(scope),
    now: () => Date.now(),
    report: (error) => {
      captureExceptionWithScope(error, { action });
    },
    schema,
    tag: scope,
  });
}
