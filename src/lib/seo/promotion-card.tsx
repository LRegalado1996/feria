import type { CSSProperties, ReactElement } from "react";

import { LOGO_BOX } from "@/lib/brand/logo";
import { buildLogoDataUrl } from "@/lib/brand/logo-svg";
import { drawnMarkColors, type MarkColors } from "@/lib/promotion/mark-color";
import { SHARE_CARD_SIZE } from "@/lib/seo/share-card";
import { contrastRatio } from "@/lib/utils/contrast";
import { STORE_THEME } from "@/styles/theme";

/** What a promotion's share card shows (FER-099). */
export interface PromotionCardWords extends MarkColors {
  /** Its name, already in capitals. */
  name: string;
  /**
   * Its photos as data addresses the renderer draws as they are, never one
   * it would fetch: the first four are drawn, in their order.
   */
  photos: readonly string[];
  /** Its rule as the language says it: "3 x $ 600", "3 for UYU 600". */
  rule: string;
}

const { height: CARD_HEIGHT, width: CARD_WIDTH } = SHARE_CARD_SIZE;
/** The photos take the card's right half; the words, the rest. */
const PHOTOS_WIDTH = CARD_WIDTH / 2;
/** Between two photos: the moss behind them shows, as a line. */
const PHOTO_GAP = 6;
const PADDING_X = 56;
const LOGO_WIDTH = 168;
const PILL_PADDING_X = 36;
/** The white ring around a pill whose fill is too close to the moss. */
const RING_WIDTH = 3;
/** The rule's size when it has all the room it wants. */
const RULE_SIZE_MAX = 132;
/** A name longer than this is set smaller, to fit its three lines. */
const NAME_LONG = 40;
const NAME_LINES = 3;

/**
 * About how wide the card's font (the renderer's Geist Regular) draws a
 * character, in ems, each class at its widest: spaces and stops, thin
 * letters, the widest letters and signs, then everything else, digits and
 * `$` among them. Measured on the font's own advance widths: the stops'
 * widest is `:` (0.297), the thin letters' `f` (0.395), the wide ones' `W`
 * (0.945) and everything else's `N` and `Ñ` (0.743).
 */
const EM_CLASSES: readonly [RegExp, number][] = [
  [/[\s.,:]/u, 0.3],
  [/[1Ifijlrt]/u, 0.4],
  [/[%@MWmw]/u, 0.95],
];
const EM_DEFAULT = 0.75;

/**
 * A text's characters as the font draws them: a letter and the accent
 * typed after it are one.
 */
const CHARACTERS = new Intl.Segmenter("es", { granularity: "grapheme" });

function ems(text: string): number {
  return [...CHARACTERS.segment(text)].reduce(
    (sum, { segment }) =>
      sum +
      (EM_CLASSES.find(([pattern]) => pattern.test(segment))?.[1] ??
        EM_DEFAULT),
    0
  );
}

/**
 * The rule's font size: as large as fits on one line in `room` pixels, at
 * most `RULE_SIZE_MAX`. The renderer cannot measure a text before drawing
 * it, so each character is counted at its class's widest: a rule is never
 * cut, at worst drawn a little smaller than it could be.
 */
export function ruleFontSize(rule: string, room: number): number {
  return Math.min(RULE_SIZE_MAX, Math.floor(room / Math.max(ems(rule), 1)));
}

/**
 * Whether the rule's pill needs a white ring to stand out from the moss
 * behind it: when its fill is too close to the moss to tell apart (under
 * the 3:1 WCAG asks of a shape's edge). The store's lime needs none.
 */
export function needsRing(markColor: string): boolean {
  return contrastRatio(markColor, STORE_THEME.contrast) < 3;
}

/**
 * A photo cropped to cover its tile, around its center. An image, not a
 * background: the renderer repeats a covering background by a pixel at
 * the tile's edge.
 */
function tile(source: string, width: number, height: number): ReactElement {
  return (
    // oxlint-disable-next-line next/no-img-element -- drawn by the PNG renderer, not a browser: there is no `next/image` and nothing to optimize
    <img
      alt=""
      data-testid="promotion-card-photo"
      height={height}
      src={source}
      style={{ objectFit: "cover", objectPosition: "center" }}
      width={width}
    />
  );
}

/**
 * The card's right half: one photo whole, two side by side, three as one
 * tall and two stacked, four as a square of four. `null` with none: the
 * words take the whole card.
 */
function photoGrid(photos: readonly string[]): ReactElement | null {
  const [first, second, third, fourth] = photos;
  const half = (PHOTOS_WIDTH - PHOTO_GAP) / 2;
  const halfHeight = (CARD_HEIGHT - PHOTO_GAP) / 2;
  const row: CSSProperties = { display: "flex", gap: PHOTO_GAP };

  if (first === undefined) {
    return null;
  }

  if (second === undefined) {
    return tile(first, PHOTOS_WIDTH, CARD_HEIGHT);
  }

  if (third === undefined) {
    return (
      <div style={row}>
        {tile(first, half, CARD_HEIGHT)}
        {tile(second, half, CARD_HEIGHT)}
      </div>
    );
  }

  if (fourth === undefined) {
    return (
      <div style={row}>
        {tile(first, half, CARD_HEIGHT)}
        <div style={{ ...row, flexDirection: "column" }}>
          {tile(second, half, halfHeight)}
          {tile(third, half, halfHeight)}
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...row, flexWrap: "wrap", width: PHOTOS_WIDTH }}>
      {tile(first, half, halfHeight)}
      {tile(second, half, halfHeight)}
      {tile(third, half, halfHeight)}
      {tile(fourth, half, halfHeight)}
    </div>
  );
}

/**
 * A promotion's share card (FER-099), as the renderer draws it, 1200 × 630:
 * on the moss of the store's header, the logo, then the rule as large as
 * it fits in the promotion's own colors (its mark's: the lime with the ink
 * by default), then its name; on the right, the first photos of its
 * articles. The renderer has one face, Geist Regular: the rule and the
 * name are drawn heavier with an outline of their own color. A stored
 * color that is not `#rrggbb` is drawn as the store's lime or ink
 * (`drawnMarkColors`), so nothing else reaches a style.
 */
export function promotionCardElement(card: PromotionCardWords): ReactElement {
  const { markColor, markTextColor } = drawnMarkColors(card);
  const photos = photoGrid(card.photos);
  const ringed = needsRing(markColor);
  // The rule's room: its column, less the column's margins and the pill's
  // own padding and ring.
  const room =
    (photos ? CARD_WIDTH - PHOTOS_WIDTH : CARD_WIDTH) -
    2 * PADDING_X -
    2 * PILL_PADDING_X -
    (ringed ? 2 * RING_WIDTH : 0);
  const ruleSize = ruleFontSize(card.rule, room);
  const nameSize = card.name.length > NAME_LONG ? 36 : 42;

  return (
    <div
      style={{
        background: STORE_THEME.contrast,
        display: "flex",
        height: "100%",
        width: "100%",
      }}
    >
      <div
        style={{
          display: "flex",
          flex: 1,
          flexDirection: "column",
          justifyContent: "space-between",
          padding: `52px ${String(PADDING_X)}px 56px`,
        }}
      >
        {/* oxlint-disable-next-line next/no-img-element -- drawn by the PNG renderer, not a browser: there is no `next/image` and nothing to optimize */}
        <img
          alt=""
          height={Math.round((LOGO_WIDTH * LOGO_BOX.height) / LOGO_BOX.width)}
          src={buildLogoDataUrl({ colorway: "accent", variant: "full" })}
          width={LOGO_WIDTH}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div
            data-testid="promotion-card-rule"
            style={{
              alignSelf: "flex-start",
              background: markColor,
              ...(ringed
                ? {
                    border: `${String(RING_WIDTH)}px solid ${STORE_THEME.background}`,
                  }
                : {}),
              borderRadius: 999,
              color: markTextColor,
              display: "flex",
              fontSize: ruleSize,
              lineHeight: 1,
              overflow: "hidden",
              padding: `${String(Math.round(ruleSize * 0.2))}px ${String(PILL_PADDING_X)}px ${String(Math.round(ruleSize * 0.24))}px`,
              WebkitTextStroke: `${String(Math.max(2, Math.round(ruleSize / 26)))}px ${markTextColor}`,
              whiteSpace: "nowrap",
            }}
          >
            {card.rule}
          </div>
          <div
            data-testid="promotion-card-name"
            style={{
              color: STORE_THEME.background,
              display: "block",
              fontSize: nameSize,
              lineClamp: NAME_LINES,
              lineHeight: 1.1,
              WebkitTextStroke: `1.4px ${STORE_THEME.background}`,
            }}
          >
            {card.name}
          </div>
        </div>
      </div>
      {photos}
    </div>
  );
}
