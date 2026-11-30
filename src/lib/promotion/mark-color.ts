import type { CSSProperties } from "react";

import {
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_COLOR_PATTERN,
} from "@/lib/schemas/promotion";
import { STORE_THEME } from "@/styles/theme";

/** A `#rrggbb` color's relative luminance, as WCAG 2 reads it. */
function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast ratio of two `#rrggbb` colors, from 1 to 21 (WCAG 2). */
export function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);

  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * A promotion's mark color as it is drawn: the stored one, or the store's
 * lime when it is not a `#rrggbb` color, so nothing else reaches `style`.
 */
export function markColorOf(color: string): string {
  return PROMOTION_MARK_COLOR_PATTERN.test(color)
    ? color
    : PROMOTION_MARK_COLOR_DEFAULT;
}

/**
 * The ink a mark's words take on `color` (FER-092): the store's ink or its
 * white, whichever contrasts more with it; the ink on a tie.
 */
export function markInk(color: string): "dark" | "light" {
  const fill = markColorOf(color);

  return contrastRatio(fill, STORE_THEME.background) >
    contrastRatio(fill, STORE_THEME.foreground)
    ? "light"
    : "dark";
}

type MarkStyle = CSSProperties & Record<"--store-mark", string>;

/**
 * What a promotion's mark (`StoreBadge`'s `mark` tone, and the pills that
 * carry its rule) spreads on its element: its fill, the promotion's color,
 * as `--store-mark`, and which ink reads on it as `data-ink`, which the
 * storefront's components turn into their ink or their white.
 */
export function markProps(color: string): {
  "data-ink": "dark" | "light";
  style: MarkStyle;
} {
  const fill = markColorOf(color);

  return { "data-ink": markInk(fill), style: { "--store-mark": fill } };
}
