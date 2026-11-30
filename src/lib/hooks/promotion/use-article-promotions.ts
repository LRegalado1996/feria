import { useQuery } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/client";

/**
 * The store's promotions for one article's form (FER-090), saying which
 * hold it: where the article joins or leaves them.
 */
export function useArticlePromotions(productId: number) {
  return useQuery(
    orpc.promotion.forArticle.queryOptions({ input: { productId } })
  );
}

/** One row of what `promotion.forArticle` answers. */
export type ArticlePromotion = NonNullable<
  ReturnType<typeof useArticlePromotions>["data"]
>["promotions"][number];
