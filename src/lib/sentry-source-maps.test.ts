import { describe, expect, test } from "vitest";

import { uploadsSourceMaps } from "./sentry-source-maps";

const TOKEN = "sntrys_synthetic";

describe("uploadsSourceMaps", () => {
  test.each([
    [
      "a production build with a token",
      true,
      { SENTRY_AUTH_TOKEN: TOKEN, VERCEL_ENV: "production" },
    ],
    [
      "a qa or preview build",
      false,
      { SENTRY_AUTH_TOKEN: TOKEN, VERCEL_ENV: "preview" },
    ],
    ["a local or CI build", false, { SENTRY_AUTH_TOKEN: TOKEN }],
    ["a production build without a token", false, { VERCEL_ENV: "production" }],
    [
      "a production build with an empty token",
      false,
      { SENTRY_AUTH_TOKEN: "", VERCEL_ENV: "production" },
    ],
  ])("%s uploads: %s", (_case, uploads, env) => {
    expect(uploadsSourceMaps(env)).toBe(uploads);
  });
});
