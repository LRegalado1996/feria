import { describe, expect, test } from "vitest";

import { en } from "@/content/en";
import { es } from "@/content/es";
import type { Locale } from "@/lib/i18n/config";

import {
  type PromotionWords,
  promotionSearchTexts,
} from "./promotion-metadata";

/** The space a formatted price keeps between the currency and the amount. */
const NBSP = " ";
const STORE = { currencyCode: "UYU" as const, name: "LR Market" };

function makePromotion(
  overrides: Partial<PromotionWords> = {}
): PromotionWords {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    description: {
      lang: "es",
      text: "Llevá 3 artículos de bijouterie por $ 600. Combiná los que quieras.",
    },
    name: "Promo feria 3 x 600",
    ...overrides,
  };
}

function texts(locale: Locale, overrides: Partial<PromotionWords> = {}) {
  return promotionSearchTexts(makePromotion(overrides), STORE, {
    copy: (locale === "es" ? es : en).storefront,
    locale,
  });
}

describe("promotionSearchTexts", () => {
  test("in Spanish, tells the rule, the lead, the title and what its card shows", () => {
    expect(texts("es")).toEqual({
      cardAlt: `Promo feria 3 x 600: 3 x $${NBSP}600 en LR Market`,
      description:
        "Llevá 3 artículos de bijouterie por $ 600. Combiná los que quieras.",
      pageTitle: "Promo feria 3 x 600 · LR Market",
      rule: `3 x $${NBSP}600`,
    });
  });

  test("in English, a lead only in Spanish is not what search engines are told: the rule in English is", () => {
    expect(texts("en", { name: "Fair deal 3 for 600" })).toEqual({
      cardAlt: `Fair deal 3 for 600: 3 for UYU${NBSP}600 at LR Market`,
      description: `3 for UYU${NBSP}600 at LR Market: take 3 articles of the promotion for UYU${NBSP}600.`,
      pageTitle: "Fair deal 3 for 600 · LR Market",
      rule: `3 for UYU${NBSP}600`,
    });
  });

  test("in English, an English lead is the description", () => {
    expect(
      texts("en", {
        description: {
          lang: "en",
          text: "Take 3 bijouterie pieces for UYU 600. Mix and match.",
        },
      }).description
    ).toBe("Take 3 bijouterie pieces for UYU 600. Mix and match.");
  });

  test.each([
    ["no lead", null],
    ["a lead of blanks only", { lang: "es" as const, text: " \n " }],
  ])("with %s, is described by its rule", (_case, description) => {
    expect(texts("es", { description }).description).toBe(
      `3 x $${NBSP}600 en LR Market: llevá 3 artículos de la promo por $${NBSP}600.`
    );
  });

  test("a long lead is put on one line and cut at a word to a search result's length", () => {
    const sentence = "Combiná aros, collares y pulseras de la feria.";
    const { description } = texts("es", {
      description: { lang: "es", text: `${sentence}\n\n${sentence.repeat(4)}` },
    });

    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.startsWith(`${sentence} Combiná`)).toBe(true);
    expect(description.endsWith("…")).toBe(true);
    expect(description).not.toContain("\n");
  });

  test.each([
    ["es", `3 x $${NBSP}600 en LR Market`],
    ["en", `3 for UYU${NBSP}600 at LR Market`],
  ] as const)(
    "in %s, a promotion with no name says its card shows its rule at the store",
    (locale, alt) => {
      expect(texts(locale, { name: " " }).cardAlt).toBe(alt);
    }
  );
});
