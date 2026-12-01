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
 * One of the promotion's texts in `locale`, else in the language that has
 * it, with the language it is in: the lead and the terms fall back each on
 * their own, as a block's words do (FER-059), so an English page of a
 * promotion whose terms are only in Spanish still shows them.
 */
function textIn<Field extends "description" | "terms">(
  texts: readonly ({ locale: Locale } & Record<Field, string | null>)[],
  field: Field,
  locale: Locale
): { lang: Locale; text: string } | null {
  const withText = texts.filter((row) => row[field] !== null);
  const found =
    withText.find((row) => row.locale === locale) ?? withText[0] ?? null;
  const value = found?.[field] ?? null;

  return found && value !== null ? { lang: found.locale, text: value } : null;
}

/**
 * The page of the store's promotion at `slug` (FER-093), while it runs on
 * `today` (the business day in the store's time zone), or `null`: one
 * paused, not started or over is no page to the public. Its name, lead and
 * terms in `locale`: its name in the language it has there (`lang`), its
 * lead and terms each in `locale` else the other language, with theirs,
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
      markColor: promotion.markColor,
      markTextColor: promotion.markTextColor,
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
      storeId,
      today,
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
    description: textIn(texts, "description", locale),
    lang: text?.locale ?? locale,
    markColor: found.markColor,
    markTextColor: found.markTextColor,
    name,
    slug: found.slug,
    terms: textIn(texts, "terms", locale),
  };
}

export type PromotionPage = NonNullable<
  Awaited<ReturnType<typeof getPromotionPage>>
>;

/**
 * The pages of the store's promotions that run on `today`, for the sitemap
 * and `llms.txt` (FER-093): each one's address, name in `locale` (Spanish
 * when it has none there), when it last changed, and what it is (FER-099):
 * its rule and its lead in `locale` else the other language, with theirs.
 * Only the combo kind has a page, as `getPromotionPage` says: a promotion
 * of any other kind is left out.
 */
export async function listRunningPromotionPages(
  db: DatabaseClient,
  { locale, storeId, today }: StoreScope & { locale: Locale; today: string }
) {
  const rows = await db
    .select({
      bundlePriceAmount: promotion.bundlePriceAmount,
      bundleQuantity: promotion.bundleQuantity,
      id: promotion.id,
      kind: promotion.kind,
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
            description: promotionTranslation.description,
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

  return rows.flatMap((row) => {
    if (
      row.kind !== "bundle_price" ||
      row.bundleQuantity === null ||
      row.bundlePriceAmount === null
    ) {
      return [];
    }

    const own = texts.filter((text) => text.promotionId === row.id);

    return [
      {
        bundlePriceAmount: row.bundlePriceAmount,
        bundleQuantity: row.bundleQuantity,
        description: textIn(own, "description", locale),
        name: pickTranslation(own, locale)?.name ?? "",
        slug: row.slug,
        updatedAt: row.updatedAt,
      },
    ];
  });
}
