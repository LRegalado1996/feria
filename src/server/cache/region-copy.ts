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

/** A read slower than this answers its request and is not kept. */
export const COPY_KEEP_WITHIN_MS = 3000;

/**
 * When `forget` runs a second time. A read that started before the write can
 * be kept after the first one, with what was there before; by now every such
 * read is kept already or never will be.
 */
export const COPY_SETTLE_MS = COPY_KEEP_WITHIN_MS + 1000;

/** How long work behind a response may keep the server up, `forget` included. */
export const COPY_WORK_MS = 10_000;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** A value, and when the read that made it started. */
export interface Dated<T> {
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
  let refreshing = false;

  async function ask(read: () => Promise<T>): Promise<Dated<T>> {
    const askedAt = now();

    return { askedAt, value: await read() };
  }

  async function keep(
    region: RuntimeCache,
    key: string,
    fresh: Dated<T>
  ): Promise<void> {
    if (now() - fresh.askedAt <= COPY_KEEP_WITHIN_MS) {
      await region.set(key, fresh, { tags: [tag], ttl: COPY_LIFE_MS / 1000 });
    }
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

  /** Work no request waits for: a failure costs a read, never an answer. */
  async function settle(work: Promise<void>): Promise<void> {
    try {
      await within(work, COPY_WORK_MS, "Work on the region's copy");
    } catch (error) {
      report(error);
    }
  }

  async function refreshBehind(
    region: RuntimeCache,
    key: string,
    read: () => Promise<T>
  ): Promise<void> {
    refreshing = true;

    try {
      await keep(region, key, await ask(read));
    } finally {
      refreshing = false;
    }
  }

  async function expire(region: RuntimeCache): Promise<void> {
    await region.expireTag(tag);
    await sleep(COPY_SETTLE_MS);
    await region.expireTag(tag);
  }

  /** What `read` answers now, kept under `key` for the next request. */
  async function refresh(
    key: string,
    read: () => Promise<T>
  ): Promise<Dated<T>> {
    const region = cache();
    const fresh = await ask(read);

    if (region !== null) {
      background(settle(keep(region, key, fresh)));
    }

    return fresh;
  }

  return {
    /** The region's copy under `key`, else what `read` answers. */
    async read(key: string, read: () => Promise<T>): Promise<Dated<T>> {
      const region = cache();
      const copy = region && (await find(region, key));

      if (!copy) {
        return await refresh(key, read);
      }

      if (now() - copy.askedAt >= COPY_REFRESH_MS && !refreshing) {
        background(settle(refreshBehind(region, key, read)));
      }

      return copy;
    },

    refresh,

    /**
     * Drops every copy in every region, after a write that changes what they
     * say. The write does not wait for it.
     */
    forget(): void {
      const region = cache();

      if (region !== null) {
        background(settle(expire(region)));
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
 * the branch keeps their copies apart.
 */
function branch(): string {
  return (process.env.VERCEL_GIT_COMMIT_REF ?? "").replaceAll(/[^\w-]/gu, "-");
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
