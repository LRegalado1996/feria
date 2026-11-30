import { cva } from "class-variance-authority";

import { useDictionary } from "@/lib/hooks/i18n";
import type { PromotionState } from "@/lib/schemas/promotion";
import { cn } from "@/lib/utils";

/** Each state's chip: green only while the cart applies it. */
const promotionStateChipVariants = cva("rounded-full px-2 py-0.5 text-xs", {
  variants: {
    state: {
      ended: "bg-muted text-muted-foreground",
      paused: "bg-muted text-muted-foreground",
      running:
        "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
      scheduled: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
    } satisfies Record<PromotionState, string>,
  },
});

export interface PromotionStateChipProps {
  className?: string;
  state: PromotionState;
}

/**
 * Where a promotion stands (FER-090), as a chip with its word: running
 * ("Activa") in green, the only state in which the cart applies it;
 * scheduled in blue; paused or ended in grey. The word carries the state,
 * never the color alone.
 */
function PromotionStateChip({ className, state }: PromotionStateChipProps) {
  const { promotions: copy } = useDictionary();

  return (
    <span
      className={cn(promotionStateChipVariants({ state }), className)}
      data-slot="promotion-state-chip"
      data-state={state}
      data-testid="promotion-state"
    >
      {copy.states[state]}
    </span>
  );
}

export { PromotionStateChip, promotionStateChipVariants };
