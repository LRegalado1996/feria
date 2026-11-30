import { describe, expect, test } from "vitest";

import { withRowKeys } from "./row-keys";

/** An order's promotion row as the order pages read it. */
interface OrderPromotionRow {
  bundlePriceAmount: number | null;
  bundleQuantity: number | null;
  discountAmount: number;
  name: string;
}

function makeRow(
  overrides: Partial<OrderPromotionRow> = {}
): OrderPromotionRow {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    discountAmount: 15_000,
    name: "Combo",
    ...overrides,
  };
}

describe("withRowKeys", () => {
  test("two promotions of one name and rule in one order are two keys, the rows kept as they came", () => {
    const rings = makeRow();
    const chains = makeRow({ discountAmount: 30_000 });

    expect(withRowKeys([rings, chains])).toEqual([
      { ...rings, key: "Combo|3|60000|1" },
      { ...chains, key: "Combo|3|60000|2" },
    ]);
  });

  test.each([
    ["another name", makeRow({ name: "Pares" }), "Pares|3|60000|1"],
    ["another quantity", makeRow({ bundleQuantity: 2 }), "Combo|2|60000|1"],
    [
      "another price",
      makeRow({ bundlePriceAmount: 45_000 }),
      "Combo|3|45000|1",
    ],
    [
      "no rule left",
      makeRow({ bundlePriceAmount: null, bundleQuantity: null }),
      "Combo|null|null|1",
    ],
  ])("one of %s is the first of its own", (_case, other, key) => {
    expect(withRowKeys([makeRow(), other]).map((row) => row.key)).toEqual([
      "Combo|3|60000|1",
      key,
    ]);
  });
});
