import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

import { ORDER_QUANTITY_MAX, ORDER_STATUSES } from "@/lib/schemas/order";
import { PROMOTION_KINDS } from "@/lib/schemas/promotion";

import { user } from "./auth";
import { product } from "./catalog";
import { localeEnum } from "./locale";
import { promotion } from "./promotion";
import { currencyCodeEnum, store } from "./store";

const moment = () =>
  timestamp({ mode: "date", withTimezone: true, precision: 3 });

export const orderStatusEnum = pgEnum("order_status", ORDER_STATUSES);

/**
 * A shopper's order (FER-025). `order` is a reserved word. Reached without a
 * login through its random `token`; `code` is the short one read aloud at
 * the stall. The currency is copied from the store at purchase time.
 */
export const customerOrder = pgTable(
  "customer_order",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    storeId: integer()
      .notNull()
      .references(() => store.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    code: text().notNull(),
    // The checkout's own id for one submit: a resubmit finds its order.
    requestKey: text().notNull(),
    customerName: text().notNull(),
    // International format, `+59899123456`.
    customerPhone: text().notNull(),
    phoneVerifiedAt: moment(),
    status: orderStatusEnum().notNull().default("received"),
    note: text(),
    totalAmount: integer().notNull(),
    currencyCode: currencyCodeEnum().notNull(),
    locale: localeEnum().notNull(),
    // A keyed hash of the client's IP for the hourly limit, never the IP.
    clientKey: text(),
    createdAt: moment().notNull().defaultNow(),
    updatedAt: moment()
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique().on(table.storeId, table.code),
    unique().on(table.storeId, table.requestKey),
    // The admin's list, newest first, and its keyset cursor.
    index().on(table.storeId, table.createdAt.desc(), table.id.desc()),
    index().on(table.customerPhone, table.createdAt),
    index().on(table.clientKey, table.createdAt),
    check("customer_order_total", sql`${table.totalAmount} >= 0`),
  ]
);

/** What was bought, with its title and price copied at purchase time. */
export const orderItem = pgTable(
  "order_item",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => customerOrder.id, { onDelete: "cascade" }),
    // Kept when the article is deleted: the copied title and price stay.
    productId: integer().references(() => product.id, { onDelete: "set null" }),
    title: text().notNull(),
    unitPriceAmount: integer().notNull(),
    quantity: integer().notNull(),
  },
  (table) => [
    // Each article once per order, with its quantity; a deleted article's
    // null never clashes.
    unique().on(table.orderId, table.productId),
    index().on(table.productId),
    check("order_item_price", sql`${table.unitPriceAmount} >= 0`),
    check(
      "order_item_quantity",
      sql`${table.quantity} BETWEEN 1 AND ${sql.raw(String(ORDER_QUANTITY_MAX))}`
    ),
  ]
);

const kinds = sql.raw(PROMOTION_KINDS.map((kind) => `'${kind}'`).join(", "));

/**
 * A promotion an order was priced with (FER-091): its name in the order's
 * language and its rule as they were, how many combos it made and what it
 * took off, copied at purchase time like an item's title and price, so
 * editing or deleting the promotion never changes what an order was
 * charged. `customer_order.totalAmount` is the items' sum less these.
 */
export const orderPromotion = pgTable(
  "order_promotion",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => customerOrder.id, { onDelete: "cascade" }),
    // Kept when the promotion is deleted: the copied name and rule stay.
    promotionId: integer().references(() => promotion.id, {
      onDelete: "set null",
    }),
    name: text().notNull(),
    kind: text().notNull(),
    bundleQuantity: integer(),
    bundlePriceAmount: integer(),
    bundleCount: integer().notNull(),
    discountAmount: integer().notNull(),
  },
  (table) => [
    // Each promotion once per order; a deleted promotion's null never
    // clashes. Leads with the order, so it also serves that foreign key.
    unique().on(table.orderId, table.promotionId),
    index().on(table.promotionId),
    check("order_promotion_kind", sql`${table.kind} IN (${kinds})`),
    check(
      "order_promotion_bundle_price_rule",
      sql`(${table.kind} = 'bundle_price') = (${table.bundleQuantity} IS NOT NULL AND ${table.bundlePriceAmount} IS NOT NULL)`
    ),
    check("order_promotion_bundles", sql`${table.bundleCount} >= 1`),
    check("order_promotion_discount", sql`${table.discountAmount} > 0`),
  ]
);

/** An order's history, append only: each status and who set it. */
export const orderStatusEvent = pgTable(
  "order_status_event",
  {
    id: integer().primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer()
      .notNull()
      .references(() => customerOrder.id, { onDelete: "cascade" }),
    status: orderStatusEnum().notNull(),
    // `null` for the shopper's own creation, or a login since deleted.
    changedById: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: moment().notNull().defaultNow(),
  },
  (table) => [
    index().on(table.orderId, table.createdAt),
    index().on(table.changedById),
  ]
);
