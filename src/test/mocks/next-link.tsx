import type { ComponentProps } from "react";

interface LinkDoubleProps extends ComponentProps<"a"> {
  prefetch?: boolean | "auto" | null;
  scroll?: boolean;
}

/**
 * `next/link` as the anchor it renders, with the `prefetch` it was handed
 * written on it (`data-link-prefetch`): the real one leaves no trace of it.
 */
export function LinkDouble({
  children,
  prefetch,
  scroll: _scroll,
  ...props
}: LinkDoubleProps) {
  return (
    <a data-link-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  );
}

/** What each article card on screen has the browser fetch ahead, in order. */
export function cardPrefetches(): (string | undefined)[] {
  return [
    ...document.querySelectorAll<HTMLAnchorElement>(
      '[data-slot="store-article-card"] a'
    ),
  ].map((link) => link.dataset.linkPrefetch);
}
