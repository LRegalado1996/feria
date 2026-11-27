import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

const storeBadgeVariants = cva(
  // A short notice on an article's tile, in the display face, an icon
  // beside its words at their height.
  "inline-flex items-center gap-1 px-2 py-1.5 font-display text-xs leading-none font-extrabold uppercase [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      tone: {
        // The page's white with the foreground on it, 18:1, so it reads on
        // the grey tile and on a photo alike: "Nuevo".
        plain: "bg-store-background text-store-foreground",
        // The accent with the ink on it, 14:1, never red: a promotion's
        // mark, "3 x $ 600" (FER-092).
        accent: "bg-store-accent text-store-foreground",
      },
    },
    defaultVariants: { tone: "plain" },
  }
);

export type StoreBadgeProps = ComponentProps<"span"> &
  VariantProps<typeof storeBadgeVariants>;

/**
 * A short notice on an article's tile: "Nuevo" in the page's white, or a
 * promotion's mark in the accent.
 */
function StoreBadge({ className, tone = "plain", ...props }: StoreBadgeProps) {
  return (
    <span
      className={cn(storeBadgeVariants({ tone }), className)}
      data-slot="store-badge"
      data-tone={tone}
      {...props}
    />
  );
}

export { StoreBadge, storeBadgeVariants };
