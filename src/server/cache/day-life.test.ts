import { describe, expect, test } from "vitest";

import { dayLife } from "./day-life";

describe("dayLife", () => {
  test.each([
    // 15:00 in Montevideo: nine hours to midnight, so an hour.
    ["2026-12-05T18:00:00.000Z", 3600],
    // 23:00: an hour to midnight, still an hour.
    ["2026-12-06T02:00:00.000Z", 3600],
    // 23:00 and a second: one second short of an hour.
    ["2026-12-06T02:00:01.000Z", 3599],
    // 23:59: a minute, so the entry is stale once the day turns.
    ["2026-12-06T02:59:00.000Z", 60],
  ])("read at %s, stays fresh %i seconds and expires in a day", (at, fresh) => {
    expect(dayLife(new Date(at))).toEqual({
      expire: 86_400,
      revalidate: fresh,
    });
  });
});
