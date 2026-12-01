import { cva } from "class-variance-authority";

import { useDictionary } from "@/lib/hooks/i18n";
import { cn } from "@/lib/utils";

/** Each state's chip: green once the list is out on the store. */
const collectionStatusChipVariants = cva("rounded-full px-2 py-0.5 text-xs", {
  variants: {
    status: {
      draft: "bg-muted text-muted-foreground",
      // emerald-800 on emerald-100 is 6.8:1, emerald-300 on emerald-950 9.6:1.
      published:
        "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    },
  },
});

export interface CollectionStatusChipProps {
  className?: string;
  isPublished: boolean;
}

/**
 * Whether a list is out on the store (FER-095), as a chip with its word:
 * "Publicada" in green, "Borrador" in grey. The word carries the state,
 * never the color alone.
 */
function CollectionStatusChip({
  className,
  isPublished,
}: CollectionStatusChipProps) {
  const { lists: copy } = useDictionary();
  const status = isPublished ? "published" : "draft";

  return (
    <span
      className={cn(collectionStatusChipVariants({ status }), className)}
      data-slot="collection-status-chip"
      data-status={status}
      data-testid="collection-status"
    >
      {isPublished ? copy.published : copy.draft}
    </span>
  );
}

export { CollectionStatusChip, collectionStatusChipVariants };
