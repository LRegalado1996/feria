import { describe, expect, test } from "vitest";

import {
  EXCHANGE_WINDOW_DAYS,
  FREE_DELIVERY_CURRENCY,
  FREE_DELIVERY_OVER_AMOUNT,
  POLICY_COUNTRY,
  policyValues,
  TERMS_UPDATED_AT,
  TERMS_UPDATED_ON,
} from "./policy";

describe("the store's policy (FER-103)", () => {
  test("exchanges take up to 30 days, in Uruguay, and delivery is free over $ 1.000", () => {
    expect(EXCHANGE_WINDOW_DAYS).toBe(30);
    // Minor units of pesos: $ 1.000.
    expect(FREE_DELIVERY_OVER_AMOUNT).toBe(100_000);
    expect(FREE_DELIVERY_CURRENCY).toBe("UYU");
    expect(POLICY_COUNTRY).toBe("UY");
  });

  test("the terms last changed on 4 December 2026, at noon in UTC so the day is the same in Montevideo", () => {
    expect(TERMS_UPDATED_ON).toBe("2026-12-04");
    expect(TERMS_UPDATED_AT.toISOString()).toBe("2026-12-04T12:00:00.000Z");
  });
});

describe("policyValues", () => {
  test.each([
    // As every price on the site: the sign and a non-breaking space in
    // Spanish, the currency's code in English.
    ["es", { amount: "$\u00A01.000", days: 30 }],
    ["en", { amount: "UYU\u00A01,000", days: 30 }],
  ] as const)(
    "in %s, the figures as the language writes them, the amount as a price",
    (locale, values) => {
      expect(policyValues(locale)).toEqual(values);
    }
  );
});
