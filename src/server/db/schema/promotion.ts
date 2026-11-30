import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import {
  CATALOG_SLUG_PATTERN,
  COVER_ALT_MAX_LENGTH,
} from "@/lib/schemas/catalog";
import {
  PROMOTION_BUNDLE_QUANTITY_MAX,
  PROMOTION_BUNDLE_QUANTITY_MIN,
  PROMOTION_DESCRIPTION_MAX_LENGTH,
  PROMOTION_KINDS,
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_COLOR_PATTERN,
  PROMOTION_MARK_TEXT_COLOR_DEFAULT,
  PROMOTION_NAME_MAX_LENGTH,
  PROMOTION_TERMS_MAX_LENGTH,
} from "@/lib/schemas/promotion";

import { product } from "./catalog";
import { coverChecks } from "./cover";
import { localeEnum } from "./locale";
import { store } from "./store";

const timestamps = {
  createdAt: timestamp({ mode: "date", withTimezone: true, precision: 3 })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp({ mode: "date", withTimezone: true, precision: 3 })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date()),
};

// A CHECK takes no bound parameters: each limit is written into the SQL as a
// literal, from the module the zod schemas read.
const limit = (value: number) => sql.raw(String(value));

// The pattern holds no quote, so it is written as a literal too.
const slugPattern = sql.raw(`'${CATALOG_SLUG_PATTERN.source}'`);

const kinds = sql.raw(PROMOTION_KINDS.map((kind) => `'${kind}'`).join(", "));

// Neither holds a quote: both are written as literals.
const markColorPattern = sql.raw(`'${PROMOTION_MARK_COLOR_PATTERN.source}'`);

/**
 * A store's promotion (FER-090): a rule the cart applies to the articles in
 * it, while it runs. `kind` says which rule, text held by a CHECK rather
 * than an enum, so a new kind needs no `ALTER TYPE` (the trap in
 * docs/agents/database.md § Migrations); each kind's own columns are
 * nullable and set exactly when the row is of that kind. The one kind,
 * `bundle_price`, is "`bundleQuantity` articles for `bundlePriceAmount`"
 * (3 for $ 600), in minor units of the store's currency. It runs while
 * `isActive` and between its days, both included, read against the
 * business day in `America/Montevideo`; either day may be left out. Its
 * page is `/promos/<slug>`, with a cover held whole as a category's. Its
 * mark on its articles' photos is `markTextColor` on `markColor` (FER-092),
 * lowercase hex colors, the store's ink on its lime by default.
 */
export const promotion = pgTable(
  "promotion",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => store.id, { onDelete: "cascade" }),
    slug: text().notNull(),
    kind: text().notNull(),
    bundleQuantity: integer(),
    bundlePriceAmount: integer(),
    isActive: boolean().notNull().default(false),
    startsOn: date({ mode: "string" }),
    endsOn: date({ mode: "string" }),
    coverUrl: text(),
    coverWidth: integer(),
    coverHeight: integer(),
    coverPhoneUrl: text(),
    coverPhoneWidth: integer(),
    coverPhoneHeight: integer(),
    markColor: text().notNull().default(PROMOTION_MARK_COLOR_DEFAULT),
    markTextColor: text().notNull().default(PROMOTION_MARK_TEXT_COLOR_DEFAULT),
    ...timestamps,
  },
  // The pair's unique index leads with `storeId`, so it also serves that
  // foreign key.
  (table) => [
    unique().on(table.storeId, table.slug),
    check("promotion_slug_format", sql`${table.slug} ~ ${slugPattern}`),
    check("promotion_kind", sql`${table.kind} IN (${kinds})`),
    check(
      "promotion_bundle_price_rule",
      sql`(${table.kind} = 'bundle_price') = (${table.bundleQuantity} IS NOT NULL AND ${table.bundlePriceAmount} IS NOT NULL)`
    ),
    check(
      "promotion_bundle_quantity_range",
      sql`${table.bundleQuantity} BETWEEN ${limit(PROMOTION_BUNDLE_QUANTITY_MIN)} AND ${limit(PROMOTION_BUNDLE_QUANTITY_MAX)}`
    ),
    check(
      "promotion_bundle_price_positive",
      sql`${table.bundlePriceAmount} > 0`
    ),
    check(
      "promotion_mark_color_format",
      sql`${table.markColor} ~ ${markColorPattern}`
    ),
    check(
      "promotion_mark_text_color_format",
      sql`${table.markTextColor} ~ ${markColorPattern}`
    ),
    check(
      "promotion_days_in_order",
      sql`${table.endsOn} IS NULL OR ${table.startsOn} IS NULL OR ${table.endsOn} >= ${table.startsOn}`
    ),
    ...coverChecks("promotion", {
      computer: {
        height: table.coverHeight,
        url: table.coverUrl,
        width: table.coverWidth,
      },
      phone: {
        height: table.coverPhoneHeight,
        url: table.coverPhoneUrl,
        width: table.coverPhoneWidth,
      },
    }),
  ]
);

/**
 * A promotion's words in one language: its name, the page's lead and its
 * terms ("bases y condiciones", plain text, one paragraph per blank line),
 * and what the cover shows. Spanish always has a row; English only while
 * it has a name.
 */
export const promotionTranslation = pgTable(
  "promotion_translation",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    promotionId: integer()
      .notNull()
      .references(() => promotion.id, { onDelete: "cascade" }),
    locale: localeEnum().notNull(),
    name: text().notNull(),
    description: text(),
    terms: text(),
    coverAlt: text(),
    ...timestamps,
  },
  (table) => [
    unique().on(table.promotionId, table.locale),
    check(
      "promotion_translation_texts_length",
      sql`char_length(${table.name}) BETWEEN 1 AND ${limit(PROMOTION_NAME_MAX_LENGTH)} AND char_length(${table.description}) <= ${limit(PROMOTION_DESCRIPTION_MAX_LENGTH)} AND char_length(${table.terms}) <= ${limit(PROMOTION_TERMS_MAX_LENGTH)} AND char_length(${table.coverAlt}) <= ${limit(COVER_ALT_MAX_LENGTH)}`
    ),
  ]
);

/**
 * An article in a promotion. An article may be in several (Lucas,
 * 2026-11-26: the cart applies the best for the shopper); deleting either
 * takes the row. The service only ever pairs a promotion with an article
 * of its own store.
 */
export const promotionProduct = pgTable(
  "promotion_product",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    promotionId: integer()
      .notNull()
      .references(() => promotion.id, { onDelete: "cascade" }),
    productId: integer()
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    // Leads with the promotion, so it also serves that foreign key.
    unique().on(table.promotionId, table.productId),
    index().on(table.productId),
  ]
);
