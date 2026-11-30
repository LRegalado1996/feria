import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { PRICE_MINOR_UNITS, PRODUCT_PRICE_MAX } from "@/lib/schemas/catalog";
import {
  PROMOTION_BUNDLE_QUANTITY_MAX,
  PROMOTION_BUNDLE_QUANTITY_MIN,
} from "@/lib/schemas/promotion";
import {
  type Currency,
  formatCalendarDay,
  formatPrice,
} from "@/lib/utils/format";

/**
 * The rule an admin is typing (FER-090), in minor units, while it reads as
 * one the form takes: a whole number of articles within the limits and a
 * price of whole cents, from one cent to an article's highest price.
 * `null` otherwise, so a preview never says "1 x $ 600" or "3 x $ 0" for
 * a rule the form will refuse.
 */
export function typedBundle(
  price: number | null,
  quantity: number | null
): { bundlePriceAmount: number; bundleQuantity: number } | null {
  if (
    price === null ||
    quantity === null ||
    !Number.isInteger(quantity) ||
    quantity < PROMOTION_BUNDLE_QUANTITY_MIN ||
    quantity > PROMOTION_BUNDLE_QUANTITY_MAX
  ) {
    return null;
  }

  const cents = price * PRICE_MINOR_UNITS;
  const amount = Math.round(cents);

  // The form's own price rules (`formPrice`), NaN failing each of them.
  if (
    !(amount >= 1 && amount <= PRODUCT_PRICE_MAX) ||
    Math.abs(cents - amount) >= 1e-6
  ) {
    return null;
  }

  return { bundlePriceAmount: amount, bundleQuantity: quantity };
}

/**
 * A combo's rule as the language says it, from the dictionary's template:
 * "3 x $ 600" in Spanish, "3 for UYU 600" in English. A promotion of no
 * combo kind (none yet) has no rule to say: `""`.
 */
export function bundleLabel(
  rule: { bundlePriceAmount: number | null; bundleQuantity: number | null },
  {
    currency,
    locale,
    template,
  }: {
    currency: Currency;
    locale: Locale;
    /** `{quantity}` and `{price}`: `promotions.bundle`. */
    template: string;
  }
): string {
  if (rule.bundleQuantity === null || rule.bundlePriceAmount === null) {
    return "";
  }

  return interpolate(template, {
    price: formatPrice(rule.bundlePriceAmount, currency, locale),
    quantity: String(rule.bundleQuantity),
  });
}

/**
 * The days a promotion runs, as the language says them ("Del 5 dic 2026
 * al 5 ene 2027"), from the dictionary's four phrasings: both days, the
 * first or the last alone, or none.
 */
export function daysLabel(
  days: { endsOn: string | null; startsOn: string | null },
  {
    copy,
    locale,
  }: {
    copy: { both: string; from: string; none: string; to: string };
    locale: Locale;
  }
): string {
  const from =
    days.startsOn === null ? null : formatCalendarDay(days.startsOn, locale);
  const to =
    days.endsOn === null ? null : formatCalendarDay(days.endsOn, locale);

  if (from !== null && to !== null) {
    return interpolate(copy.both, { from, to });
  }

  if (from !== null) {
    return interpolate(copy.from, { from });
  }

  return to === null ? copy.none : interpolate(copy.to, { to });
}
