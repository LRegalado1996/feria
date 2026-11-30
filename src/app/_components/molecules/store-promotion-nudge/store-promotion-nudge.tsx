import { Gift } from "lucide-react";

import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel } from "@/lib/promotion/labels";
import { cn } from "@/lib/utils";
import { type Currency, formatInteger } from "@/lib/utils/format";

/** A promotion one more of its articles would give another combo of. */
export interface StorePromotionNudgeItem {
  /** The combos the cart would then have. */
  bundles: number;
  promotion: {
    bundlePriceAmount: number;
    bundleQuantity: number;
    id: number;
  };
}

export interface StorePromotionNudgeProps {
  className?: string;
  /** The cart's currency, once its prices are known; until then, no message. */
  currency: Currency | undefined;
  nudges: readonly StorePromotionNudgeItem[];
}

/**
 * The push toward one more article (FER-091, Lucas's words of 2026-11-26):
 * only while one article is missing to complete a combo, "Agregá un
 * artículo más y aprovechá la promo de 3 x $ 600", or "… 2 promos de 3 x
 * $ 600" once there is one already. In the store's accent, never red. The
 * region is always there, empty without a message (and before the cart's
 * prices are known), so a message that appears as the cart changes, the
 * first one too, is announced.
 */
function StorePromotionNudge({
  className,
  currency,
  nudges,
}: StorePromotionNudgeProps) {
  const copy = useDictionary().storefront.cart.promotions;
  const locale = useLocale();

  return (
    <div
      aria-live="polite"
      // Empty, it takes no room; never hidden, or a message that appears
      // in it would not be announced.
      className={cn("grid gap-2", className)}
      data-slot="store-promotion-nudge"
      data-testid="store-promotion-nudges"
    >
      {currency === undefined
        ? null
        : nudges.map(({ bundles, promotion }) => {
            const rule = bundleLabel(promotion, {
              currency,
              locale,
              template: copy.rule,
            });

            return (
              <p
                className="flex items-start gap-2 bg-store-accent px-3 py-2.5 text-sm font-semibold text-store-foreground"
                data-testid="store-promotion-nudge"
                key={promotion.id}
              >
                <Gift aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {bundles > 1
                  ? interpolate(copy.nudge, {
                      count: formatInteger(bundles, locale),
                      rule,
                    })
                  : interpolate(copy.nudgeOne, { rule })}
              </p>
            );
          })}
    </div>
  );
}

export { StorePromotionNudge };
