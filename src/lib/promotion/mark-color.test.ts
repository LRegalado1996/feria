import { describe, expect, test } from "vitest";

import {
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_TEXT_COLOR_DEFAULT,
} from "@/lib/schemas/promotion";

import { drawnMarkColors, markProps } from "./mark-color";

const NAVY = "#1e3a8a";
const WHITE = "#ffffff";

describe("markProps", () => {
  test.each([
    ["navy with white words", NAVY, WHITE],
    // Nothing is corrected: a pair that reads badly shows as picked.
    ["the lime with white words, as picked", "#c8f31d", WHITE],
    ["white with navy words", WHITE, NAVY],
  ])("draws %s", (_case, markColor, markTextColor) => {
    expect(markProps({ markColor, markTextColor })).toEqual({
      style: { "--store-mark": markColor, "--store-mark-ink": markTextColor },
    });
  });

  test.each(["red", "#1E3A8A", "#123", "", "url(https://x.example/a.png)"])(
    "draws a stored %j as the store's lime and ink, so nothing else reaches style",
    (stored) => {
      expect(markProps({ markColor: stored, markTextColor: stored })).toEqual({
        style: {
          "--store-mark": PROMOTION_MARK_COLOR_DEFAULT,
          "--store-mark-ink": PROMOTION_MARK_TEXT_COLOR_DEFAULT,
        },
      });
    }
  );

  test.each([
    [
      "the words",
      { markColor: NAVY, markTextColor: "white" },
      {
        "--store-mark": NAVY,
        "--store-mark-ink": PROMOTION_MARK_TEXT_COLOR_DEFAULT,
      },
    ],
    [
      "the fill",
      { markColor: "navy", markTextColor: WHITE },
      {
        "--store-mark": PROMOTION_MARK_COLOR_DEFAULT,
        "--store-mark-ink": WHITE,
      },
    ],
  ])(
    "falls back for %s alone, keeping the other color",
    (_case, colors, style) => {
      expect(markProps(colors)).toEqual({ style });
    }
  );
});

describe("drawnMarkColors", () => {
  test("keeps the colors picked", () => {
    expect(drawnMarkColors({ markColor: NAVY, markTextColor: WHITE })).toEqual({
      markColor: NAVY,
      markTextColor: WHITE,
    });
  });

  test("starts each color that is not #rrggbb from its default", () => {
    expect(drawnMarkColors({ markColor: "", markTextColor: "white" })).toEqual({
      markColor: PROMOTION_MARK_COLOR_DEFAULT,
      markTextColor: PROMOTION_MARK_TEXT_COLOR_DEFAULT,
    });
  });
});
