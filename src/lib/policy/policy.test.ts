import { describe, expect, test } from "vitest";

import {
  DELIVERY_REGION,
  deliversFree,
  EXCHANGE_WINDOW_DAYS,
  FREE_DELIVERY_FROM_AMOUNT,
  POLICY_COUNTRY,
  policyValues,
  TERMS_UPDATED_ON,
} from "./policy";

describe("the store's policy (FER-103)", () => {
  test("exchanges take up to 30 days, delivery is free from $ 1.000, in Montevideo, Uruguay", () => {
    expect(EXCHANGE_WINDOW_DAYS).toBe(30);
    // Minor units: $ 1.000.
    expect(FREE_DELIVERY_FROM_AMOUNT).toBe(100_000);
    expect(POLICY_COUNTRY).toBe("UY");
    // ISO 3166-2 UY-MO, without the country.
    expect(DELIVERY_REGION).toBe("MO");
    expect(TERMS_UPDATED_ON).toBe("2026-12-04");
  });
});

describe("deliversFree", () => {
  test.each([
    [{ amount: 99_999, currency: "UYU" }, false],
    [{ amount: 100_000, currency: "UYU" }, true],
    [{ amount: 100_001, currency: "UYU" }, true],
    [{ amount: 0, currency: "UYU" }, false],
    // Nothing was promised for a price in dollars, however high.
    [{ amount: 100_000, currency: "USD" }, false],
    [{ amount: 5_000_000, currency: "USD" }, false],
  ] as const)("an article at %j is delivered free: %s", (price, expected) => {
    expect(deliversFree(price)).toBe(expected);
  });
});

describe("policyValues", () => {
  test.each([
    ["es", { amount: "1.000", days: 30 }],
    ["en", { amount: "1,000", days: 30 }],
  ] as const)(
    "in %s, the figures as the language writes them",
    (locale, values) => {
      expect(policyValues(locale)).toEqual(values);
    }
  );
});
