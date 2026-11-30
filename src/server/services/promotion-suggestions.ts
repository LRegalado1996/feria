import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  lte,
  notInArray,
  sql,
} from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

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
 * answers no articles. However many promotions are asked, the same reads:
 * the promotions, the cart's categories, every promotion's articles at
 * once, and their cards once.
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

  // Each article's place in its own promotion's row, so the limit holds
  // per promotion in the database: one over the whole catalog still sends
  // six. A subquery is SQL wherever it runs, so it is built apart from `db`.
  const ranked = new QueryBuilder()
    .select({
      id: product.id,
      place:
        sql<number>`row_number() over (partition by ${promotionProduct.promotionId} order by ${sql.join(order, sql`, `)})`.as(
          "place"
        ),
      promotionId: promotionProduct.promotionId,
    })
    .from(promotionProduct)
    .innerJoin(product, eq(product.id, promotionProduct.productId))
    .where(
      and(
        inArray(
          promotionProduct.promotionId,
          running.map((row) => row.id)
        ),
        eq(product.storeId, storeId),
        eq(product.status, "published"),
        eq(product.isAvailable, true),
        notInArray(product.id, cartIds)
      )
    )
    .as("ranked");
  const members = await db
    .select({ id: ranked.id, promotionId: ranked.promotionId })
    .from(ranked)
    .where(lte(ranked.place, PROMOTION_SUGGESTIONS_MAX))
    .orderBy(asc(ranked.promotionId), asc(ranked.place));
  const idsOf = new Map<number, number[]>();

  for (const member of members) {
    idsOf.set(member.promotionId, [
      ...(idsOf.get(member.promotionId) ?? []),
      member.id,
    ]);
  }

  const cards = new Map(
    (
      await loadCards(db, {
        currencyCode,
        // An article in two of the promotions is read once.
        ids: [...new Set(members.map((member) => member.id))],
        locale,
        storeId,
        today,
      })
    ).map((card) => [card.id, card])
  );

  return running.map(({ id }) => ({
    // Read again by the cards: one sold out meanwhile is not offered.
    articles: (idsOf.get(id) ?? []).flatMap((productId) => {
      const card = cards.get(productId);

      return card?.isAvailable ? [card] : [];
    }),
    promotionId: id,
  }));
}

export type PromotionSuggestions = Awaited<
  ReturnType<typeof listPromotionSuggestions>
>;
