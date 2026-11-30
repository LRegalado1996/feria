import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import { DICTIONARIES } from "@/test/i18n";

import {
  type StoreCartDiscount,
  StoreCartDiscounts,
} from "./store-cart-discounts";

function makeDiscount(
  overrides: Partial<StoreCartDiscount> = {}
): StoreCartDiscount {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    bundles: 1,
    discountAmount: 15_000,
    id: "31",
    ...overrides,
  };
}

function setup({
  discounts = [makeDiscount()],
  locale = "en",
}: { discounts?: StoreCartDiscount[]; locale?: Locale } = {}) {
  render(
    <StoreCartDiscounts
      copy={DICTIONARIES[locale].storefront.cart.promotions}
      currency="UYU"
      discounts={discounts}
      locale={locale}
    />
  );

  return {
    rows: () =>
      screen
        .queryAllByTestId("store-cart-discount")
        .map((row) => row.textContent),
  };
}

describe("StoreCartDiscounts", () => {
  test("says each promotion's rule and what it takes off", () => {
    const { rows } = setup({
      discounts: [
        makeDiscount(),
        makeDiscount({
          bundlePriceAmount: 45_000,
          bundleQuantity: 2,
          bundles: 2,
          discountAmount: 10_000,
          id: "32",
        }),
      ],
    });

    // A price's sign and figure never break apart: a no-break space.
    expect(rows()).toEqual([
      "Promo 3 for UYU 600−UYU 150",
      "2 combos of 2 for UYU 450−UYU 100",
    ]);
  });

  test("in Spanish, the Spanish words and signs", () => {
    const { rows } = setup({
      discounts: [makeDiscount({ bundles: 2, discountAmount: 30_000 })],
      locale: "es",
    });

    expect(rows()).toEqual(["2 promos de 3 x $ 600−$ 300"]);
  });

  test("with no promotion, draws nothing", () => {
    setup({ discounts: [] });

    expect(screen.queryByTestId("store-cart-discounts")).toBeNull();
  });
});
