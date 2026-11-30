import { describe, expect, test } from "vitest";

import { PROMOTION_MARK_COLOR_DEFAULT } from "@/lib/schemas/promotion";
import { STORE_THEME } from "@/styles/theme";

import { contrastRatio, markColorOf, markInk, markProps } from "./mark-color";

describe("contrastRatio", () => {
  test.each([
    ["#000000", "#ffffff", 21],
    ["#ffffff", "#000000", 21],
    ["#767676", "#ffffff", 4.54],
    ["#c8f31d", "#ffffff", 1.29],
    ["#c8f31d", "#15160f", 14.125],
  ])("%s against %s is %d:1", (first, second, ratio) => {
    expect(contrastRatio(first, second)).toBeCloseTo(ratio, 2);
  });
});

describe("markColorOf", () => {
  test("keeps a #rrggbb color", () => {
    expect(markColorOf("#1e3a8a")).toBe("#1e3a8a");
  });

  test.each(["red", "#1E3A8A", "#123", "", "url(https://x.example/a.png)"])(
    "draws %j as the store's lime",
    (stored) => {
      expect(markColorOf(stored)).toBe(PROMOTION_MARK_COLOR_DEFAULT);
    }
  );
});

describe("markInk", () => {
  test("the default is the store's own lime, which takes the ink", () => {
    expect(PROMOTION_MARK_COLOR_DEFAULT).toBe(STORE_THEME.accent);
    expect(markInk(PROMOTION_MARK_COLOR_DEFAULT)).toBe("dark");
  });

  test.each([
    ["#ffffff", "dark"],
    ["#ffe600", "dark"],
    ["#000000", "light"],
    ["#1e3a8a", "light"],
    ["#b42318", "light"],
    // The two greys either side of where white and the ink contrast alike.
    ["#7a7a7a", "light"],
    ["#7b7b7b", "dark"],
  ] as const)("on %s the words are %s", (color, ink) => {
    expect(markInk(color)).toBe(ink);
  });
});

describe("markProps", () => {
  test.each([
    ["#1e3a8a", { "data-ink": "light", style: { "--store-mark": "#1e3a8a" } }],
    ["#ffe600", { "data-ink": "dark", style: { "--store-mark": "#ffe600" } }],
    [
      "not a color",
      {
        "data-ink": "dark",
        style: { "--store-mark": PROMOTION_MARK_COLOR_DEFAULT },
      },
    ],
  ])("draws %j with its fill and the ink that reads on it", (color, props) => {
    expect(markProps(color)).toEqual(props);
  });
});
