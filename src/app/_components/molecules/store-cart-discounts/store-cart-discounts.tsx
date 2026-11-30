import type { Dictionary } from "@/content";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel } from "@/lib/promotion/labels";
import { cn } from "@/lib/utils";
import { type Currency, formatInteger, formatPrice } from "@/lib/utils/format";

/** A promotion a cart or an order was priced with, and what it took off. */
export interface StoreCartDiscount {
  bundlePriceAmount: number | null;
  bundleQuantity: number | null;
  /** How many combos it made. */
  bundles: number;
  discountAmount: number;
  /** What tells it from the others of the list: its promotion. */
  id: string;
}

export interface StoreCartDiscountsProps {
  className?: string;
  /** Its words, handed in: the order's page renders on the server. */
  copy: Dictionary["storefront"]["cart"]["promotions"];
  currency: Currency;
  discounts: readonly StoreCartDiscount[];
  locale: Locale;
}

/**
 * What a cart's or an order's promotions take off its total (FER-091), one
 * line each above the total: "Promo 3 x $ 600 −$ 150", "2 promos de 3 x
 * $ 600 −$ 300". Nothing when there are none. It takes the colors of where
 * it sits: the panel's moss foot, or the checkout's and the order's white.
 */
function StoreCartDiscounts({
  className,
  copy,
  currency,
  discounts,
  locale,
}: StoreCartDiscountsProps) {
  if (discounts.length === 0) {
    return null;
  }

  return (
    <ul
      className={cn("flex flex-col gap-1", className)}
      data-slot="store-cart-discounts"
      data-testid="store-cart-discounts"
    >
      {discounts.map((discount) => {
        const rule = bundleLabel(discount, {
          currency,
          locale,
          template: copy.rule,
        });

        return (
          <li
            className="flex items-baseline justify-between gap-4 text-sm font-semibold"
            data-testid="store-cart-discount"
            key={discount.id}
          >
            <span>
              {discount.bundles > 1
                ? interpolate(copy.discountMany, {
                    count: formatInteger(discount.bundles, locale),
                    rule,
                  })
                : interpolate(copy.discount, { rule })}
            </span>
            <span className="shrink-0 tabular-nums">
              {interpolate(copy.discountAmount, {
                amount: formatPrice(discount.discountAmount, currency, locale),
              })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export { StoreCartDiscounts };
