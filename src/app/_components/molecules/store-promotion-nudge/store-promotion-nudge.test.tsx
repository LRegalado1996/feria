import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";

import {
  StorePromotionNudge,
  type StorePromotionNudgeItem,
} from "./store-promotion-nudge";

const COMBO = {
  bundlePriceAmount: 60_000,
  bundleQuantity: 3,
  id: 31,
  slug: "combo",
};

function setup({
  locale = "en",
  nudges = [{ bundles: 1, promotion: COMBO }],
  priced = true,
}: {
  locale?: Locale;
  nudges?: StorePromotionNudgeItem[];
  /** Whether the cart's prices, and so its currency, are known yet. */
  priced?: boolean;
} = {}) {
  renderWithI18n(
    <StorePromotionNudge
      currency={priced ? "UYU" : undefined}
      nudges={nudges}
    />,
    { locale }
  );

  return {
    messages: () =>
      screen
        .queryAllByTestId("store-promotion-nudge")
        .map((row) => row.textContent),
    region: () => screen.getByTestId("store-promotion-nudges"),
  };
}

describe("StorePromotionNudge", () => {
  test.each([
    [
      "es",
      1,
      "Agregá un artículo más y aprovechá la promo de 3 x $ 600 Ver la promo",
    ],
    [
      "es",
      2,
      "Agregá un artículo más y aprovechá 2 promos de 3 x $ 600 Ver la promo",
    ],
    [
      "en",
      1,
      "Add one more article to get the 3 for UYU 600 deal See the deal",
    ],
    [
      "en",
      3,
      "Add one more article to get 3 combos of 3 for UYU 600 See the deal",
    ],
  ] as const)(
    "in %s, with %i combos to come, says %j",
    (locale, bundles, message) => {
      const { messages } = setup({
        locale,
        nudges: [{ bundles, promotion: COMBO }],
      });

      expect(messages()).toEqual([message]);
    }
  );

  test.each([
    ["es", "Ver la promo", "/promos/combo"],
    ["en", "See the deal", "/en/promos/combo"],
  ] as const)(
    "in %s, leads to the promotion's page to choose the one that completes it",
    (locale, name, href) => {
      setup({ locale });

      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  );

  test("before the cart's prices are known, the region is there and says nothing", () => {
    const { messages, region } = setup({ priced: false });

    expect(region()).toHaveAttribute("aria-live", "polite");
    expect(region()).toBeEmptyDOMElement();
    expect(messages()).toEqual([]);
  });

  test("a region that is always there, empty without a message, so one that appears is announced", () => {
    const { messages, region } = setup({ nudges: [] });

    expect(region()).toHaveAttribute("aria-live", "polite");
    expect(region()).toBeEmptyDOMElement();
    expect(messages()).toEqual([]);
  });
});
