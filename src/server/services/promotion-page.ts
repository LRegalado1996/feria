import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { coverOf, imageOf } from "@/lib/catalog/cover";
import type { Locale } from "@/lib/i18n/config";
import { pickTranslation } from "@/lib/i18n/pick-translation";
import type { Currency } from "@/lib/utils/format";
import type { DatabaseClient } from "@/server/db";
import {
  product,
  promotion,
  promotionProduct,
  promotionTranslation,
} from "@/server/db/schema";
import { loadCards, storeOrderRank } from "@/server/services/catalog";
import { runsOn } from "@/server/services/promotion";

interface StoreScope {
  storeId: number;
}

/**
 * The page of the store's promotion at `slug` (FER-093), while it runs on
 * `today` (the business day in the store's time zone), or `null`: one
 * paused, not started or over is no page to the public. Its name, lead and
 * terms in `locale` (Spanish when it has none there, `lang` saying which),
 * its cover described by its own words or its name, its rule, and the
 * cards of its published articles in the store's own order of the day
 * (FER-019: the featured first, then the day's shuffle), as the catalog
 * shows them.
 */
export async function getPromotionPage(
  db: DatabaseClient,
  {
    currencyCode,
    locale,
    slug,
    storeId,
    today,
  }: StoreScope & {
    currencyCode: Currency;
    locale: Locale;
    slug: string;
    today: string;
  }
) {
  const [found] = await db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      coverHeight: promotion.coverHeight,
      coverPhoneHeight: promotion.coverPhoneHeight,
      coverPhoneUrl: promotion.coverPhoneUrl,
      coverPhoneWidth: promotion.coverPhoneWidth,
      coverUrl: promotion.coverUrl,
      coverWidth: promotion.coverWidth,
      id: promotion.id,
      kind: promotion.kind,
      slug: promotion.slug,
    })
    .from(promotion)
    .where(
      and(
        eq(promotion.storeId, storeId),
        eq(promotion.slug, slug),
        runsOn(today)
      )
    );

  // Only the combo kind has a page today.
  if (
    !found ||
    found.kind !== "bundle_price" ||
    found.bundleQuantity === null ||
    found.bundlePriceAmount === null
  ) {
    return null;
  }

  const texts = await db
    .select({
      coverAlt: promotionTranslation.coverAlt,
      description: promotionTranslation.description,
      locale: promotionTranslation.locale,
      name: promotionTranslation.name,
      terms: promotionTranslation.terms,
    })
    .from(promotionTranslation)
    .where(eq(promotionTranslation.promotionId, found.id));
  const text = pickTranslation(texts, locale);
  const members = await db
    .select({ id: product.id })
    .from(promotionProduct)
    .innerJoin(product, eq(product.id, promotionProduct.productId))
    .where(
      and(
        eq(promotionProduct.promotionId, found.id),
        eq(product.storeId, storeId),
        eq(product.status, "published")
      )
    )
    .orderBy(asc(storeOrderRank(today)), asc(product.id));
  const name = text?.name ?? "";

  return {
    articles: await loadCards(db, {
      currencyCode,
      ids: members.map((member) => member.id),
      locale,
    }),
    bundlePriceAmount: found.bundlePriceAmount,
    bundleQuantity: found.bundleQuantity,
    cover: coverOf(
      {
        computer: imageOf(found.coverUrl, found.coverWidth, found.coverHeight),
        phone: imageOf(
          found.coverPhoneUrl,
          found.coverPhoneWidth,
          found.coverPhoneHeight
        ),
      },
      text?.coverAlt ?? null,
      name
    ),
    description: text?.description ?? null,
    lang: text?.locale ?? locale,
    name,
    slug: found.slug,
    terms: text?.terms ?? null,
  };
}

export type PromotionPage = NonNullable<
  Awaited<ReturnType<typeof getPromotionPage>>
>;

/**
 * The pages of the store's promotions that run on `today`, for the sitemap
 * and `llms.txt` (FER-093): each one's address, name in `locale` (Spanish
 * when it has none there) and when it last changed.
 */
export async function listRunningPromotionPages(
  db: DatabaseClient,
  { locale, storeId, today }: StoreScope & { locale: Locale; today: string }
) {
  const rows = await db
    .select({
      id: promotion.id,
      slug: promotion.slug,
      updatedAt: promotion.updatedAt,
    })
    .from(promotion)
    .where(and(eq(promotion.storeId, storeId), runsOn(today)))
    .orderBy(desc(promotion.id));
  const texts =
    rows.length === 0
      ? []
      : await db
          .select({
            locale: promotionTranslation.locale,
            name: promotionTranslation.name,
            promotionId: promotionTranslation.promotionId,
          })
          .from(promotionTranslation)
          .where(
            inArray(
              promotionTranslation.promotionId,
              rows.map((row) => row.id)
            )
          );

  return rows.map((row) => ({
    name:
      pickTranslation(
        texts.filter((text) => text.promotionId === row.id),
        locale
      )?.name ?? "",
    slug: row.slug,
    updatedAt: row.updatedAt,
  }));
}
