import type { CSSProperties } from "react";

import {
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_COLOR_PATTERN,
  PROMOTION_MARK_TEXT_COLOR_DEFAULT,
} from "@/lib/schemas/promotion";

/** A promotion's mark colors, as its editor picked them (FER-092). */
export interface MarkColors {
  /** The mark's fill. */
  markColor: string;
  /** Its words' color. */
  markTextColor: string;
}

/** A stored color as it is drawn: itself when `#rrggbb`, else `fallback`. */
function drawn(color: string, fallback: string): string {
  return PROMOTION_MARK_COLOR_PATTERN.test(color) ? color : fallback;
}

/**
 * A promotion's mark colors as they are drawn and edited: each the stored
 * one when it is `#rrggbb`, else the store's lime or ink. A read from a
 * build without them (a tab whose deployment pin was dropped, after a
 * rollback) starts the editor from the defaults, never from a field its form
 * would refuse.
 */
export function drawnMarkColors(colors: MarkColors): MarkColors {
  return {
    markColor: drawn(colors.markColor, PROMOTION_MARK_COLOR_DEFAULT),
    markTextColor: drawn(
      colors.markTextColor,
      PROMOTION_MARK_TEXT_COLOR_DEFAULT
    ),
  };
}

type MarkStyle = CSSProperties &
  Record<"--store-mark" | "--store-mark-ink", string>;

/**
 * What a promotion's mark (`StoreBadge`'s `mark` tone, and the pills that
 * carry its rule) spreads on its element: its fill as `--store-mark` and its
 * words' color as `--store-mark-ink`, which the storefront's classes read.
 * Each is the color the promotion's editor picked, never corrected: what the
 * admin picks is what shows. A stored value that is not a `#rrggbb` color is
 * drawn as the store's lime or ink, so nothing else reaches `style`.
 */
export function markProps(colors: MarkColors): { style: MarkStyle } {
  const { markColor, markTextColor } = drawnMarkColors(colors);

  return {
    style: { "--store-mark": markColor, "--store-mark-ink": markTextColor },
  };
}
