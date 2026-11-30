import { afterEach, describe, expect, test, vi } from "vitest";

import { PRODUCT_PRICE_MAX } from "@/lib/schemas/catalog";
import type * as Theme from "@/styles/theme";
import { STORE_THEME } from "@/styles/theme";

import {
  addPromotionProductsSchema,
  createCreatePromotionFormSchema,
  createPromotionFormSchema,
  createPromotionSchema,
  isPromotionSlug,
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_COLOR_PATTERN,
  PROMOTION_MARK_TEXT_COLOR_DEFAULT,
  PROMOTION_PRODUCTS_PER_ADD_MAX,
  promotionState,
  setArticlePromotionsSchema,
  updatePromotionSchema,
} from ".";

const MESSAGES = {
  altTooLong: "alt too long",
  dateInvalid: "date invalid",
  datesOutOfOrder: "dates out of order",
  descriptionTooLong: "description too long",
  englishNeedsName: "english needs name",
  markColorInvalid: "mark color invalid",
  nameRequired: "name required",
  nameTooLong: "name too long",
  priceDecimals: "price decimals",
  priceRequired: "price required",
  priceTooHigh: "price too high",
  quantityInvalid: "quantity invalid",
  slugInvalid: "slug invalid",
  termsTooLong: "terms too long",
};

/** A promotion's whole edit as the procedure takes it: every field valid. */
function makeUpdate(overrides: Record<string, unknown> = {}) {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    endsOn: null,
    id: 4,
    isActive: false,
    nameEn: null,
    nameEs: "Combo",
    slug: "combo",
    startsOn: null,
    termsEn: null,
    termsEs: null,
    ...overrides,
  };
}

/** The editor's fields as its form holds them: every field valid. */
function makeFields(overrides: Record<string, unknown> = {}) {
  return {
    bundlePrice: 600,
    bundleQuantity: 3,
    cover: null,
    coverAltEn: "",
    coverAltEs: "",
    coverPhone: null,
    descriptionEn: "",
    descriptionEs: "",
    endsOn: "",
    isActive: true,
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    nameEn: "",
    nameEs: "Combo",
    slug: "combo",
    startsOn: "",
    termsEn: "",
    termsEs: "",
    ...overrides,
  };
}

/** The messages a parse refused with, by the field they sit under. */
function issuesOf(result: {
  error?: { issues: { message: string; path: PropertyKey[] }[] };
}) {
  return (result.error?.issues ?? []).map((issue) => [
    issue.path.join("."),
    issue.message,
  ]);
}

describe("createPromotionSchema", () => {
  test("trims the names and reads a blank English name as none", () => {
    expect(
      createPromotionSchema.parse({
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: "  ",
        nameEs: " Armá tu combo ",
      })
    ).toEqual({
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      nameEn: null,
      nameEs: "Armá tu combo",
    });
  });

  test.each([
    [1, false],
    [2, true],
    [10, true],
    [11, false],
    [2.5, false],
  ])("a combo of %s articles is accepted: %s", (bundleQuantity, accepted) => {
    expect(
      createPromotionSchema.safeParse({
        bundlePriceAmount: 60_000,
        bundleQuantity,
        nameEn: null,
        nameEs: "Combo",
      }).success
    ).toBe(accepted);
  });

  test.each([
    [0, false],
    [1, true],
    [PRODUCT_PRICE_MAX, true],
    [PRODUCT_PRICE_MAX + 1, false],
  ])("a combo price of %s minor units is accepted: %s", (amount, accepted) => {
    expect(
      createPromotionSchema.safeParse({
        bundlePriceAmount: amount,
        bundleQuantity: 3,
        nameEn: null,
        nameEs: "Combo",
      }).success
    ).toBe(accepted);
  });

  test("refuses a Spanish name of spaces", () => {
    expect(
      createPromotionSchema.safeParse({
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: null,
        nameEs: "   ",
      }).success
    ).toBe(false);
  });
});

describe("updatePromotionSchema", () => {
  test("reads the id from its path and blank texts as none", () => {
    expect(
      updatePromotionSchema.parse(
        makeUpdate({ descriptionEs: " ", id: "4", termsEs: " Bases " })
      )
    ).toEqual(makeUpdate({ termsEs: "Bases" }));
  });

  test.each(["markColor", "markTextColor"] as const)(
    "takes the label's %s as #rrggbb, lowercased, or leaves it out for a tab older than it",
    (name) => {
      expect(
        updatePromotionSchema.parse(makeUpdate({ [name]: "#1E3A8A" }))[name]
      ).toBe("#1e3a8a");
      expect(updatePromotionSchema.parse(makeUpdate())[name]).toBeUndefined();
      expect(
        updatePromotionSchema.safeParse(makeUpdate({ [name]: "red" })).success
      ).toBe(false);
    }
  );

  test.each([
    ["2026-12-05", "2026-12-04", false],
    ["2026-12-05", "2026-12-05", true],
    ["2026-12-05", null, true],
    [null, "2026-12-04", true],
  ])("from %s to %s is accepted: %s", (startsOn, endsOn, accepted) => {
    const result = updatePromotionSchema.safeParse(
      makeUpdate({ endsOn, startsOn })
    );

    expect(result.success).toBe(accepted);
    expect(issuesOf(result)).toEqual(
      accepted ? [] : [["endsOn", "The last day comes on or after the first"]]
    );
  });

  test("refuses a day that is not on the calendar", () => {
    expect(
      updatePromotionSchema.safeParse(makeUpdate({ startsOn: "2026-02-31" }))
        .success
    ).toBe(false);
  });

  test.each(["descriptionEn", "termsEn", "coverAltEn"])(
    "refuses %s without the English name, under the name",
    (field) => {
      const result = updatePromotionSchema.safeParse(
        makeUpdate({ [field]: "Text" })
      );

      expect(issuesOf(result)).toEqual([
        ["nameEn", "Name the promotion in English before its English texts"],
      ]);
    }
  );

  test("takes the English texts with the English name", () => {
    expect(
      updatePromotionSchema.parse(
        makeUpdate({ nameEn: "Combo", termsEn: "Terms" })
      )
    ).toEqual(makeUpdate({ nameEn: "Combo", termsEn: "Terms" }));
  });

  test.each([
    ["combo-de-tres", true],
    ["Combo", false],
    ["combo--tres", false],
    ["", false],
  ])("the address %j is accepted: %s", (slug, accepted) => {
    expect(updatePromotionSchema.safeParse(makeUpdate({ slug })).success).toBe(
      accepted
    );
  });

  test("keeps a cover left out apart from one removed", () => {
    expect(updatePromotionSchema.parse(makeUpdate())).not.toHaveProperty(
      "cover"
    );
    expect(
      updatePromotionSchema.parse(makeUpdate({ cover: null })).cover
    ).toBeNull();
  });
});

describe("isPromotionSlug", () => {
  test("holds the address to a category's length", () => {
    expect(isPromotionSlug("a".repeat(80))).toBe(true);
    expect(isPromotionSlug("a".repeat(81))).toBe(false);
  });
});

describe("addPromotionProductsSchema", () => {
  test.each([
    [[], false],
    [[4], true],
    [[4, 4], false],
    [
      Array.from({ length: PROMOTION_PRODUCTS_PER_ADD_MAX }, (_, i) => i + 1),
      true,
    ],
    [
      Array.from(
        { length: PROMOTION_PRODUCTS_PER_ADD_MAX + 1 },
        (_, i) => i + 1
      ),
      false,
    ],
  ])("articles %j are accepted: %s", (productIds, accepted) => {
    expect(
      addPromotionProductsSchema.safeParse({ id: "3", productIds }).success
    ).toBe(accepted);
  });
});

describe("setArticlePromotionsSchema", () => {
  test.each([
    [[], true],
    [[3, 5], true],
    [[3, 3], false],
  ])("promotions %j are accepted: %s", (promotionIds, accepted) => {
    expect(
      setArticlePromotionsSchema.safeParse({ productId: "9", promotionIds })
        .success
    ).toBe(accepted);
  });
});

describe("promotionState", () => {
  test.each([
    [{ endsOn: null, isActive: false, startsOn: null }, "paused"],
    [{ endsOn: null, isActive: true, startsOn: "2026-12-06" }, "scheduled"],
    [{ endsOn: null, isActive: true, startsOn: "2026-12-05" }, "running"],
    [{ endsOn: "2026-12-05", isActive: true, startsOn: null }, "running"],
    [{ endsOn: "2026-12-04", isActive: true, startsOn: null }, "ended"],
    [{ endsOn: null, isActive: true, startsOn: null }, "running"],
    // The switch wins over the days.
    [{ endsOn: "2026-12-04", isActive: false, startsOn: null }, "paused"],
  ] as const)("%o on 2026-12-05 is %s", (promotion, state) => {
    expect(promotionState(promotion, "2026-12-05")).toBe(state);
  });
});

describe("createCreatePromotionFormSchema", () => {
  const schema = createCreatePromotionFormSchema(MESSAGES);

  test("reads the price typed in pesos into minor units", () => {
    expect(
      schema.parse({
        bundlePrice: 600,
        bundleQuantity: 3,
        nameEn: " ",
        nameEs: " Combo ",
      })
    ).toEqual({
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      nameEn: null,
      nameEs: "Combo",
    });
    expect(
      schema.parse({
        bundlePrice: 12.5,
        bundleQuantity: 2,
        nameEn: "",
        nameEs: "Combo",
      }).bundlePriceAmount
    ).toBe(1250);
  });

  test.each([
    [{ bundlePrice: null }, [["bundlePrice", "price required"]]],
    [{ bundlePrice: 0 }, [["bundlePrice", "price required"]]],
    [{ bundlePrice: 12.345 }, [["bundlePrice", "price decimals"]]],
    [
      { bundlePrice: PRODUCT_PRICE_MAX / 100 + 1 },
      [["bundlePrice", "price too high"]],
    ],
    [{ bundleQuantity: null }, [["bundleQuantity", "quantity invalid"]]],
    [{ bundleQuantity: 1 }, [["bundleQuantity", "quantity invalid"]]],
    [{ bundleQuantity: 2.5 }, [["bundleQuantity", "quantity invalid"]]],
    [{ nameEs: " " }, [["nameEs", "name required"]]],
    [{ nameEn: "x".repeat(61) }, [["nameEn", "name too long"]]],
  ])("refuses %o with the screen's words", (overrides, issues) => {
    expect(
      issuesOf(
        schema.safeParse({
          bundlePrice: 600,
          bundleQuantity: 3,
          nameEn: "",
          nameEs: "Combo",
          ...overrides,
        })
      )
    ).toEqual(issues);
  });

  test.each([
    ["a Spanish name", { nameEs: "x".repeat(60) }],
    ["an English name", { nameEn: "x".repeat(60) }],
  ])("takes %s of 60 characters, the limit", (_case, overrides) => {
    expect(
      issuesOf(
        schema.safeParse({
          bundlePrice: 600,
          bundleQuantity: 3,
          nameEn: "",
          nameEs: "Combo",
          ...overrides,
        })
      )
    ).toEqual([]);
  });
});

describe("createPromotionFormSchema", () => {
  const schema = createPromotionFormSchema(MESSAGES);

  test("reads blanks as none, lowercases the address and the price into minor units", () => {
    expect(
      schema.parse(makeFields({ slug: " Combo-Feria ", termsEs: " Bases " }))
    ).toEqual({
      bundlePrice: 60_000,
      bundleQuantity: 3,
      cover: null,
      coverAltEn: null,
      coverAltEs: null,
      coverPhone: null,
      descriptionEn: null,
      descriptionEs: null,
      endsOn: null,
      isActive: true,
      markColor: "#c8f31d",
      markTextColor: "#15160f",
      nameEn: null,
      nameEs: "Combo",
      slug: "combo-feria",
      startsOn: null,
      termsEn: null,
      termsEs: "Bases",
    });
  });

  test.each([
    [
      { endsOn: "2026-12-04", startsOn: "2026-12-05" },
      [["endsOn", "dates out of order"]],
    ],
    [{ startsOn: "2026-13-01" }, [["startsOn", "date invalid"]]],
    [{ termsEn: "Terms" }, [["nameEn", "english needs name"]]],
    [{ slug: "combo feria" }, [["slug", "slug invalid"]]],
    [
      { descriptionEs: "x".repeat(301) },
      [["descriptionEs", "description too long"]],
    ],
    [{ termsEs: "x".repeat(4001) }, [["termsEs", "terms too long"]]],
    [{ coverAltEs: "x".repeat(201) }, [["coverAltEs", "alt too long"]]],
  ])("refuses %o with the screen's words", (overrides, issues) => {
    expect(issuesOf(schema.safeParse(makeFields(overrides)))).toEqual(issues);
  });

  test.each([
    ["a lead of 300 characters", { descriptionEs: "x".repeat(300) }],
    ["terms of 4000 characters", { termsEs: "x".repeat(4000) }],
    ["a cover text of 200 characters", { coverAltEs: "x".repeat(200) }],
  ])("takes %s, the limit", (_case, overrides) => {
    expect(issuesOf(schema.safeParse(makeFields(overrides)))).toEqual([]);
  });

  test.each(["markColor", "markTextColor"] as const)(
    "lowercases the label's %s, and refuses one that is not #rrggbb",
    (name) => {
      expect(schema.parse(makeFields({ [name]: " #1E3A8A " }))[name]).toBe(
        "#1e3a8a"
      );
      expect(
        issuesOf(schema.safeParse(makeFields({ [name]: "blue" })))
      ).toEqual([[name, "mark color invalid"]]);
    }
  );

  test("takes the last day equal to the first, and the English texts with the English name", () => {
    expect(
      schema.parse(
        makeFields({
          endsOn: "2026-12-05",
          nameEn: "Combo",
          startsOn: "2026-12-05",
          termsEn: "Terms",
        })
      )
    ).toMatchObject({
      endsOn: "2026-12-05",
      nameEn: "Combo",
      startsOn: "2026-12-05",
      termsEn: "Terms",
    });
  });
});

describe("the label's default colors", () => {
  afterEach(() => {
    vi.doUnmock("@/styles/theme");
    vi.resetModules();
  });

  test("are the store's lime and ink, each a #rrggbb the database's checks take", () => {
    expect(PROMOTION_MARK_COLOR_DEFAULT).toBe(STORE_THEME.accent);
    expect(PROMOTION_MARK_TEXT_COLOR_DEFAULT).toBe(STORE_THEME.foreground);
    expect(PROMOTION_MARK_COLOR_DEFAULT).toMatch(PROMOTION_MARK_COLOR_PATTERN);
    expect(PROMOTION_MARK_TEXT_COLOR_DEFAULT).toMatch(
      PROMOTION_MARK_COLOR_PATTERN
    );
  });

  test("are lowercased from a theme written in capitals, so the checks still hold", async () => {
    vi.resetModules();
    vi.doMock("@/styles/theme", async (importOriginal) => {
      const actual = await importOriginal<typeof Theme>();

      return {
        ...actual,
        STORE_THEME: {
          ...actual.STORE_THEME,
          accent: "#C8F31D",
          foreground: "#15160F",
        },
      };
    });

    const schemas = await import(".");

    expect(schemas.PROMOTION_MARK_COLOR_DEFAULT).toBe("#c8f31d");
    expect(schemas.PROMOTION_MARK_TEXT_COLOR_DEFAULT).toBe("#15160f");
  });
});
