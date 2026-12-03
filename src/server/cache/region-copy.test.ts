import type { RuntimeCache } from "@vercel/functions";
import { afterEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import {
  COPY_LIFE_MS,
  COPY_REFRESH_MS,
  COPY_RETRY_MS,
  COPY_SETTLE_MS,
  COPY_WAIT_MS,
  COPY_WORK_MS,
  createRegionCopy,
  regionCopyOf,
} from "./region-copy";

const { captureExceptionWithScope } = vi.hoisted(() => ({
  captureExceptionWithScope: vi.fn<
    (error: unknown, scope: { action: string }) => string | null
  >(() => null),
}));

vi.mock("@/lib/sentry", () => ({ captureExceptionWithScope }));

const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");
const NOON = new Date("2026-12-05T12:00:00.000Z");
const KEY = "published";
const TAG = "storefront-switch";
const OUTAGE = new Error("cache unavailable");

/** A cache or a database that never answers. */
async function hang(): Promise<never> {
  return await new Promise<never>(() => {});
}

async function pass(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, REQUEST_CONTEXT);
  vi.unstubAllEnvs();
});

/** A region's cache as Vercel's answers: entries by key, dropped by tag. */
function makeRegion() {
  const entries = new Map<string, { tags: string[]; value: unknown }>();
  const region = {
    delete: vi.fn<RuntimeCache["delete"]>(async (key) => {
      await Promise.resolve();
      entries.delete(key);
    }),
    expireTag: vi.fn<RuntimeCache["expireTag"]>(async (tag) => {
      await Promise.resolve();

      for (const [key, entry] of entries) {
        if (entry.tags.some((one) => [tag].flat().includes(one))) {
          entries.delete(key);
        }
      }
    }),
    get: vi.fn<RuntimeCache["get"]>(
      async (key) => await Promise.resolve(entries.get(key)?.value ?? null)
    ),
    set: vi.fn<RuntimeCache["set"]>(async (key, value, options) => {
      await Promise.resolve();
      entries.set(key, { tags: options?.tags ?? [], value });
    }),
  };

  return { entries, region };
}

/**
 * Two servers of one region, at noon, on a clock the test moves. `settle`
 * waits for what they left running behind their answers.
 */
function setup({ hasCache = true }: { hasCache?: boolean } = {}) {
  vi.useFakeTimers({ now: NOON });
  const { entries, region } = makeRegion();
  const behind: Promise<void>[] = [];
  const report = vi.fn<(error: unknown) => void>();
  const server = () =>
    createRegionCopy({
      background: (work) => {
        behind.push(work);
      },
      cache: () => (hasCache ? region : null),
      now: () => Date.now(),
      report,
      schema: z.boolean(),
      tag: TAG,
    });

  return {
    advance: async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
    },
    behind,
    entries,
    here: server(),
    /** A database that answers each of `values` in turn, after `ms`. */
    makeRead: (values: boolean[], ms = 0) =>
      vi.fn(async () => {
        const value = values.shift();

        if (value === undefined) {
          throw new Error("read more often than the test expected");
        }

        if (ms > 0) {
          await pass(ms);
        }

        return value;
      }),
    region,
    report,
    settle: async () => {
      await Promise.all(behind.splice(0));
    },
    there: server(),
  };
}

describe("createRegionCopy: read", () => {
  test("what one server read answers the next one, which does not ask the database", async () => {
    const { here, makeRead, region, settle, there } = setup();
    const read = makeRead([true]);

    await expect(here.read(KEY, read)).resolves.toEqual({
      isCopy: false,
      value: true,
    });
    await settle();

    await expect(there.read(KEY, read)).resolves.toEqual({
      isCopy: true,
      value: true,
    });
    expect(read.mock.calls).toEqual([[]]);
    expect(region.set).toHaveBeenCalledExactlyOnceWith(
      KEY,
      { askedAt: NOON.getTime(), value: true },
      { tags: [TAG], ttl: 3600 }
    );
  });

  test("another key is another copy", async () => {
    const { here, makeRead, settle } = setup();
    const read = makeRead([true, false]);

    await here.read("2026-12-05", read);
    await settle();

    await expect(here.read("2026-12-06", read)).resolves.toMatchObject({
      value: false,
    });
  });

  test("without a cache every read is the database's, and nothing is left running", async () => {
    const { behind, here, makeRead } = setup({ hasCache: false });
    const read = makeRead([true, false]);

    await expect(here.read(KEY, read)).resolves.toMatchObject({ value: true });
    await expect(here.read(KEY, read)).resolves.toMatchObject({ value: false });
    expect(behind).toEqual([]);
  });

  test("a copy answers until it is an hour old", async () => {
    const { advance, here, makeRead, region, settle, there } = setup();
    const read = makeRead([true, false]);
    await here.read(KEY, read);
    await settle();
    // The cache still has it: the copy's own age decides.
    region.set.mockResolvedValue();

    await advance(COPY_LIFE_MS - 1);
    await expect(there.read(KEY, read)).resolves.toMatchObject({
      isCopy: true,
      value: true,
    });
    await settle();
    await advance(1);

    await expect(there.read(KEY, makeRead([false]))).resolves.toMatchObject({
      isCopy: false,
      value: false,
    });
  });

  test("from five minutes old it still answers, and one read behind the answers renews it", async () => {
    const { advance, here, makeRead, settle } = setup();
    const read = makeRead([true, false]);
    await here.read(KEY, read);
    await settle();

    await advance(COPY_REFRESH_MS - 1);
    await here.read(KEY, read);
    expect(read.mock.calls).toEqual([[]]);

    await advance(1);
    await expect(
      Promise.all([here.read(KEY, read), here.read(KEY, read)])
    ).resolves.toEqual([
      { isCopy: true, value: true },
      { isCopy: true, value: true },
    ]);
    expect(read.mock.calls).toEqual([[], []]);
    await settle();

    await expect(here.read(KEY, read)).resolves.toEqual({
      isCopy: true,
      value: false,
    });
    expect(read.mock.calls).toEqual([[], []]);
  });

  test.each([
    [
      "fails",
      async () => await Promise.reject(new Error("connection refused")),
      "connection refused",
    ],
    ["hangs", hang, `Work on the region's copy took over ${COPY_WORK_MS} ms`],
  ])(
    "a renewal that %s is reported, and tried again after 30 seconds, not behind every answer",
    async (_how, stuck, message) => {
      const { advance, here, makeRead, report, settle } = setup();
      await here.read(KEY, makeRead([true]));
      await settle();
      await advance(COPY_REFRESH_MS);

      await expect(here.read(KEY, stuck)).resolves.toMatchObject({
        value: true,
      });
      await advance(COPY_RETRY_MS - 1);
      expect(report).toHaveBeenCalledExactlyOnceWith(new Error(message));
      const read = makeRead([false]);
      await here.read(KEY, read);
      expect(read).not.toHaveBeenCalled();

      await advance(1);
      await here.read(KEY, read);
      expect(read.mock.calls).toEqual([[]]);
    }
  );

  test("a copy another deployment wrote in another shape is read again", async () => {
    const { here, makeRead, region } = setup();
    region.get.mockResolvedValueOnce({
      askedAt: NOON.getTime(),
      value: "open",
    });

    await expect(here.read(KEY, makeRead([false]))).resolves.toMatchObject({
      value: false,
    });
  });

  test("a cache that fails is reported, and the database answers", async () => {
    const { here, makeRead, region, report } = setup();
    region.get.mockRejectedValueOnce(OUTAGE);

    await expect(here.read(KEY, makeRead([false]))).resolves.toMatchObject({
      value: false,
    });
    expect(report).toHaveBeenCalledExactlyOnceWith(OUTAGE);
  });

  test("a cache that hangs is waited for 300 ms, then the database answers", async () => {
    const { advance, here, makeRead, region, report } = setup();
    region.get.mockImplementationOnce(hang);
    const read = makeRead([false]);

    const answer = here.read(KEY, read);
    await advance(COPY_WAIT_MS - 1);
    expect(read).not.toHaveBeenCalled();
    await advance(1);

    await expect(answer).resolves.toMatchObject({ value: false });
    expect(report).toHaveBeenCalledExactlyOnceWith(
      new Error(`The region's copy took over ${COPY_WAIT_MS} ms`)
    );
  });

  test("a database that fails rejects the read: there is nothing to answer with", async () => {
    const { here } = setup();

    await expect(
      here.read(
        KEY,
        async () => await Promise.reject(new Error("connection refused"))
      )
    ).rejects.toThrow("connection refused");
  });
});

describe("createRegionCopy: refresh", () => {
  test("asks the database whatever the copy says, and its answer is the next copy", async () => {
    const { here, makeRead, settle, there } = setup();
    const read = makeRead([true, false]);
    await here.read(KEY, read);
    await settle();

    await expect(here.refresh(KEY, read)).resolves.toEqual({
      isCopy: false,
      value: false,
    });
    await settle();

    await expect(there.read(KEY, read)).resolves.toEqual({
      isCopy: true,
      value: false,
    });
    expect(read.mock.calls).toEqual([[], []]);
  });

  test("a copy that cannot be kept is reported, and the answer stands", async () => {
    const { here, makeRead, region, report, settle } = setup();
    region.set.mockRejectedValueOnce(OUTAGE);

    await expect(here.refresh(KEY, makeRead([true]))).resolves.toMatchObject({
      value: true,
    });
    await settle();
    expect(report).toHaveBeenCalledExactlyOnceWith(OUTAGE);
  });

  test.each([
    [COPY_SETTLE_MS - 1, [KEY]],
    [COPY_SETTLE_MS, []],
  ])("a read that took %i ms keeps %j", async (ms, keys) => {
    const { advance, here, makeRead, region, settle } = setup();

    const answer = here.refresh(KEY, makeRead([true], ms));
    await advance(ms);
    await expect(answer).resolves.toMatchObject({ value: true });
    await settle();

    expect(region.set.mock.calls.map(([key]) => key)).toEqual(keys);
  });

  test.each([
    [COPY_SETTLE_MS - 1, "kept", true],
    [COPY_SETTLE_MS, "kept", false],
    [COPY_SETTLE_MS, "kept all the same after failing", false],
  ])("a copy that took %i ms to be %s stays: %s", async (ms, how, stays) => {
    const { advance, entries, here, makeRead, region, settle } = setup();
    region.set.mockImplementationOnce(async (key, value) => {
      await pass(ms);
      entries.set(key, { tags: [TAG], value });

      if (how !== "kept") {
        throw OUTAGE;
      }
    });

    await here.refresh(KEY, makeRead([true]));
    await advance(ms);
    await settle();

    expect(entries.has(KEY)).toBe(stays);
  });

  test("work behind an answer holds the server ten seconds at most", async () => {
    const { advance, here, makeRead, region, report, settle } = setup();
    region.set.mockImplementationOnce(hang);

    await here.refresh(KEY, makeRead([true]));
    await advance(COPY_WORK_MS - 1);
    expect(report).not.toHaveBeenCalled();
    await advance(1);
    await settle();

    expect(report).toHaveBeenCalledExactlyOnceWith(
      new Error(`Work on the region's copy took over ${COPY_WORK_MS} ms`)
    );
  });
});

describe("createRegionCopy: forget", () => {
  test("the next request reads the database, whichever server it reaches", async () => {
    const { advance, here, makeRead, region, settle, there } = setup();
    const read = makeRead([true, false]);
    await here.read(KEY, read);
    await settle();

    there.forget();
    await advance(1);

    expect(region.expireTag).toHaveBeenCalledExactlyOnceWith(TAG);
    await expect(here.read(KEY, read)).resolves.toMatchObject({ value: false });
  });

  test("what a read started before the write keeps after it is dropped too", async () => {
    const { advance, here, makeRead, there } = setup();
    // The old value, on its way for as long as it may take and still be kept.
    const overtaken = here.read(KEY, makeRead([true], COPY_SETTLE_MS - 1));
    await advance(1);

    there.forget();
    await advance(COPY_SETTLE_MS - 2);
    await overtaken;
    await advance(0);
    await expect(there.read(KEY, makeRead([]))).resolves.toMatchObject({
      value: true,
    });

    await advance(COPY_SETTLE_MS);
    await expect(there.read(KEY, makeRead([false]))).resolves.toMatchObject({
      value: false,
    });
  });

  test.each([
    ["fails", async () => await Promise.reject(OUTAGE), "cache unavailable"],
    ["hangs", hang, `Work on the region's copy took over ${COPY_WORK_MS} ms`],
  ])(
    "a first drop that %s is reported, and the second one still drops the copy on time",
    async (_how, stuck, message) => {
      const { advance, entries, here, makeRead, region, report, settle } =
        setup();
      await here.read(KEY, makeRead([true]));
      await settle();
      region.expireTag.mockImplementationOnce(stuck);

      here.forget();
      await advance(COPY_SETTLE_MS - 1);
      expect(entries.has(KEY)).toBe(true);
      await advance(1);
      expect(entries.has(KEY)).toBe(false);

      await advance(COPY_WORK_MS);
      expect(report).toHaveBeenCalledExactlyOnceWith(new Error(message));
    }
  );

  test("does nothing without a cache", () => {
    const { behind, here } = setup({ hasCache: false });

    here.forget();

    expect(behind).toEqual([]);
  });
});

/**
 * The server's own copies of the switch, by the branch it was deployed from,
 * over one cache: answering a request on Vercel, or off it.
 */
function setupServer({ isOnVercel = true }: { isOnVercel?: boolean } = {}) {
  vi.setSystemTime(NOON);
  const { region } = makeRegion();
  const behind: Promise<unknown>[] = [];

  if (isOnVercel) {
    Reflect.set(globalThis, REQUEST_CONTEXT, {
      get: () => ({
        cache: region,
        waitUntil: (work: Promise<unknown>) => {
          behind.push(work);
        },
      }),
    });
  }

  return {
    copyOn: (branch: string) => {
      vi.stubEnv("VERCEL_GIT_COMMIT_REF", branch);

      return regionCopyOf({
        action: "ComingSoon.keep_switch",
        name: "storefront-switch",
        schema: z.boolean(),
      });
    },
    region,
    settle: async () => {
      await Promise.all(behind.splice(0));
    },
  };
}

describe("regionCopyOf", () => {
  test("keeps the copy in the request's region, past the response, under the branch", async () => {
    const { copyOn, region, settle } = setupServer();

    await copyOn("a/b,c").read(KEY, async () => await Promise.resolve(true));
    await settle();

    expect(region.set).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^storefront-switch:612f622c63\$/u),
      { askedAt: NOON.getTime(), value: true },
      { name: KEY, tags: ["storefront-switch:612f622c63"], ttl: 3600 }
    );
  });

  test("two branches' previews, on one cache, never answer for each other", async () => {
    const { copyOn, settle } = setupServer();
    await copyOn("fer/102").read(KEY, async () => await Promise.resolve(true));
    await settle();

    await expect(
      copyOn("fer-102").read(KEY, async () => await Promise.resolve(false))
    ).resolves.toMatchObject({ value: false });
  });

  test("off Vercel every read is the database's", async () => {
    const copy = setupServer({ isOnVercel: false }).copyOn("main");

    await expect(
      copy.read(KEY, async () => await Promise.resolve(true))
    ).resolves.toEqual({ isCopy: false, value: true });
    await expect(
      copy.read(KEY, async () => await Promise.resolve(false))
    ).resolves.toEqual({ isCopy: false, value: false });
  });

  test("reports what fails under its action", async () => {
    const { copyOn, region } = setupServer();
    region.get.mockRejectedValueOnce(OUTAGE);

    await copyOn("main").read(KEY, async () => await Promise.resolve(true));

    expect(captureExceptionWithScope).toHaveBeenCalledExactlyOnceWith(OUTAGE, {
      action: "ComingSoon.keep_switch",
    });
  });
});
