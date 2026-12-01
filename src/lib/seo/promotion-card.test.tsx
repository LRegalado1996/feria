import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { buildLogoDataUrl } from "@/lib/brand/logo-svg";
import { STORE_THEME } from "@/styles/theme";

import {
  needsRing,
  type PromotionCardWords,
  promotionCardElement,
  ruleFontSize,
} from "./promotion-card";

/** The space a formatted price keeps between the currency and the amount. */
const NBSP = " ";
const RULE = `3 x $${NBSP}600`;
const LIME = "#c8f31d";
const INK = "#15160f";
/** Beside the photos, what the rule's pill has between the card's margins. */
const ROOM_BESIDE_PHOTOS = 416;
/** With no photo, the whole card's width between them. */
const ROOM_ALONE = 1016;

function photosOf(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `data:image/jpeg;base64,${String(index)}`
  );
}

/** The card as the renderer gets it, drawn into the document to read it. */
function setup(overrides: Partial<PromotionCardWords> = {}) {
  const card: PromotionCardWords = {
    markColor: LIME,
    markTextColor: INK,
    name: "PROMO FERIA 3 X 600",
    photos: photosOf(4),
    rule: RULE,
    ...overrides,
  };
  const { container } = render(promotionCardElement(card));
  const root = container.firstElementChild;

  if (!(root instanceof HTMLElement)) {
    throw new TypeError("The card drew no element");
  }

  return {
    card,
    name: screen.getByTestId("promotion-card-name"),
    photos: () =>
      screen
        .queryAllByTestId("promotion-card-photo")
        .map((photo) => [
          photo.getAttribute("src"),
          Number(photo.getAttribute("width")),
          Number(photo.getAttribute("height")),
        ]),
    root,
    rule: screen.getByTestId("promotion-card-rule"),
  };
}

describe("ruleFontSize", () => {
  test.each([
    [
      "beside the photos, as large as its characters fit",
      ROOM_BESIDE_PHOTOS,
      77,
    ],
    ["one pixel short of the largest size", 712, 131],
    ["at the largest size", 713, 132],
    ["alone on the card, never past the largest size", ROOM_ALONE, 132],
  ])("draws a rule %s", (_case, room, size) => {
    expect(ruleFontSize(RULE, room)).toBe(size);
  });

  test("draws a longer rule smaller, so it never leaves its pill", () => {
    expect(ruleFontSize(`3 for UYU${NBSP}600`, ROOM_BESIDE_PHOTOS)).toBe(54);
    expect(ruleFontSize(`10 x $${NBSP}12.500,50`, ROOM_BESIDE_PHOTOS)).toBe(45);
  });

  // Advance widths of Geist Regular, the renderer's font, in ems: the
  // widest of each class and those a rule is written with.
  test.each([
    [":", 0.297],
    ["f", 0.395],
    ["J", 0.597],
    ["0", 0.663],
    ["U", 0.689],
    ["D", 0.694],
    ["N", 0.743],
    ["Ñ", 0.743],
    ["%", 0.802],
    ["@", 0.906],
    ["W", 0.945],
  ])(
    "never counts %s narrower than the font draws it (%s em), so a rule with it is never cut",
    (character, width) => {
      const text = character.repeat(100);

      expect(ruleFontSize(text, 5000)).toBeLessThanOrEqual(
        Math.floor(5000 / (100 * width))
      );
    }
  );
});

describe("needsRing", () => {
  test.each([
    ["the store's lime", LIME, false],
    ["a grey just past 3:1 against the moss (3.05)", "#727272", false],
    ["a grey just under it (2.96)", "#707070", true],
    ["a navy", "#1e3a8a", true],
    ["the moss itself", STORE_THEME.contrast, true],
  ])(
    "tells whether %s needs a ring to stand out from the moss",
    (_case, color, ring) => {
      expect(needsRing(color)).toBe(ring);
    }
  );
});

describe("promotionCardElement", () => {
  test("draws, on the moss of the store's header, the brand's logo, the rule in the promotion's own colors and its name in white", () => {
    const { name, root, rule } = setup();

    expect(root.style.background).toBe(STORE_THEME.contrast);
    expect(root.querySelector("img")?.getAttribute("src")).toBe(
      buildLogoDataUrl({ colorway: "accent", variant: "full" })
    );
    // Word for word: the price keeps its no-break space.
    expect(rule.textContent).toBe(RULE);
    expect(rule.style.background).toBe(LIME);
    expect(rule.style.color).toBe(INK);
    // Nothing around the lime: it stands out from the moss on its own.
    expect(rule.style.border).toBe("");
    expect(name.textContent).toBe("PROMO FERIA 3 X 600");
    expect(name.style.color).toBe(STORE_THEME.background);
  });

  test("draws the rule as large as it fits beside the photos, and larger with none to make room for", () => {
    expect(setup().rule.style.fontSize).toBe("77px");
  });

  test("with no photo, the words take the whole card and the rule its largest size", () => {
    const { photos, rule } = setup({ photos: [] });

    expect(photos()).toEqual([]);
    expect(rule.style.fontSize).toBe("132px");
  });

  test("draws the colors the promotion's editor picked, a navy fill and white words, ringed in white on the moss", () => {
    const { rule } = setup({ markColor: "#1e3a8a", markTextColor: "#ffffff" });

    expect(rule.style.background).toBe("#1e3a8a");
    expect(rule.style.color).toBe("#ffffff");
    expect(rule.style.border).toBe(`3px solid ${STORE_THEME.background}`);
  });

  test("a ringed pill leaves its ring out of the rule's room: a navy rule is drawn smaller than a lime one", () => {
    const ringed = setup({ markColor: "#1e3a8a", markTextColor: "#ffffff" });

    // 416 px less the ring's 3 px on each side, at 5.4 ems.
    expect(ringed.rule.style.fontSize).toBe("75px");
  });

  test("a stored color that is not #rrggbb is drawn as the store's lime and ink, never reaching the style", () => {
    const { rule } = setup({
      markColor: "red; background: url(x)",
      markTextColor: "blue",
    });

    expect(rule.style.background).toBe(LIME);
    expect(rule.style.color).toBe(INK);
  });

  test.each([
    ["one photo whole", 1, [[600, 630]]],
    [
      "two side by side",
      2,
      [
        [297, 630],
        [297, 630],
      ],
    ],
    [
      "three as one tall and two stacked",
      3,
      [
        [297, 630],
        [297, 312],
        [297, 312],
      ],
    ],
    [
      "four as a square of four",
      4,
      [
        [297, 312],
        [297, 312],
        [297, 312],
        [297, 312],
      ],
    ],
    [
      "never more than four",
      6,
      [
        [297, 312],
        [297, 312],
        [297, 312],
        [297, 312],
      ],
    ],
  ])("on its right half, draws %s, in their order", (_case, count, sizes) => {
    const { photos } = setup({ photos: photosOf(count) });

    expect(photos()).toEqual(
      sizes.map(([width, height], index) => [
        `data:image/jpeg;base64,${String(index)}`,
        width,
        height,
      ])
    );
  });

  test.each([
    ["a name of 40 characters", "A".repeat(40), "42px"],
    ["a longer one, smaller", "A".repeat(41), "36px"],
  ])("sets %s at its size, at most three lines", (_case, text, size) => {
    const { name } = setup({ name: text });

    expect(name.style.fontSize).toBe(size);
    expect(name.style.getPropertyValue("line-clamp")).toBe("3");
  });
});
