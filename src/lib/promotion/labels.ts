import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import {
  type Currency,
  formatCalendarDay,
  formatPrice,
} from "@/lib/utils/format";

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
