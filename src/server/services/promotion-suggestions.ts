import { and, asc, eq, inArray, isNotNull, notInArray, sql } from "drizzle-orm";

import type { Locale } from "@/lib/i18n/config";
import type { Currency } from "@/lib/utils/format";
import type { DatabaseClient } from "@/server/db";
import { product, promotion, promotionProduct } from "@/server/db/schema";
import { loadCards, storeOrderRank } from "@/server/services/catalog";
import { runsOn } from "@/server/services/promotion";

/** How many articles one promotion's row suggests at most (FER-094). */
export const PROMOTION_SUGGESTIONS_MAX = 6;

/**
 * What the cart suggests to complete each of `promotionIds` (FER-094): of
 * them, the store's promotions running on `today` (the business day in the
 * store's time zone), in id order, each with up to
 * `PROMOTION_SUGGESTIONS_MAX` of its articles that can be bought (published
 * and available) and are not in the cart (`cartIds`), as cards: those of a
 * category an article of the cart is in first, then the rest, each part in
 * the store's own order of the day (FER-019). A promotion that does not
 * run, or another store's, is left out; one with nothing left to suggest
 * answers no articles.
 */
export async function listPromotionSuggestions(
  db: DatabaseClient,
  {
    cartIds,
    currencyCode,
    locale,
    promotionIds,
    storeId,
    today,
  }: {
    cartIds: number[];
    currencyCode: Currency;
    locale: Locale;
    promotionIds: number[];
    storeId: number;
    today: string;
  }
) {
  const running = await db
    .select({ id: promotion.id })
    .from(promotion)
    .where(
      and(
        eq(promotion.storeId, storeId),
        inArray(promotion.id, promotionIds),
        // Only the combo kind runs today; another would suggest its own way.
        eq(promotion.kind, "bundle_price"),
        runsOn(today)
      )
    )
    .orderBy(asc(promotion.id));

  if (running.length === 0) {
    return [];
  }

  const inCart = await db
    .select({ categoryId: product.categoryId })
    .from(product)
    .where(
      and(
        eq(product.storeId, storeId),
        inArray(product.id, cartIds),
        isNotNull(product.categoryId)
      )
    );
  const categoryIds = [
    ...new Set(
      inCart.flatMap((row) => (row.categoryId === null ? [] : [row.categoryId]))
    ),
  ];
  const order = [
    // An article of a category the cart already holds before the rest.
    ...(categoryIds.length === 0
      ? []
      : [
          sql`case when ${inArray(product.categoryId, categoryIds)} then 0 else 1 end`,
        ]),
    asc(storeOrderRank(today)),
    asc(product.id),
  ];

  return await Promise.all(
    running.map(async ({ id }) => {
      const members = await db
        .select({ id: product.id })
        .from(promotionProduct)
        .innerJoin(product, eq(product.id, promotionProduct.productId))
        .where(
          and(
            eq(promotionProduct.promotionId, id),
            eq(product.storeId, storeId),
            eq(product.status, "published"),
            eq(product.isAvailable, true),
            notInArray(product.id, cartIds)
          )
        )
        .orderBy(...order)
        .limit(PROMOTION_SUGGESTIONS_MAX);
      const cards = await loadCards(db, {
        currencyCode,
        ids: members.map((member) => member.id),
        locale,
        storeId,
        today,
      });

      return {
        // Read again by the cards: one sold out meanwhile is not offered.
        articles: cards.filter((card) => card.isAvailable),
        promotionId: id,
      };
    })
  );
}

export type PromotionSuggestions = Awaited<
  ReturnType<typeof listPromotionSuggestions>
>;
