import { ORPCError } from "@orpc/client";
import { z } from "zod";

import { COVER_ALT_MAX_LENGTH, INT4_MAX } from "@/lib/schemas/catalog";
import { isPageSlug } from "@/lib/schemas/page";
import { uploadedImageSchema } from "@/lib/schemas/upload";

/** A list's name (FER-095), as long as a category's. */
export const COLLECTION_NAME_MAX_LENGTH = 60;
/**
 * The intro text its page opens on (FER-096): plain text, a paragraph per
 * blank line.
 */
export const COLLECTION_DESCRIPTION_MAX_LENGTH = 1000;
/** What a search result shows of its page: its title and its description. */
export const COLLECTION_SEO_TITLE_MAX_LENGTH = 70;
export const COLLECTION_SEO_DESCRIPTION_MAX_LENGTH = 160;
/**
 * The articles one list holds at most, in the admin's order (taken while
 * building FER-095, for Lucas to confirm): five screens of the catalog's
 * grid on a phone, and a bound the editor's picker stays usable at.
 */
export const COLLECTION_PRODUCTS_MAX = 60;

// Coerced: the REST surface reads ids from the path. `Number("")` is 0,
// which `positive()` refuses.
const pathIdSchema = z.coerce.number().int().positive().max(INT4_MAX);
// Not coerced: a JSON body sends numbers as numbers, and `Number(true)` is 1.
const bodyIdSchema = z.number().int().positive().max(INT4_MAX);

/**
 * Whether `slug` can be a list's address (`/<slug>`, the same under `/en`)
 * as far as the address alone says. A list shares the store's one space of
 * top-level addresses with the categories and the pages (Lucas,
 * 2026-11-30), so it takes a page's rule: lowercase words joined by
 * hyphens, never a path the site answers itself. That no category, page or
 * other list holds it is the service's to check.
 */
export function isCollectionSlug(slug: string): boolean {
  return isPageSlug(slug);
}

/** Whether every id of `ids` is there once. */
function unique(ids: readonly number[]): boolean {
  return new Set(ids).size === ids.length;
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

const collectionNames = {
  // English is optional, as a promotion's: the English texts live under it.
  nameEn: optionalText(COLLECTION_NAME_MAX_LENGTH),
  nameEs: z.string().trim().min(1).max(COLLECTION_NAME_MAX_LENGTH),
};

/**
 * A new list (FER-095): its name in Spanish and, optionally, English. It
 * starts a draft, with no articles, texts or cover, at the end of the
 * store's lists; its address comes from the Spanish name.
 */
export const createCollectionSchema = z.object(collectionNames);

export type CreateCollectionValues = z.infer<typeof createCollectionSchema>;

/** One of the store's lists, by its id. */
export const collectionRefSchema = z.object({ id: pathIdSchema });

/** The English texts, which need the English name their row is under. */
const ENGLISH_TEXTS = [
  "coverAltEn",
  "descriptionEn",
  "seoDescriptionEn",
  "seoTitleEn",
] as const;

/**
 * A list's whole edit (FER-095), by its id, saved at once: its names, its
 * page's intro text and texts for search engines in both languages, its
 * address, whether it is published, its cover and its articles in their
 * order, which replace the ones it held. An English text needs the English
 * name. The cover's two images are each an uploaded image, `null` to
 * remove it, or left out to keep the stored one, as a category's.
 */
export const updateCollectionSchema = z
  .object({
    ...collectionNames,
    cover: uploadedImageSchema.nullable().optional(),
    coverAltEn: optionalText(COVER_ALT_MAX_LENGTH),
    coverAltEs: optionalText(COVER_ALT_MAX_LENGTH),
    coverPhone: uploadedImageSchema.nullable().optional(),
    descriptionEn: optionalText(COLLECTION_DESCRIPTION_MAX_LENGTH),
    descriptionEs: optionalText(COLLECTION_DESCRIPTION_MAX_LENGTH),
    id: pathIdSchema,
    isPublished: z.boolean(),
    productIds: z
      .array(bodyIdSchema)
      .max(COLLECTION_PRODUCTS_MAX, {
        error: `A list holds at most ${COLLECTION_PRODUCTS_MAX} articles`,
      })
      .refine(unique, { error: "Give each article once" }),
    seoDescriptionEn: optionalText(COLLECTION_SEO_DESCRIPTION_MAX_LENGTH),
    seoDescriptionEs: optionalText(COLLECTION_SEO_DESCRIPTION_MAX_LENGTH),
    seoTitleEn: optionalText(COLLECTION_SEO_TITLE_MAX_LENGTH),
    seoTitleEs: optionalText(COLLECTION_SEO_TITLE_MAX_LENGTH),
    slug: z.string().trim().refine(isCollectionSlug, {
      error: "Enter a free address: lowercase words joined by hyphens",
    }),
  })
  .superRefine((value, context) => {
    if (
      value.nameEn === null &&
      ENGLISH_TEXTS.some((field) => value[field] !== null)
    ) {
      context.addIssue({
        code: "custom",
        message: "Name the list in English before its English texts",
        path: ["nameEn"],
      });
    }
  });

export type UpdateCollectionValues = z.infer<typeof updateCollectionSchema>;

/**
 * What a list's save answers when it names an article the store does not
 * have (one deleted since the screen was read): its screen tells it from
 * the list's own NOT_FOUND by this message.
 */
export const COLLECTION_ARTICLE_NOT_FOUND = "Article not found";

/**
 * What a read or a write of a list answers when the store has no such list
 * (another tab deleted it): its screens take it as already gone.
 */
export const COLLECTION_NOT_FOUND = "List not found";

/**
 * Whether `error` is a list's own NOT_FOUND (`COLLECTION_NOT_FOUND`), as
 * the client receives it: the list is gone, never a failure to report. An
 * article's NOT_FOUND on a save is another refusal.
 */
export function isCollectionGone(error: unknown): boolean {
  return (
    error instanceof ORPCError &&
    error.code === "NOT_FOUND" &&
    error.message === COLLECTION_NOT_FOUND
  );
}

/** Every list of the store, once each, in the new order. */
export const reorderCollectionsSchema = z.object({
  ids: z
    .array(bodyIdSchema)
    .min(1)
    .refine(unique, { error: "Each list at most once" }),
});

/** What the list forms say under a field they refuse. */
export interface CollectionFormMessages {
  altTooLong: string;
  descriptionTooLong: string;
  englishNeedsName: string;
  nameRequired: string;
  nameTooLong: string;
  productsTooMany: string;
  seoDescriptionTooLong: string;
  seoTitleTooLong: string;
  slugInvalid: string;
}

/** A form's text field that may be left blank: `""` read as none. */
function blankText(max: number, tooLong: string) {
  return z
    .string()
    .trim()
    .max(max, tooLong)
    .transform((text) => (text === "" ? null : text));
}

function formNames(messages: CollectionFormMessages) {
  return {
    nameEn: blankText(COLLECTION_NAME_MAX_LENGTH, messages.nameTooLong),
    nameEs: z
      .string()
      .trim()
      .min(1, messages.nameRequired)
      .max(COLLECTION_NAME_MAX_LENGTH, messages.nameTooLong),
  };
}

/** The new list's fields, as its form holds them. */
export interface NewCollectionFormFields {
  nameEn: string;
  nameEs: string;
}

/**
 * The new list's form (FER-095), read into `collection.create`'s values
 * with the screen's words for a refusal.
 */
export function createNewCollectionFormSchema(
  messages: CollectionFormMessages
) {
  return z.object(formNames(messages));
}

/** An image as a form holds it: a stored one is kept by its shape alone. */
const formImageSchema = z
  .object({
    height: z.number().int().positive(),
    url: z.string().min(1),
    width: z.number().int().positive(),
  })
  .nullable();

/** A list's editor fields, as its form holds them. */
export interface CollectionFormFields {
  cover: z.infer<typeof formImageSchema>;
  coverAltEn: string;
  coverAltEs: string;
  coverPhone: z.infer<typeof formImageSchema>;
  descriptionEn: string;
  descriptionEs: string;
  isPublished: boolean;
  nameEn: string;
  nameEs: string;
  /** The articles in the list's order; an object each, for the field array. */
  products: { productId: number }[];
  seoDescriptionEn: string;
  seoDescriptionEs: string;
  seoTitleEn: string;
  seoTitleEs: string;
  slug: string;
}

/**
 * The list editor's form (FER-095), its messages in the page's language:
 * blanks are none, the address is lowercased and trimmed before it is
 * checked, the articles are held to the list's limit, and an English text
 * waits for the English name.
 */
export function createCollectionFormSchema(messages: CollectionFormMessages) {
  return z
    .object({
      ...formNames(messages),
      cover: formImageSchema,
      coverAltEn: blankText(COVER_ALT_MAX_LENGTH, messages.altTooLong),
      coverAltEs: blankText(COVER_ALT_MAX_LENGTH, messages.altTooLong),
      coverPhone: formImageSchema,
      descriptionEn: blankText(
        COLLECTION_DESCRIPTION_MAX_LENGTH,
        messages.descriptionTooLong
      ),
      descriptionEs: blankText(
        COLLECTION_DESCRIPTION_MAX_LENGTH,
        messages.descriptionTooLong
      ),
      isPublished: z.boolean(),
      products: z
        .array(z.object({ productId: bodyIdSchema }))
        .max(COLLECTION_PRODUCTS_MAX, messages.productsTooMany),
      seoDescriptionEn: blankText(
        COLLECTION_SEO_DESCRIPTION_MAX_LENGTH,
        messages.seoDescriptionTooLong
      ),
      seoDescriptionEs: blankText(
        COLLECTION_SEO_DESCRIPTION_MAX_LENGTH,
        messages.seoDescriptionTooLong
      ),
      seoTitleEn: blankText(
        COLLECTION_SEO_TITLE_MAX_LENGTH,
        messages.seoTitleTooLong
      ),
      seoTitleEs: blankText(
        COLLECTION_SEO_TITLE_MAX_LENGTH,
        messages.seoTitleTooLong
      ),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .refine(isCollectionSlug, { error: messages.slugInvalid }),
    })
    .superRefine((value, context) => {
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

export type CollectionFormValues = z.infer<
  ReturnType<typeof createCollectionFormSchema>
>;
