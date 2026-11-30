import { describe, expect, test } from "vitest";

import {
  type BundleRule,
  chargeCart,
  priceCart,
  type PricedLine,
  PRICING_SEARCH_MAX,
} from "./price-cart";

/** 3 x $ 600 on the rings (1, 2) and the chains (3), in minor units. */
function makeRule(overrides: Partial<BundleRule> = {}): BundleRule {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    id: 8,
    productIds: [1, 2, 3],
    ...overrides,
  };
}

function line(
  productId: number,
  quantity = 1,
  unitPriceAmount = 25_000
): PricedLine {
  return { productId, quantity, unitPriceAmount };
}

describe("chargeCart", () => {
  test.each([
    // Two of three: the cart would say one more completes it; the order
    // has no use for that, and is charged their price alone.
    [2, { applied: [], subtotalAmount: 50_000, totalAmount: 50_000 }],
    [
      3,
      {
        applied: [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }],
        subtotalAmount: 75_000,
        totalAmount: 60_000,
      },
    ],
  ])(
    "charges %i of the promotion's articles as the cart does, with no nudge searched",
    (units, charge) => {
      const lines = [line(1, units)];

      expect(chargeCart(lines, [makeRule()])).toEqual(charge);
      expect(priceCart(lines, [makeRule()])).toMatchObject(charge);
    }
  );
});

describe("priceCart: one promotion", () => {
  // Lucas's table (2026-11-26): combos of three at $ 600, the rest at $ 250.
  test.each([
    [1, 25_000, [], []],
    [2, 50_000, [], [{ bundles: 1, promotionId: 8 }]],
    [3, 60_000, [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }], []],
    [4, 85_000, [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }], []],
    [
      5,
      110_000,
      [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }],
      [{ bundles: 2, promotionId: 8 }],
    ],
    [6, 120_000, [{ bundles: 2, discountAmount: 30_000, promotionId: 8 }], []],
    [
      8,
      170_000,
      [{ bundles: 2, discountAmount: 30_000, promotionId: 8 }],
      [{ bundles: 3, promotionId: 8 }],
    ],
  ])(
    "%i of the promotion's articles come to %i",
    (units, total, applied, nudges) => {
      expect(priceCart([line(1, units)], [makeRule()])).toEqual({
        applied,
        nudges,
        subtotalAmount: units * 25_000,
        totalAmount: total,
      });
    }
  );

  test("mixes different articles of the promotion into one combo", () => {
    expect(priceCart([line(1), line(2), line(3)], [makeRule()])).toMatchObject({
      applied: [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }],
      totalAmount: 60_000,
    });
  });

  test("an article outside the promotion pays its price and counts for nothing", () => {
    expect(priceCart([line(1, 2), line(9, 1, 40_000)], [makeRule()])).toEqual({
      applied: [],
      nudges: [{ bundles: 1, promotionId: 8 }],
      subtotalAmount: 90_000,
      totalAmount: 90_000,
    });
  });

  test("combos take the dearest articles, the cheapest left over pay their price", () => {
    expect(
      priceCart(
        [line(1, 1, 30_000), line(2, 2, 25_000), line(3, 1, 10_000)],
        [makeRule()]
      )
    ).toEqual({
      // 300 + 250 + 250 for 600, and the 100 one at its price.
      applied: [{ bundles: 1, discountAmount: 20_000, promotionId: 8 }],
      nudges: [],
      subtotalAmount: 90_000,
      totalAmount: 70_000,
    });
  });

  test.each([
    // 3 x 150 is 450: a combo would cost more than its articles.
    [15_000, 3, [], 45_000],
    // 3 x 200 is the combo's price: nothing to save.
    [20_000, 3, [], 60_000],
    // One cent more and the combo saves it.
    [20_001, 3, [{ bundles: 1, discountAmount: 3, promotionId: 8 }], 60_000],
  ])(
    "articles of %i each: a combo only when it saves",
    (price, units, applied, total) => {
      expect(priceCart([line(1, units, price)], [makeRule()])).toMatchObject({
        applied,
        totalAmount: total,
      });
    }
  );

  test.each([
    // Two of 150 and one more like them: 450, no saving, no message.
    [[line(1, 2, 15_000)], []],
    // A full combo that saves nothing: no message for the next one either.
    [[line(1, 5, 15_000)], []],
    // Two short ones of 300 and 100: one more of 300 would make it save.
    [
      [line(1, 1, 30_000), line(2, 1, 10_000)],
      [{ bundles: 1, promotionId: 8 }],
    ],
  ])(
    "says one more makes a combo only when that combo would save: %o",
    (lines, nudges) => {
      expect(priceCart(lines, [makeRule()]).nudges).toEqual(nudges);
    }
  );

  test("a combo of two says so with one article", () => {
    expect(
      priceCart(
        [line(1)],
        [makeRule({ bundlePriceAmount: 45_000, bundleQuantity: 2 })]
      ).nudges
    ).toEqual([{ bundles: 1, promotionId: 8 }]);
  });

  test("an empty cart, or no promotion, is the sum of its lines", () => {
    expect(priceCart([], [makeRule()])).toEqual({
      applied: [],
      nudges: [],
      subtotalAmount: 0,
      totalAmount: 0,
    });
    expect(priceCart([line(1, 3)], [])).toEqual({
      applied: [],
      nudges: [],
      subtotalAmount: 75_000,
      totalAmount: 75_000,
    });
  });
});

describe("priceCart: several promotions", () => {
  const rings = makeRule({ id: 8, productIds: [1, 2, 3] });
  const pairs = makeRule({
    bundlePriceAmount: 45_000,
    bundleQuantity: 2,
    id: 9,
    productIds: [1, 2],
  });

  test("an article two promotions hold goes where it saves most", () => {
    // Three in "3 x 600" save 150; two in "2 x 450" save 50.
    expect(priceCart([line(1), line(2), line(3)], [pairs, rings])).toEqual({
      applied: [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }],
      nudges: [],
      subtotalAmount: 75_000,
      totalAmount: 60_000,
    });
  });

  test("shares the articles between the promotions when that saves most", () => {
    // Four rings and a chain: the chain and two rings in "3 x 600", the
    // other two rings in "2 x 450" save 200; the rings alone in "3 x 600"
    // would save 150. One more ring makes two "3 x 600", which save 300:
    // the message says so.
    expect(priceCart([line(1, 4), line(3)], [rings, pairs])).toEqual({
      applied: [
        { bundles: 1, discountAmount: 15_000, promotionId: 8 },
        { bundles: 1, discountAmount: 5000, promotionId: 9 },
      ],
      nudges: [{ bundles: 2, promotionId: 8 }],
      subtotalAmount: 125_000,
      totalAmount: 105_000,
    });
  });

  // Found trying it in the browser (2026-11-27): earrings of $ 790 in both
  // "3 x $ 1.000" (the older) and "3 x $ 600", the message pointed at the
  // older one, which held the units, though one more earring is charged by
  // "3 x $ 600".
  const dear = makeRule({
    bundlePriceAmount: 100_000,
    id: 2,
    productIds: [1, 2],
  });
  const cheap = makeRule({ id: 3, productIds: [1, 2, 3] });

  test("two articles two promotions hold point the message at the one one more would really make", () => {
    expect(priceCart([line(1, 2, 79_000)], [dear, cheap])).toEqual({
      applied: [],
      nudges: [{ bundles: 1, promotionId: 3 }],
      subtotalAmount: 158_000,
      totalAmount: 158_000,
    });
  });

  test("five of them say one more makes two of the cheaper combos, never one of the dearer", () => {
    // Three earrings both hold and two chains only "3 x 600" holds: one
    // combo of "3 x 600" now, two with one more.
    expect(
      priceCart([line(1, 3, 79_000), line(3, 2, 79_000)], [dear, cheap])
    ).toEqual({
      applied: [{ bundles: 1, discountAmount: 177_000, promotionId: 3 }],
      nudges: [{ bundles: 2, promotionId: 3 }],
      subtotalAmount: 395_000,
      totalAmount: 218_000,
    });
  });

  test("promotions over different articles each make their own combos", () => {
    const earrings = makeRule({
      bundlePriceAmount: 45_000,
      bundleQuantity: 2,
      id: 3,
      productIds: [5],
    });

    expect(
      priceCart([line(1, 3), line(5, 2)], [rings, earrings])
    ).toMatchObject({
      applied: [
        { bundles: 1, discountAmount: 5000, promotionId: 3 },
        { bundles: 1, discountAmount: 15_000, promotionId: 8 },
      ],
      totalAmount: 105_000,
    });
  });

  test("two promotions each one article short say so each, by id", () => {
    const earrings = makeRule({
      bundlePriceAmount: 45_000,
      bundleQuantity: 2,
      id: 3,
      productIds: [5],
    });

    expect(priceCart([line(1, 2), line(5)], [rings, earrings]).nudges).toEqual([
      { bundles: 1, promotionId: 3 },
      { bundles: 1, promotionId: 8 },
    ]);
  });

  test("past the search's cap, of two promotions alike the older one takes the articles", () => {
    // Four prices in both promotions, ten units each: 11^4 shares, past
    // the cap. The newer is alike (same quantity, price and articles), so
    // it is left out and the older takes them all.
    const lines = [
      line(1, 10, 25_000),
      line(2, 10, 26_000),
      line(3, 10, 27_000),
      line(4, 10, 28_000),
    ];
    const both = [1, 2, 3, 4];

    expect(11 ** 4).toBeGreaterThan(PRICING_SEARCH_MAX);
    expect(
      priceCart(lines, [
        makeRule({ id: 9, productIds: both }),
        makeRule({ id: 8, productIds: both }),
      ]).applied
    ).toEqual([
      // 39 of the 40 units in 13 combos (all but one of 250), for
      // 1 035 000 minus 13 x 60 000.
      { bundles: 13, discountAmount: 255_000, promotionId: 8 },
    ]);
  });

  test("one heap of the same article in three promotions alike, past the cap, goes whole to the oldest", () => {
    // 200 units of one price that three promotions hold: C(202, 2) shares.
    const lines = Array.from({ length: 20 }, (_, index) => line(index + 1, 10));
    const all = lines.map((each) => each.productId);

    expect(
      priceCart(lines, [
        makeRule({ id: 7, productIds: all }),
        makeRule({ id: 5, productIds: all }),
        makeRule({ id: 6, productIds: all }),
      ])
    ).toEqual({
      applied: [{ bundles: 66, discountAmount: 990_000, promotionId: 5 }],
      nudges: [{ bundles: 67, promotionId: 5 }],
      subtotalAmount: 5_000_000,
      totalAmount: 4_010_000,
    });
  });

  // Four prices, ten units each, in two promotions: 11^4 shares, past the
  // search's cap (found in review, 2026-11-29).
  const fourPrices = [
    line(1, 10, 25_000),
    line(2, 10, 26_000),
    line(3, 10, 27_000),
    line(4, 10, 28_000),
  ];

  test("past the search's cap, an older promotion that charges more for the same articles never takes them", () => {
    // "3 x 700" (older) loses to "3 x 600" over the same articles: it is
    // left out, and the cheaper takes 39 of the 40 units in 13 combos, for
    // 1 035 000 minus 13 x 60 000, as the search would have found.
    expect(11 ** 4).toBeGreaterThan(PRICING_SEARCH_MAX);
    expect(
      priceCart(fourPrices, [
        makeRule({
          bundlePriceAmount: 70_000,
          id: 8,
          productIds: [1, 2, 3, 4],
        }),
        makeRule({ id: 9, productIds: [1, 2, 3, 4] }),
      ])
    ).toEqual({
      applied: [{ bundles: 13, discountAmount: 255_000, promotionId: 9 }],
      // One more makes 41 units: still 13 combos.
      nudges: [],
      subtotalAmount: 1_060_000,
      totalAmount: 805_000,
    });
  });

  test("past the search's cap, a promotion another beats is left out, and the rest are shared as the search would", () => {
    // 14 units in "3 x 700", "3 x 600" and "2 x 400": 21 x 21 x 15 shares,
    // past the cap. "3 x 700" loses to "3 x 600" on every article and
    // goes; the other two leave 6 x 6 x 5 shares, all weighed: twelve in
    // "3 x 600" and the two cheapest in "2 x 400" use every unit, which
    // giving them all to either promotion never does.
    const lines = [line(1, 5, 27_000), line(2, 5, 26_000), line(3, 4, 25_000)];

    expect(21 * 21 * 15).toBeGreaterThan(PRICING_SEARCH_MAX);
    expect(
      priceCart(lines, [
        makeRule({ bundlePriceAmount: 70_000, id: 7, productIds: [1, 2, 3] }),
        makeRule({ id: 8, productIds: [1, 2, 3] }),
        makeRule({
          bundlePriceAmount: 40_000,
          bundleQuantity: 2,
          id: 9,
          productIds: [1, 2, 3],
        }),
      ])
    ).toEqual({
      applied: [
        { bundles: 4, discountAmount: 75_000, promotionId: 8 },
        { bundles: 1, discountAmount: 10_000, promotionId: 9 },
      ],
      nudges: [{ bundles: 5, promotionId: 8 }],
      subtotalAmount: 365_000,
      totalAmount: 280_000,
    });
  });

  test("past the search's cap, the articles go whole to the promotion cheapest per article when it saves more", () => {
    // "2 x 450" (older, 225 each) or "3 x 600" (200 each): all in "3 x 600"
    // save 255 000; all in "2 x 450", 20 pairs, 160 000.
    expect(
      priceCart(fourPrices, [
        makeRule({
          bundlePriceAmount: 45_000,
          bundleQuantity: 2,
          id: 8,
          productIds: [1, 2, 3, 4],
        }),
        makeRule({ id: 9, productIds: [1, 2, 3, 4] }),
      ]).applied
    ).toEqual([{ bundles: 13, discountAmount: 255_000, promotionId: 9 }]);
  });

  test("past the search's cap, the articles go whole to the oldest promotion when it saves more", () => {
    // 38 units: "3 x 595" (newer, 198,33 each) makes 12 combos and leaves
    // the two cheapest out, saving 240 000; "2 x 400" (older, 200 each)
    // pairs all 38 and saves 244 000.
    const lines = [
      line(1, 10, 25_000),
      line(2, 10, 26_000),
      line(3, 10, 27_000),
      line(4, 8, 28_000),
    ];

    expect(11 * 11 * 11 * 9).toBeGreaterThan(PRICING_SEARCH_MAX);
    expect(
      priceCart(lines, [
        makeRule({
          bundlePriceAmount: 40_000,
          bundleQuantity: 2,
          id: 8,
          productIds: [1, 2, 3, 4],
        }),
        makeRule({
          bundlePriceAmount: 59_500,
          id: 9,
          productIds: [1, 2, 3, 4],
        }),
      ]).applied
    ).toEqual([{ bundles: 19, discountAmount: 244_000, promotionId: 8 }]);
  });

  test.each([
    ["in one order", [line(1), line(2)]],
    ["in the other", [line(2), line(1)]],
  ])(
    "names every promotion one more article would complete, %s of the cart",
    (_order, cart) => {
      // One more of 1 completes "2 x 300", which only 1 is in; one more of 2
      // completes "3 x 600". Both are said, whichever comes first.
      expect(
        priceCart(cart, [
          makeRule({ id: 5, productIds: [1, 2] }),
          makeRule({
            bundlePriceAmount: 30_000,
            bundleQuantity: 2,
            id: 7,
            productIds: [1],
          }),
        ]).nudges
      ).toEqual([
        { bundles: 1, promotionId: 5 },
        { bundles: 1, promotionId: 7 },
      ]);
    }
  );

  test("a promotion's articles outside the cart never change the price", () => {
    const cart = [line(4, 2), line(5)];
    const price = priceCart(cart, [makeRule({ productIds: [4, 5] })]);

    expect(price).toEqual({
      applied: [{ bundles: 1, discountAmount: 15_000, promotionId: 8 }],
      nudges: [],
      subtotalAmount: 75_000,
      totalAmount: 60_000,
    });
    expect(priceCart(cart, [makeRule({ productIds: [4, 5, 6] })])).toEqual(
      price
    );
  });

  test("the same cart prices the same whatever order the promotions come in", () => {
    const cart = [line(1, 4), line(3)];

    expect(priceCart(cart, [pairs, rings])).toEqual(
      priceCart(cart, [rings, pairs])
    );
  });
});
