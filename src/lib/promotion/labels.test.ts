import { describe, expect, test } from "vitest";

import { PRODUCT_PRICE_MAX } from "@/lib/schemas/catalog";
import { DICTIONARIES } from "@/test/i18n";

import { bundleLabel, daysLabel, typedBundle } from "./labels";

describe("bundleLabel", () => {
  test.each([
    ["es", "UYU", "3 x $\u00A0600"],
    ["en", "UYU", "3 for UYU\u00A0600"],
    ["es", "USD", "3 x US$\u00A0600"],
    // A price's sign and figure never break apart: a no-break space.
  ] as const)("in %s, in %s, says %j", (locale, currency, label) => {
    expect(
      bundleLabel(
        { bundlePriceAmount: 60_000, bundleQuantity: 3 },
        {
          currency,
          locale,
          template: DICTIONARIES[locale].promotions.bundle,
        }
      )
    ).toBe(label);
  });

  test("a promotion with no combo rule says nothing", () => {
    expect(
      bundleLabel(
        { bundlePriceAmount: null, bundleQuantity: null },
        { currency: "UYU", locale: "es", template: "{quantity} x {price}" }
      )
    ).toBe("");
  });
});

describe("daysLabel", () => {
  test.each([
    ["es", "2026-12-05", "2027-01-05", "Del 5 dic. 2026 al 5 ene. 2027"],
    ["es", "2026-12-05", null, "Desde el 5 dic. 2026"],
    ["es", null, "2027-01-05", "Hasta el 5 ene. 2027"],
    ["es", null, null, "Sin fechas"],
    ["en", "2026-12-05", "2027-01-05", "From Dec 5, 2026 to Jan 5, 2027"],
  ] as const)(
    "in %s, from %s to %s, says %s",
    (locale, startsOn, endsOn, label) => {
      expect(
        daysLabel(
          { endsOn, startsOn },
          { copy: DICTIONARIES[locale].promotions.days, locale }
        )
      ).toBe(label);
    }
  );
});

describe("typedBundle", () => {
  test.each([
    [600, 3, { bundlePriceAmount: 60_000, bundleQuantity: 3 }],
    // Both limits of the quantity are rules, and a price keeps its cents.
    [450.5, 2, { bundlePriceAmount: 45_050, bundleQuantity: 2 }],
    [1000, 10, { bundlePriceAmount: 100_000, bundleQuantity: 10 }],
    // Both limits of the price, as the form takes them.
    [0.01, 3, { bundlePriceAmount: 1, bundleQuantity: 3 }],
    [
      PRODUCT_PRICE_MAX / 100,
      3,
      { bundlePriceAmount: PRODUCT_PRICE_MAX, bundleQuantity: 3 },
    ],
  ])("reads $%d for %i articles as a rule", (price, quantity, rule) => {
    expect(typedBundle(price, quantity)).toEqual(rule);
  });

  test.each([
    ["no price yet", null, 3],
    ["no quantity yet", 600, null],
    ["one article", 600, 1],
    ["eleven articles", 600, 11],
    ["a fraction of an article", 600, 2.5],
    ["a price of zero", 0, 3],
    ["a price below zero", -600, 3],
    // The form refuses these too: no preview of them.
    ["a price under a cent", 0.004, 3],
    ["a price above an article's highest", PRODUCT_PRICE_MAX / 100 + 0.01, 3],
    ["a fraction of a cent", 600.005, 3],
    ["not a number", Number.NaN, 3],
  ])("reads %s as no rule", (_case, price, quantity) => {
    expect(typedBundle(price, quantity)).toBeNull();
  });
});
