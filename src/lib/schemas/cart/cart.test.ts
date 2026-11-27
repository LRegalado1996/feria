import { describe, expect, test } from "vitest";

import {
  CART_ITEMS_MAX,
  CART_QUANTITY_MAX,
  cartItemSchema,
  cartSchema,
  listCartProductsSchema,
  listPromotionSuggestionsSchema,
  SUGGESTION_PROMOTIONS_MAX,
} from ".";

function makeItem(productId: number, quantity = 1) {
  return { productId, quantity };
}

/** `count` distinct articles, one unit each. */
function makeCart(count: number) {
  return Array.from({ length: count }, (_, index) => makeItem(index + 1));
}

describe("cartSchema", () => {
  test("caps a cart at 20 articles and 10 units each, like an order", () => {
    expect(CART_ITEMS_MAX).toBe(20);
    expect(CART_QUANTITY_MAX).toBe(10);
  });

  test.each([
    ["no articles", makeCart(0)],
    ["exactly 20 articles", makeCart(20)],
    ["one unit", [makeItem(5, 1)]],
    ["exactly 10 units", [makeItem(5, 10)]],
  ])("accepts %s", (_case, cart) => {
    expect(cartSchema.parse(cart)).toEqual(cart);
  });

  test.each([
    ["21 articles", makeCart(21)],
    ["zero units", [makeItem(5, 0)]],
    ["11 units", [makeItem(5, 11)]],
    ["a fractional quantity", [makeItem(5, 1.5)]],
    ["the same article twice", [makeItem(5, 1), makeItem(5, 2)]],
    ["a price smuggled in", [{ ...makeItem(5), unitPrice: 1 }]],
    ["a product id of zero", [makeItem(0)]],
    ["a product id as text", [{ productId: "5", quantity: 1 }]],
    ["an object instead of a list", { productId: 5, quantity: 1 }],
  ])("refuses %s", (_case, cart) => {
    expect(cartSchema.safeParse(cart).success).toBe(false);
  });
});

describe("cartItemSchema", () => {
  test.each([
    ["without a seen price", makeItem(5, 2)],
    ["with a seen price", { ...makeItem(5, 2), seenPriceAmount: 125_000 }],
    ["with a seen price of zero", { ...makeItem(5, 2), seenPriceAmount: 0 }],
  ])("accepts a line %s, as it was given", (_case, line) => {
    expect(cartItemSchema.parse(line)).toEqual(line);
  });

  test.each([
    ["a negative seen price", -1],
    ["a fractional seen price", 10.5],
    ["a seen price past int4", 2_147_483_648],
    ["a seen price as text", "100"],
  ])("refuses %s", (_case, seenPriceAmount) => {
    expect(
      cartItemSchema.safeParse({ ...makeItem(5), seenPriceAmount }).success
    ).toBe(false);
  });
});

/** The cart's articles as the cart page asks for them. */
function makeListInput(ids: unknown[]) {
  return { ids, locale: "es" };
}

/** `count` distinct ids, from 1. */
function makeIds(count: number) {
  return Array.from({ length: count }, (_, index) => index + 1);
}

describe("listCartProductsSchema", () => {
  test.each([
    ["one id", makeIds(1)],
    ["exactly 20 ids", makeIds(20)],
  ])("accepts %s", (_case, ids) => {
    expect(listCartProductsSchema.parse(makeListInput(ids))).toEqual(
      makeListInput(ids)
    );
  });

  test("reads ids from the query string as numbers", () => {
    expect(listCartProductsSchema.parse(makeListInput(["4", "9"])).ids).toEqual(
      [4, 9]
    );
  });

  test.each([
    ["no ids", []],
    ["21 ids", makeIds(21)],
    ["an empty id", [""]],
    ["an id of zero", [0]],
    ["a fractional id", [1.5]],
    ["an id past int4", [2_147_483_648]],
  ])("refuses %s", (_case, ids) => {
    expect(listCartProductsSchema.safeParse(makeListInput(ids)).success).toBe(
      false
    );
  });

  test("refuses the same article asked for twice, and says so", () => {
    expect(
      listCartProductsSchema
        .safeParse(makeListInput([4, "4"]))
        .error?.issues.map((issue) => [issue.path.join("."), issue.message])
    ).toEqual([["ids", "Each article is asked for once"]]);
  });

  test("refuses another language", () => {
    expect(
      listCartProductsSchema.safeParse({ ...makeListInput([4]), locale: "fr" })
        .success
    ).toBe(false);
  });

  test("names no store: one a stale client sends is dropped", () => {
    expect(
      listCartProductsSchema.parse({
        ...makeListInput([4]),
        storeSlug: "lr-market",
      })
    ).toEqual(makeListInput([4]));
  });
});

describe("listPromotionSuggestionsSchema", () => {
  /** An ask for the promotions `promotionIds` beside the cart `cartIds`. */
  function makeAsk(cartIds: unknown[], promotionIds: unknown[] = [8]) {
    return { cartIds, locale: "es", promotionIds };
  }

  test.each([
    ["one article and one promotion", makeAsk([4])],
    ["a whole cart of 20 articles", makeAsk(makeIds(20))],
    [
      `${String(SUGGESTION_PROMOTIONS_MAX)} promotions`,
      makeAsk([4], makeIds(SUGGESTION_PROMOTIONS_MAX)),
    ],
  ])("accepts %s", (_case, ask) => {
    expect(listPromotionSuggestionsSchema.parse(ask)).toEqual(ask);
  });

  test("reads both lists from the query string as numbers", () => {
    expect(
      listPromotionSuggestionsSchema.parse(makeAsk(["4", "9"], ["8"]))
    ).toEqual(makeAsk([4, 9], [8]));
  });

  test.each([
    ["an empty cart", makeAsk([])],
    ["21 articles", makeAsk(makeIds(21))],
    ["an empty id", makeAsk([""])],
    ["an article id of zero", makeAsk([0])],
    ["an id past int4", makeAsk([2_147_483_648])],
    ["no promotion", makeAsk([4], [])],
    [
      `${String(SUGGESTION_PROMOTIONS_MAX + 1)} promotions`,
      makeAsk([4], makeIds(SUGGESTION_PROMOTIONS_MAX + 1)),
    ],
    ["a fractional promotion id", makeAsk([4], [1.5])],
    ["another language", { ...makeAsk([4]), locale: "fr" }],
  ])("refuses %s", (_case, ask) => {
    expect(listPromotionSuggestionsSchema.safeParse(ask).success).toBe(false);
  });

  test("refuses an article or a promotion named twice, and says which", () => {
    expect(
      listPromotionSuggestionsSchema
        .safeParse(makeAsk([4, "4"], [8, "8"]))
        .error?.issues.map((issue) => [issue.path.join("."), issue.message])
    ).toEqual([
      ["cartIds", "Each article is named once"],
      ["promotionIds", "Each promotion is asked for once"],
    ]);
  });
});
