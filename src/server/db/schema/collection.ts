import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import {
  CATALOG_SLUG_MAX_LENGTH,
  CATALOG_SLUG_PATTERN,
  COVER_ALT_MAX_LENGTH,
} from "@/lib/schemas/catalog";
import {
  COLLECTION_DESCRIPTION_MAX_LENGTH,
  COLLECTION_NAME_MAX_LENGTH,
  COLLECTION_PRODUCTS_MAX,
  COLLECTION_SEO_DESCRIPTION_MAX_LENGTH,
  COLLECTION_SEO_TITLE_MAX_LENGTH,
} from "@/lib/schemas/collection";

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

/**
 * A store's list of articles ("Lista" on screen, FER-095), made and filled
 * by hand apart from the categories ("Verano", "Ojo turco"). Its slug is its
 * page's address (`/<slug>`, the same under `/en`, FER-096), in the store's
 * one space of top-level addresses with the categories and the pages: the
 * service keeps the three apart, under the categories' lock. `position` is
 * the admin's order of the lists, a new one last. A draft (`isPublished`
 * false, how a list starts) has no page and shows in no row. The cover is
 * its page's photo, held whole as a category's.
 */
export const collection = pgTable(
  "collection",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => store.id, { onDelete: "cascade" }),
    slug: text().notNull(),
    position: integer().notNull(),
    isPublished: boolean().notNull().default(false),
    coverUrl: text(),
    coverWidth: integer(),
    coverHeight: integer(),
    coverPhoneUrl: text(),
    coverPhoneWidth: integer(),
    coverPhoneHeight: integer(),
    ...timestamps,
  },
  // Both unique indexes lead with `storeId`, so they also serve that foreign
  // key.
  (table) => [
    unique().on(table.storeId, table.slug),
    // The target of a (store, list) key: a page's row of a list (FER-097)
    // can then only name a list of its own store.
    unique("collection_store_id_unique").on(table.storeId, table.id),
    check(
      "collection_slug_format",
      sql`${table.slug} ~ ${slugPattern} AND char_length(${table.slug}) <= ${limit(CATALOG_SLUG_MAX_LENGTH)}`
    ),
    check("collection_position", sql`${table.position} >= 0`),
    ...coverChecks("collection", {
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
 * A list's words in one language: its name, the intro text its page opens
 * on (plain text, one paragraph per blank line), its page's title and
 * description for search engines, and what the cover shows. Spanish always
 * has a row; English only while it has a name.
 */
export const collectionTranslation = pgTable(
  "collection_translation",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    collectionId: integer()
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    locale: localeEnum().notNull(),
    name: text().notNull(),
    description: text(),
    seoTitle: text(),
    seoDescription: text(),
    coverAlt: text(),
    ...timestamps,
  },
  (table) => [
    // Leads with the list, so it also serves that foreign key.
    unique().on(table.collectionId, table.locale),
    check(
      "collection_translation_texts_length",
      sql`char_length(${table.name}) BETWEEN 1 AND ${limit(COLLECTION_NAME_MAX_LENGTH)} AND char_length(${table.description}) <= ${limit(COLLECTION_DESCRIPTION_MAX_LENGTH)} AND char_length(${table.seoTitle}) <= ${limit(COLLECTION_SEO_TITLE_MAX_LENGTH)} AND char_length(${table.seoDescription}) <= ${limit(COLLECTION_SEO_DESCRIPTION_MAX_LENGTH)} AND char_length(${table.coverAlt}) <= ${limit(COVER_ALT_MAX_LENGTH)}`
    ),
  ]
);

/**
 * An article in a list, at its place in the list's order (0 first, fewer
 * than `COLLECTION_PRODUCTS_MAX`). An article may be in many lists and
 * stays in its category; deleting either takes the row. The service only
 * ever puts an article of the list's own store in it, and writes the list's
 * articles whole.
 */
export const collectionProduct = pgTable(
  "collection_product",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    collectionId: integer()
      .notNull()
      .references(() => collection.id, { onDelete: "cascade" }),
    productId: integer()
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    ...timestamps,
  },
  (table) => [
    // Each leads with the list, so it also serves that foreign key.
    unique().on(table.collectionId, table.productId),
    unique().on(table.collectionId, table.position),
    index().on(table.productId),
    check(
      "collection_product_position_range",
      sql`${table.position} >= 0 AND ${table.position} < ${limit(COLLECTION_PRODUCTS_MAX)}`
    ),
  ]
);
