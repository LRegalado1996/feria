import { describe, expect, test } from "vitest";

import { DICTIONARIES } from "@/test/i18n";

import { bundleLabel, daysLabel } from "./labels";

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
