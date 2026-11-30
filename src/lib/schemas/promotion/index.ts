import { z } from "zod";

import {
  CATALOG_SLUG_MAX_LENGTH,
  CATALOG_SLUG_PATTERN,
  COVER_ALT_MAX_LENGTH,
  INT4_MAX,
  PRICE_MINOR_UNITS,
  PRODUCT_PRICE_MAX,
} from "@/lib/schemas/catalog";
import { isCalendarDate } from "@/lib/schemas/page";
import { uploadedImageSchema } from "@/lib/schemas/upload";
import { STORE_THEME } from "@/styles/theme";

/**
 * The kinds of promotion a store runs (FER-090). One for now, Lucas's
 * choice for the fair (2026-11-26): `bundle_price`, "N articles for $X"
 * (3 x $ 600). Another kind is its name here (the CHECK `promotion_kind`
 * regenerates with it), its own nullable columns on `promotion` with a
 * CHECK that ties them to it, its fields in the schemas below and its rule
 * where the cart is priced.
 */
export const PROMOTION_KINDS = ["bundle_price"] as const;

export type PromotionKind = (typeof PROMOTION_KINDS)[number];

export const PROMOTION_NAME_MAX_LENGTH = 60;
export const PROMOTION_DESCRIPTION_MAX_LENGTH = 300;
export const PROMOTION_TERMS_MAX_LENGTH = 4000;
/** How many articles make one combo: two at least, ten at most. */
export const PROMOTION_BUNDLE_QUANTITY_MIN = 2;
export const PROMOTION_BUNDLE_QUANTITY_MAX = 10;
/** Articles one request adds to a promotion: the picker's selection. */
export const PROMOTION_PRODUCTS_PER_ADD_MAX = 100;
/** The promotions one article's form sets at once. */
export const ARTICLE_PROMOTIONS_MAX = 50;
/**
 * The two colors of a promotion's mark on its articles' photos (FER-092),
 * its fill and its words, each a hex color as `<input type="color">` gives
 * it: the store's lime and its ink until the admin picks others, whatever
 * those show together. Lowercased, as the database's checks hold them,
 * whatever case the theme writes them in.
 */
export const PROMOTION_MARK_COLOR_DEFAULT: string =
  STORE_THEME.accent.toLowerCase();
export const PROMOTION_MARK_TEXT_COLOR_DEFAULT: string =
  STORE_THEME.foreground.toLowerCase();
export const PROMOTION_MARK_COLOR_PATTERN = /^#[0-9a-f]{6}$/u;

/** One of a mark's colors as sent: a `#rrggbb`, lowercased. */
function markColorSchema(error: string) {
  return z
    .string()
    .trim()
    .toLowerCase()
    .regex(PROMOTION_MARK_COLOR_PATTERN, { error });
}

// Coerced: the REST surface reads ids from the path. `Number("")` is 0,
// which `positive()` refuses.
const pathIdSchema = z.coerce.number().int().positive().max(INT4_MAX);
// Not coerced: a JSON body sends numbers as numbers, and `Number(true)` is 1.
const bodyIdSchema = z.number().int().positive().max(INT4_MAX);

/**
 * Whether `slug` can be a promotion's address (`/promos/<slug>`):
 * lowercase words joined by hyphens, as a category's. That no other
 * promotion of the store has it is the service's to check.
 */
export function isPromotionSlug(slug: string): boolean {
  return (
    slug.length <= CATALOG_SLUG_MAX_LENGTH && CATALOG_SLUG_PATTERN.test(slug)
  );
}

/** A text that may be left out: trimmed, `""` read as none. */
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((text) => (text === "" ? null : text));
}

/** A day in the store's time zone, `YYYY-MM-DD`, or none. */
const daySchema = z
  .string()
  .refine(isCalendarDate, { error: "Enter a date as YYYY-MM-DD" })
  .nullable();

/** The rule of a combo: how many articles, and what they cost together. */
const bundleRule = {
  bundlePriceAmount: z.number().int().min(1).max(PRODUCT_PRICE_MAX),
  bundleQuantity: z
    .number()
    .int()
    .min(PROMOTION_BUNDLE_QUANTITY_MIN)
    .max(PROMOTION_BUNDLE_QUANTITY_MAX),
};

const promotionNames = {
  nameEn: optionalText(PROMOTION_NAME_MAX_LENGTH),
  nameEs: z.string().trim().min(1).max(PROMOTION_NAME_MAX_LENGTH),
};

/**
 * A new promotion (FER-090): its name in Spanish and, optionally, English,
 * and its rule. It starts paused, with no articles, days or page texts:
 * its editor sets them. Its address comes from the Spanish name.
 */
export const createPromotionSchema = z.object({
  ...promotionNames,
  ...bundleRule,
});

export type CreatePromotionValues = z.infer<typeof createPromotionSchema>;

/** The English texts, which need the English name their row is under. */
const ENGLISH_TEXTS = ["descriptionEn", "termsEn", "coverAltEn"] as const;

/**
 * A promotion's whole edit (FER-090), by its id: names, rule, address,
 * whether it runs and on which days (both included, either left out), and
 * its page's texts and cover. An English text needs the English name. The
 * cover's two images are each an uploaded image, `null` to remove it, or
 * left out to keep the stored one, as a category's.
 */
export const updatePromotionSchema = z
  .object({
    ...promotionNames,
    ...bundleRule,
    cover: uploadedImageSchema.nullable().optional(),
    coverAltEn: optionalText(COVER_ALT_MAX_LENGTH),
    coverAltEs: optionalText(COVER_ALT_MAX_LENGTH),
    coverPhone: uploadedImageSchema.nullable().optional(),
    descriptionEn: optionalText(PROMOTION_DESCRIPTION_MAX_LENGTH),
    descriptionEs: optionalText(PROMOTION_DESCRIPTION_MAX_LENGTH),
    endsOn: daySchema,
    id: pathIdSchema,
    isActive: z.boolean(),
    // Each left out by a tab older than it: the stored color stays.
    markColor: markColorSchema("Pick a color as #rrggbb").optional(),
    markTextColor: markColorSchema("Pick a color as #rrggbb").optional(),
    slug: z.string().trim().refine(isPromotionSlug, {
      error: "Enter an address: lowercase words joined by hyphens",
    }),
    startsOn: daySchema,
    termsEn: optionalText(PROMOTION_TERMS_MAX_LENGTH),
    termsEs: optionalText(PROMOTION_TERMS_MAX_LENGTH),
  })
  .superRefine((value, context) => {
    if (
      value.endsOn !== null &&
      value.startsOn !== null &&
      value.endsOn < value.startsOn
    ) {
      context.addIssue({
        code: "custom",
        message: "The last day comes on or after the first",
        path: ["endsOn"],
      });
    }

    if (
      value.nameEn === null &&
      ENGLISH_TEXTS.some((field) => value[field] !== null)
    ) {
      context.addIssue({
        code: "custom",
        message: "Name the promotion in English before its English texts",
        path: ["nameEn"],
      });
    }
  });

export type UpdatePromotionValues = z.infer<typeof updatePromotionSchema>;

/** One of the store's promotions, by its id. */
export const promotionRefSchema = z.object({ id: pathIdSchema });

/** Articles to add to a promotion; one it already holds is left as it is. */
export const addPromotionProductsSchema = z.object({
  id: pathIdSchema,
  productIds: z
    .array(bodyIdSchema)
    .min(1)
    .max(PROMOTION_PRODUCTS_PER_ADD_MAX)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "Each article is added once",
    }),
});

/**
 * Every article a category holds today, added to a promotion: a group's
 * are its categories'. An article added later does not join by itself.
 */
export const addPromotionCategorySchema = z.object({
  categoryId: bodyIdSchema,
  id: pathIdSchema,
});

/** An article taken out of a promotion. */
export const removePromotionProductSchema = z.object({
  id: pathIdSchema,
  productId: pathIdSchema,
});

/** The promotions an article's form offers, and which it is in. */
export const articlePromotionsRefSchema = z.object({ productId: pathIdSchema });

/**
 * The promotions an article is in, as its form sets them: the ones named
 * are added, every other one of the store is taken out.
 */
export const setArticlePromotionsSchema = z.object({
  productId: pathIdSchema,
  promotionIds: z
    .array(bodyIdSchema)
    .max(ARTICLE_PROMOTIONS_MAX)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "Each promotion is named once",
    }),
});

/**
 * Where a promotion stands on `today` (the store's business day): paused
 * by its switch, waiting for its first day, over after its last, or
 * running, the only state in which the cart applies it.
 */
export type PromotionState = "ended" | "paused" | "running" | "scheduled";

export function promotionState(
  promotion: {
    endsOn: string | null;
    isActive: boolean;
    startsOn: string | null;
  },
  today: string
): PromotionState {
  if (!promotion.isActive) {
    return "paused";
  }

  if (promotion.startsOn !== null && promotion.startsOn > today) {
    return "scheduled";
  }

  if (promotion.endsOn !== null && promotion.endsOn < today) {
    return "ended";
  }

  return "running";
}

/** What the promotion forms say under a field they refuse. */
export interface PromotionFormMessages {
  altTooLong: string;
  dateInvalid: string;
  datesOutOfOrder: string;
  descriptionTooLong: string;
  englishNeedsName: string;
  markColorInvalid: string;
  nameRequired: string;
  nameTooLong: string;
  priceDecimals: string;
  priceRequired: string;
  priceTooHigh: string;
  quantityInvalid: string;
  slugInvalid: string;
  termsTooLong: string;
}

/**
 * A number field's value, which the field holds as `null` while blank or
 * refused: required here, so blank is refused with `required`.
 */
function requiredNumber(required: string) {
  return z
    .number({ error: required })
    .nullable()
    .transform((value, context) => {
      if (value === null) {
        context.addIssue({ code: "custom", message: required });

        return z.NEVER;
      }

      return value;
    });
}

/** A combo's price as typed, in whole units: cents only as the cents hold. */
function formPrice(messages: PromotionFormMessages) {
  return requiredNumber(messages.priceRequired).pipe(
    z
      .number()
      .min(1 / PRICE_MINOR_UNITS, messages.priceRequired)
      .max(PRODUCT_PRICE_MAX / PRICE_MINOR_UNITS, messages.priceTooHigh)
      .refine(
        (value) => {
          const cents = value * PRICE_MINOR_UNITS;
          return Math.abs(cents - Math.round(cents)) < 1e-6;
        },
        { error: messages.priceDecimals }
      )
      .transform((value) => Math.round(value * PRICE_MINOR_UNITS))
  );
}

/** How many articles make a combo, as typed. */
function formQuantity(messages: PromotionFormMessages) {
  return requiredNumber(messages.quantityInvalid).pipe(
    z
      .number()
      .int(messages.quantityInvalid)
      .min(PROMOTION_BUNDLE_QUANTITY_MIN, messages.quantityInvalid)
      .max(PROMOTION_BUNDLE_QUANTITY_MAX, messages.quantityInvalid)
  );
}

/** A form's text field that may be left blank: `""` read as none. */
function blankText(max: number, tooLong: string) {
  return z
    .string()
    .trim()
    .max(max, tooLong)
    .transform((text) => (text === "" ? null : text));
}

/** A day typed into a date field: blank is none. */
function formDay(invalid: string) {
  return z
    .string()
    .transform((typed) => (typed === "" ? null : typed))
    .pipe(z.string().refine(isCalendarDate, { error: invalid }).nullable());
}

function formNames(messages: PromotionFormMessages) {
  return {
    nameEn: blankText(PROMOTION_NAME_MAX_LENGTH, messages.nameTooLong),
    nameEs: z
      .string()
      .trim()
      .min(1, messages.nameRequired)
      .max(PROMOTION_NAME_MAX_LENGTH, messages.nameTooLong),
  };
}

/** The new promotion's fields, as its form holds them. */
export interface CreatePromotionFormFields {
  bundlePrice: number | null;
  bundleQuantity: number | null;
  nameEn: string;
  nameEs: string;
}

/**
 * The new promotion's form, read into `promotion.create`'s values with
 * the screen's words for a refusal: the price is typed in whole units and
 * leaves in minor ones.
 */
export function createCreatePromotionFormSchema(
  messages: PromotionFormMessages
) {
  return z
    .object({
      ...formNames(messages),
      bundlePrice: formPrice(messages),
      bundleQuantity: formQuantity(messages),
    })
    .transform(({ bundlePrice, ...rest }): CreatePromotionValues => ({
      ...rest,
      bundlePriceAmount: bundlePrice,
    }));
}

/** An image as a form holds it: a stored one is kept by its shape alone. */
const formImageSchema = z
  .object({
    height: z.number().int().positive(),
    url: z.string().min(1),
    width: z.number().int().positive(),
  })
  .nullable();

/** A promotion's editor fields, as its form holds them. */
export interface PromotionFormFields {
  bundlePrice: number | null;
  bundleQuantity: number | null;
  cover: z.infer<typeof formImageSchema>;
  coverAltEn: string;
  coverAltEs: string;
  coverPhone: z.infer<typeof formImageSchema>;
  descriptionEn: string;
  descriptionEs: string;
  endsOn: string;
  isActive: boolean;
  markColor: string;
  markTextColor: string;
  nameEn: string;
  nameEs: string;
  slug: string;
  startsOn: string;
  termsEn: string;
  termsEs: string;
}

/**
 * The promotion editor's form (FER-090), its messages in the page's
 * language: blanks are none, the address is lowercased and trimmed before
 * it is checked, the price leaves in minor units, the last day never comes
 * before the first, and an English text waits for the English name.
 */
export function createPromotionFormSchema(messages: PromotionFormMessages) {
  return z
    .object({
      ...formNames(messages),
      bundlePrice: formPrice(messages),
      bundleQuantity: formQuantity(messages),
      cover: formImageSchema,
      coverAltEn: blankText(COVER_ALT_MAX_LENGTH, messages.altTooLong),
      coverAltEs: blankText(COVER_ALT_MAX_LENGTH, messages.altTooLong),
      coverPhone: formImageSchema,
      descriptionEn: blankText(
        PROMOTION_DESCRIPTION_MAX_LENGTH,
        messages.descriptionTooLong
      ),
      descriptionEs: blankText(
        PROMOTION_DESCRIPTION_MAX_LENGTH,
        messages.descriptionTooLong
      ),
      endsOn: formDay(messages.dateInvalid),
      isActive: z.boolean(),
      markColor: markColorSchema(messages.markColorInvalid),
      markTextColor: markColorSchema(messages.markColorInvalid),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .refine(isPromotionSlug, { error: messages.slugInvalid }),
      startsOn: formDay(messages.dateInvalid),
      termsEn: blankText(PROMOTION_TERMS_MAX_LENGTH, messages.termsTooLong),
      termsEs: blankText(PROMOTION_TERMS_MAX_LENGTH, messages.termsTooLong),
    })
    .superRefine((value, context) => {
      if (
        value.endsOn !== null &&
        value.startsOn !== null &&
        value.endsOn < value.startsOn
      ) {
        context.addIssue({
          code: "custom",
          message: messages.datesOutOfOrder,
          path: ["endsOn"],
        });
      }

      if (
        value.nameEn === null &&
        ENGLISH_TEXTS.some((field) => value[field] !== null)
      ) {
        context.addIssue({
          code: "custom",
          message: messages.englishNeedsName,
          path: ["nameEn"],
        });
      }
    });
}

export type PromotionFormValues = z.infer<
  ReturnType<typeof createPromotionFormSchema>
>;
