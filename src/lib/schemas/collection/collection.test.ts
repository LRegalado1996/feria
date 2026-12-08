import { ORPCError } from "@orpc/client";
import { describe, expect, test } from "vitest";

import {
  COLLECTION_DESCRIPTION_MAX_LENGTH,
  COLLECTION_NAME_MAX_LENGTH,
  COLLECTION_PRODUCTS_MAX,
  COLLECTION_SEO_DESCRIPTION_MAX_LENGTH,
  COLLECTION_SEO_TITLE_MAX_LENGTH,
  collectionRefSchema,
  createCollectionFormSchema,
  createCollectionSchema,
  createNewCollectionFormSchema,
  isCollectionGone,
  isCollectionSlug,
  reorderCollectionsSchema,
  updateCollectionSchema,
} from ".";

const MESSAGES = {
  altTooLong: "alt too long",
  descriptionTooLong: "description too long",
  englishNeedsName: "english needs name",
  nameRequired: "name required",
  nameTooLong: "name too long",
  productsTooMany: "products too many",
  seoDescriptionTooLong: "seo description too long",
  seoTitleTooLong: "seo title too long",
  slugInvalid: "slug invalid",
};

/** A list's whole edit as the procedure takes it: every field valid. */
function makeUpdate(overrides: Record<string, unknown> = {}) {
  return {
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    id: 4,
    isPublished: false,
    nameEn: null,
    nameEs: "Ojo turco",
    productIds: [],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: null,
    slug: "ojo-turco",
    ...overrides,
  };
}

/** The editor's fields as its form holds them: every field valid. */
function makeFields(overrides: Record<string, unknown> = {}) {
  return {
    cover: null,
    coverAltEn: "",
    coverAltEs: "",
    coverPhone: null,
    descriptionEn: "",
    descriptionEs: "",
    isPublished: false,
    nameEn: "",
    nameEs: "Ojo turco",
    products: [],
    seoDescriptionEn: "",
    seoDescriptionEs: "",
    seoTitleEn: "",
    seoTitleEs: "",
    slug: "ojo-turco",
    ...overrides,
  };
}

/** The messages a parse refused with, by the field they sit under. */
function issuesOf(result: {
  error?: { issues: { message: string; path: PropertyKey[] }[] };
}) {
  return (result.error?.issues ?? []).map((issue) => [
    issue.path.join("."),
    issue.message,
  ]);
}

/** `count` distinct article ids, from 1. */
function ids(count: number) {
  return Array.from({ length: count }, (_, index) => index + 1);
}

describe("isCollectionSlug", () => {
  test.each([
    ["ojo-turco", true],
    ["verano-2026", true],
    ["a".repeat(80), true],
    ["a".repeat(81), false],
    ["Ojo-turco", false],
    ["ojo--turco", false],
    ["-ojo", false],
    ["", false],
    // The site's own paths, which no list may shadow.
    ["productos", false],
    ["promos", false],
    ["politicas", false],
    ["admin", false],
    ["en", false],
  ])("%j can be a list's address: %s", (slug, accepted) => {
    expect(isCollectionSlug(slug)).toBe(accepted);
  });
});

describe("createCollectionSchema", () => {
  test("trims the names and reads a blank English name as none", () => {
    expect(
      createCollectionSchema.parse({ nameEn: "  ", nameEs: " Ojo turco " })
    ).toEqual({ nameEn: null, nameEs: "Ojo turco" });
  });

  test.each([
    ["   ", false],
    ["a".repeat(COLLECTION_NAME_MAX_LENGTH), true],
    ["a".repeat(COLLECTION_NAME_MAX_LENGTH + 1), false],
  ])("a Spanish name %j is accepted: %s", (nameEs, accepted) => {
    expect(
      createCollectionSchema.safeParse({ nameEn: null, nameEs }).success
    ).toBe(accepted);
  });
});

describe("collectionRefSchema", () => {
  test.each([
    ["4", true],
    ["0", false],
    ["", false],
    ["2147483648", false],
  ])("reads the id %j from the path: %s", (id, accepted) => {
    expect(collectionRefSchema.safeParse({ id }).success).toBe(accepted);
  });
});

describe("updateCollectionSchema", () => {
  test("trims every text, reads blanks as none, and keeps the articles in their order", () => {
    expect(
      updateCollectionSchema.parse(
        makeUpdate({
          coverAltEn: "  ",
          coverAltEs: " Tres ojos turcos ",
          descriptionEs: " Para regalar. ",
          id: "4",
          nameEn: " Evil eye ",
          productIds: [12, 3, 9],
          seoTitleEn: "",
          slug: " ojo-turco ",
        })
      )
    ).toEqual(
      makeUpdate({
        coverAltEn: null,
        coverAltEs: "Tres ojos turcos",
        descriptionEs: "Para regalar.",
        nameEn: "Evil eye",
        productIds: [12, 3, 9],
        seoTitleEn: null,
        slug: "ojo-turco",
      })
    );
  });

  test.each([
    [0, true],
    [COLLECTION_PRODUCTS_MAX, true],
    [COLLECTION_PRODUCTS_MAX + 1, false],
  ])("a list of %s articles is accepted: %s", (count, accepted) => {
    expect(
      updateCollectionSchema.safeParse(makeUpdate({ productIds: ids(count) }))
        .success
    ).toBe(accepted);
  });

  test("refuses an article given twice", () => {
    expect(
      issuesOf(
        updateCollectionSchema.safeParse(makeUpdate({ productIds: [3, 9, 3] }))
      )
    ).toEqual([["productIds", "Give each article once"]]);
  });

  test.each([
    ["a string id", ["3"]],
    ["a zero id", [0]],
    ["an id past an integer column", [2_147_483_648]],
  ])("refuses %s among the articles", (_case, productIds) => {
    expect(
      updateCollectionSchema.safeParse(makeUpdate({ productIds })).success
    ).toBe(false);
  });

  test.each([
    ["the site's own path", "productos"],
    ["capitals", "Ojo-Turco"],
    ["no address", ""],
  ])("refuses %s as the address", (_case, slug) => {
    expect(
      issuesOf(updateCollectionSchema.safeParse(makeUpdate({ slug })))
    ).toEqual([
      ["slug", "Enter a free address: lowercase words joined by hyphens"],
    ]);
  });

  test.each([
    ["descriptionEs", COLLECTION_DESCRIPTION_MAX_LENGTH],
    ["seoTitleEs", COLLECTION_SEO_TITLE_MAX_LENGTH],
    ["seoDescriptionEs", COLLECTION_SEO_DESCRIPTION_MAX_LENGTH],
    ["coverAltEs", 200],
  ])("holds %s to %s characters, both sides", (field, max) => {
    expect(
      updateCollectionSchema.safeParse(makeUpdate({ [field]: "a".repeat(max) }))
        .success
    ).toBe(true);
    expect(
      updateCollectionSchema.safeParse(
        makeUpdate({ [field]: "a".repeat(max + 1) })
      ).success
    ).toBe(false);
  });

  test.each(["coverAltEn", "descriptionEn", "seoDescriptionEn", "seoTitleEn"])(
    "refuses an English %s without the English name, under the name",
    (field) => {
      expect(
        issuesOf(
          updateCollectionSchema.safeParse(makeUpdate({ [field]: "Text" }))
        )
      ).toEqual([
        ["nameEn", "Name the list in English before its English texts"],
      ]);
    }
  );

  test("takes the English texts under an English name", () => {
    expect(
      updateCollectionSchema.safeParse(
        makeUpdate({ descriptionEn: "To give.", nameEn: "Evil eye" })
      ).success
    ).toBe(true);
  });

  test("keeps a cover left out as left out, and a removed one as none", () => {
    const parsed = updateCollectionSchema.parse(
      makeUpdate({ coverPhone: null })
    );

    expect(parsed.cover).toBeUndefined();
    expect(parsed.coverPhone).toBeNull();
  });
});

describe("reorderCollectionsSchema", () => {
  test.each([
    [[3, 1, 2], true],
    [[3], true],
    [[], false],
    [[3, 1, 3], false],
  ])("takes %j as an order: %s", (order, accepted) => {
    expect(reorderCollectionsSchema.safeParse({ ids: order }).success).toBe(
      accepted
    );
  });
});

describe("createNewCollectionFormSchema", () => {
  test("reads the names with the screen's words, a blank English as none", () => {
    const schema = createNewCollectionFormSchema(MESSAGES);

    expect(schema.parse({ nameEn: " ", nameEs: " Verano " })).toEqual({
      nameEn: null,
      nameEs: "Verano",
    });
    expect(issuesOf(schema.safeParse({ nameEn: "", nameEs: "  " }))).toEqual([
      ["nameEs", "name required"],
    ]);
    expect(
      issuesOf(
        schema.safeParse({
          nameEn: "a".repeat(COLLECTION_NAME_MAX_LENGTH + 1),
          nameEs: "Verano",
        })
      )
    ).toEqual([["nameEn", "name too long"]]);
  });
});

describe("createCollectionFormSchema", () => {
  test("reads blanks as none, the address lowercased and trimmed", () => {
    expect(
      createCollectionFormSchema(MESSAGES).parse(
        makeFields({
          descriptionEs: "  Para regalar.  ",
          products: [{ productId: 9 }, { productId: 3 }],
          slug: "  Ojo-Turco ",
        })
      )
    ).toEqual({
      cover: null,
      coverAltEn: null,
      coverAltEs: null,
      coverPhone: null,
      descriptionEn: null,
      descriptionEs: "Para regalar.",
      isPublished: false,
      nameEn: null,
      nameEs: "Ojo turco",
      products: [{ productId: 9 }, { productId: 3 }],
      seoDescriptionEn: null,
      seoDescriptionEs: null,
      seoTitleEn: null,
      seoTitleEs: null,
      slug: "ojo-turco",
    });
  });

  test.each([
    ["nameEs", "", "name required"],
    ["nameEs", "a".repeat(61), "name too long"],
    ["slug", "productos", "slug invalid"],
    ["descriptionEs", "a".repeat(1001), "description too long"],
    ["seoTitleEs", "a".repeat(71), "seo title too long"],
    ["seoDescriptionEs", "a".repeat(161), "seo description too long"],
    ["coverAltEs", "a".repeat(201), "alt too long"],
  ])("refuses %s %j with the screen's words", (field, value, message) => {
    expect(
      issuesOf(
        createCollectionFormSchema(MESSAGES).safeParse(
          makeFields({ [field]: value })
        )
      )
    ).toEqual([[field, message]]);
  });

  test("holds the articles to the list's limit, both sides", () => {
    const schema = createCollectionFormSchema(MESSAGES);
    const rows = (count: number) =>
      ids(count).map((productId) => ({ productId }));

    expect(
      schema.safeParse(makeFields({ products: rows(COLLECTION_PRODUCTS_MAX) }))
        .success
    ).toBe(true);
    expect(
      issuesOf(
        schema.safeParse(
          makeFields({ products: rows(COLLECTION_PRODUCTS_MAX + 1) })
        )
      )
    ).toEqual([["products", "products too many"]]);
  });

  test("an English text waits for the English name, said under the name", () => {
    const schema = createCollectionFormSchema(MESSAGES);

    expect(
      issuesOf(schema.safeParse(makeFields({ seoTitleEn: "Evil eye" })))
    ).toEqual([["nameEn", "english needs name"]]);
    expect(
      schema.safeParse(
        makeFields({ nameEn: "Evil eye", seoTitleEn: "Evil eye" })
      ).success
    ).toBe(true);
  });
});

describe("isCollectionGone", () => {
  test.each([
    [
      "the list's own NOT_FOUND",
      true,
      new ORPCError("NOT_FOUND", { message: "List not found" }),
    ],
    [
      "an article's NOT_FOUND on a save",
      false,
      new ORPCError("NOT_FOUND", { message: "Article not found" }),
    ],
    [
      "another code in the list's words",
      false,
      new ORPCError("CONFLICT", { message: "List not found" }),
    ],
    ["a plain error in the list's words", false, new Error("List not found")],
    ["no error at all", false, null],
  ])("%s says the list is gone: %s", (_case, gone, error) => {
    expect(isCollectionGone(error)).toBe(gone);
  });
});
