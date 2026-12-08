import type { Locale } from "@/lib/i18n/config";
import { type Currency, formatInteger } from "@/lib/utils/format";

/**
 * What the store promises a shopper (FER-103), as Lucas decided it on
 * 2026-12-04. One home for each figure: the policy pages' words
 * (`src/content/{es,en}/policies.ts`, through {@link policyValues}), the
 * line beside an article's buy action and the structured data search
 * engines read (`src/lib/seo/structured-data.ts`) all take them from here,
 * so a page never says one thing and the markup another.
 */

/** The days a shopper has to exchange an article, from receiving it. */
export const EXCHANGE_WINDOW_DAYS = 30;

/** The currency the free delivery's amount is in: the store's pesos. */
export const FREE_DELIVERY_CURRENCY = "UYU" satisfies Currency;

/**
 * The order's amount from which the store delivers at no cost, in minor
 * units: $ 1.000.
 */
export const FREE_DELIVERY_FROM_AMOUNT = 100_000;

/** The country the store sells and takes exchanges in (ISO 3166-1). */
export const POLICY_COUNTRY = "UY";

/**
 * The only region the store delivers to: Montevideo, as ISO 3166-2 writes
 * a subdivision without its country (`UY-MO`), the form search engines
 * take a region in.
 */
export const DELIVERY_REGION = "MO";

/** The day the terms and conditions last changed, a calendar day. */
export const TERMS_UPDATED_ON = "2026-12-04";

/**
 * Whether an article at this price alone already makes an order the store
 * delivers at no cost: priced in pesos, at the amount or over it. Under
 * it the delivery's cost depends on the area, and in another currency
 * nothing was promised, so nobody may state a rate.
 */
export function deliversFree(price: {
  amount: number;
  currency: Currency;
}): boolean {
  return (
    price.currency === FREE_DELIVERY_CURRENCY &&
    price.amount >= FREE_DELIVERY_FROM_AMOUNT
  );
}

/**
 * The figures the policies' words take (`{days}`, `{amount}`), written as
 * `locale` writes them: `30` and `1.000` in Spanish, `1,000` in English.
 * The amount's sign stays in the words.
 */
export function policyValues(locale: Locale): { amount: string; days: number } {
  return {
    // Minor units to pesos: the amount is whole.
    amount: formatInteger(FREE_DELIVERY_FROM_AMOUNT / 100, locale),
    days: EXCHANGE_WINDOW_DAYS,
  };
}
