import type { Locale } from "@/lib/i18n/config";
import { type Currency, formatPrice } from "@/lib/utils/format";

/**
 * What the store promises a shopper (FER-103), as Lucas decided it on
 * 2026-12-04. One home for each figure: the policy pages' words
 * (`src/content/{es,en}/policies.ts`, through {@link policyValues}), the
 * links beside an article's share button and the structured data search
 * engines read (`src/lib/seo/structured-data.ts`) all take them from here,
 * so a page never says one thing and the markup another.
 */

/** The days a shopper has to exchange an article, from receiving it. */
export const EXCHANGE_WINDOW_DAYS = 30;

/** The currency the free delivery's amount is in: the store's pesos. */
export const FREE_DELIVERY_CURRENCY = "UYU" satisfies Currency;

/**
 * The amount an order has to be over for the store to deliver it at no
 * cost, in minor units: $ 1.000. For the pages' words only: the structured
 * data states no shipping rate (`productWithOffer`).
 */
export const FREE_DELIVERY_OVER_AMOUNT = 100_000;

/** The country the store sells and takes exchanges in (ISO 3166-1). */
export const POLICY_COUNTRY = "UY";

/** The day the terms and conditions last changed, a calendar day. */
export const TERMS_UPDATED_ON = "2026-12-04";

/**
 * That day as an instant: noon in UTC, the same calendar day in the store's
 * time zone, for a formatter or a sitemap's date.
 */
export const TERMS_UPDATED_AT = new Date(`${TERMS_UPDATED_ON}T12:00:00Z`);

/**
 * The figures the policies' words take (`{days}`, `{amount}`), written as
 * `locale` writes them. The amount is a price like any other on the site,
 * from the one formatter: `$ 1.000` in Spanish, `UYU 1,000` in English.
 */
export function policyValues(locale: Locale): { amount: string; days: number } {
  return {
    amount: formatPrice(
      FREE_DELIVERY_OVER_AMOUNT,
      FREE_DELIVERY_CURRENCY,
      locale
    ),
    days: EXCHANGE_WINDOW_DAYS,
  };
}
