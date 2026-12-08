import { describe, expect, test } from "vitest";

import {
  type AnnouncementFormFields,
  type BannerFormFields,
  createAnnouncementFormSchema,
  createBannerFormSchema,
  createBannerSchema,
  createPageFormSchema,
  createPageLayoutFormSchema,
  createPageSchema,
  deletePageSchema,
  isPageSlug,
  PAGE_NAME_MAX_LENGTH,
  PAGE_SECTION_KINDS,
  PAGE_SEO_DESCRIPTION_MAX_LENGTH,
  PAGE_SEO_TITLE_MAX_LENGTH,
  type PageFormFields,
  setHomePageSchema,
  updatePageSchema,
  createSpotlightFormSchema,
  createSpotlightSchema,
  deleteBannerSchema,
  deleteSpotlightSchema,
  type SpotlightFormFields,
  updateSpotlightSchema,
  type PageLayoutFormFields,
  pageSectionKey,
  isCalendarDate,
  isSafeHomeLink,
  isSitePath,
  saveAnnouncementSchema,
  savePageLayoutSchema,
  UNTARGETED_SECTION_KINDS,
  updateBannerSchema,
} from ".";

const IMAGE = {
  height: 1067,
  url: "https://store9.public.blob.vercel-storage.com/qa/banner/a.webp",
  width: 1600,
};

// Built, so no `javascript:` literal sits in the source.
const SCRIPT_URL = ["javascript", "alert(1)"].join(":");

/** Every message a form says, named by its key, so a test reads which. */
const ANNOUNCEMENT_MESSAGES = {
  dateInvalid: "dateInvalid",
  endBeforeStart: "endBeforeStart",
  linkInvalid: "linkInvalid",
  linkTooLong: "linkTooLong",
  shortNeedsText: "shortNeedsText",
  shortTooLong: "shortTooLong",
  textRequired: "textRequired",
  textTooLong: "textTooLong",
};

const BANNER_MESSAGES = {
  articleRequired: "articleRequired",
  categoryRequired: "categoryRequired",
  ctaNeedsTitle: "ctaNeedsTitle",
  ctaTooLong: "ctaTooLong",
  dateInvalid: "dateInvalid",
  endBeforeStart: "endBeforeStart",
  imageRequired: "imageRequired",
  linkInvalid: "linkInvalid",
  linkTooLong: "linkTooLong",
  titleRequired: "titleRequired",
  titleTooLong: "titleTooLong",
};

function makeAnnouncement(overrides: Record<string, unknown> = {}) {
  return {
    endsOn: null,
    isActive: true,
    linkUrl: null,
    shortTextEn: null,
    shortTextEs: null,
    startsOn: null,
    textEn: null,
    textEs: "Encontranos en la feria",
    ...overrides,
  };
}

function makeBanner(overrides: Record<string, unknown> = {}) {
  return {
    ctaLabelEn: null,
    ctaLabelEs: null,
    endsOn: null,
    image: IMAGE,
    imagePhone: null,
    isActive: true,
    link: { kind: "none" },
    pageId: 3,
    placement: "cover",
    startsOn: null,
    titleEn: null,
    titleEs: "Burbujeros",
    ...overrides,
  };
}

/** The ids 1 to `count`: a curated list of that many articles. */
function idsUpTo(count: number): number[] {
  return Array.from({ length: count }, (_unused, index) => index + 1);
}

function makeLayout(overrides: Record<string, unknown> = {}) {
  return {
    coverBannerIds: [],
    featuredProductIds: [],
    rankingProductIds: [],
    sections: [],
    ...overrides,
  };
}

function makeAnnouncementFields(
  overrides: Partial<AnnouncementFormFields> = {}
): AnnouncementFormFields {
  return {
    endsOn: "",
    isActive: true,
    linkUrl: "",
    shortTextEn: "",
    shortTextEs: "",
    startsOn: "",
    textEn: "",
    textEs: "Encontranos en la feria",
    ...overrides,
  };
}

function makeBannerFields(
  overrides: Partial<BannerFormFields> = {}
): BannerFormFields {
  return {
    ctaLabelEn: "",
    ctaLabelEs: "",
    endsOn: "",
    image: IMAGE,
    imagePhone: null,
    isActive: true,
    linkCategoryId: "",
    linkKind: "none",
    linkProductId: "",
    linkUrl: "",
    placement: "cover",
    rowsIndex: "1",
    startsOn: "",
    titleEn: "",
    titleEs: "Burbujeros",
    ...overrides,
  };
}

/** The messages a parse refused with, by field. */
function refusals(result: {
  error?: { issues: { message: string; path: PropertyKey[] }[] };
}) {
  return (result.error?.issues ?? []).map((issue) => [
    issue.path.join("."),
    issue.message,
  ]);
}

describe("isSafeHomeLink", () => {
  test.each([
    ["/productos", true],
    ["/bijouterie/anillos?color=dorado", true],
    ["/", true],
    ["https://instagram.com/lr-market", true],
    ["https://example.com:8443/x", true],
    ["HTTPS://instagram.com/lr-market", true],
    ["https:/instagram.com/lr-market", false],
    ["https:instagram.com/lr-market", false],
    ["//evil.example", false],
    ["/\\evil.example", false],
    ["/pro ductos", false],
    ["/productos\n", false],
    [SCRIPT_URL, false],
    [SCRIPT_URL.toUpperCase(), false],
    ["data:text/html,hi", false],
    ["http://instagram.com", false],
    ["https://instagram.com@evil.example", false],
    ["https://user:pass@evil.example", false],
    ["https://", false],
    ["productos", false],
    ["", false],
  ])("%j is safe: %s", (link, safe) => {
    expect(isSafeHomeLink(link)).toBe(safe);
  });
});

describe("isSitePath", () => {
  test.each([
    ["/productos", true],
    ["https://instagram.com", false],
  ])("%s is a site path: %s", (link, path) => {
    expect(isSitePath(link)).toBe(path);
  });
});

describe("isCalendarDate", () => {
  test.each([
    ["2026-12-05", true],
    ["2028-02-29", true],
    ["2026-02-29", false],
    ["2026-02-31", false],
    ["2026-13-01", false],
    ["2026-00-10", false],
    ["2000-01-01", true],
    ["1999-12-31", false],
    ["2100-12-31", true],
    ["2101-01-01", false],
    ["2026-1-5", false],
    ["05/12/2026", false],
    ["", false],
  ])("%j is a calendar day: %s", (value, valid) => {
    expect(isCalendarDate(value)).toBe(valid);
  });
});

describe("pageSectionKey", () => {
  test.each([
    [{ categoryId: 4, kind: "category" }, "category:4"],
    [{ bannerId: 9, kind: "banner" }, "banner:9"],
    [{ kind: "best_sellers" }, "best_sellers"],
    [{ kind: "featured" }, "featured"],
    [{ kind: "spotlight", spotlightId: 51 }, "spotlight:51"],
    [{ kind: "how_to_buy" }, "how_to_buy"],
    [{ collectionId: 8, kind: "collection" }, "collection:8"],
  ] as const)("%o is %s", (section, key) => {
    expect(pageSectionKey(section)).toBe(key);
  });
});

describe("a list's row (FER-097)", () => {
  /** A page's order holding `sections`, nothing else. */
  function layout(sections: unknown[]) {
    return {
      coverBannerIds: [],
      featuredProductIds: [],
      rankingProductIds: [],
      sections,
    };
  }

  test("is a kind that names its list, as many lists as the page shows", () => {
    expect(PAGE_SECTION_KINDS).toContain("collection");
    expect(UNTARGETED_SECTION_KINDS).not.toContain("collection");
    expect(
      savePageLayoutSchema.parse(
        layout([
          { collectionId: 8, kind: "collection" },
          { categoryId: 4, kind: "category" },
          { collectionId: 9, kind: "collection" },
        ])
      ).sections
    ).toEqual([
      { collectionId: 8, kind: "collection" },
      { categoryId: 4, kind: "category" },
      { collectionId: 9, kind: "collection" },
    ]);
  });

  test("a page's order refuses the same list twice", () => {
    const parsed = savePageLayoutSchema.safeParse(
      layout([
        { collectionId: 8, kind: "collection" },
        { collectionId: 8, kind: "collection" },
      ])
    );

    expect(parsed.error?.issues.map((issue) => issue.message)).toEqual([
      "Give each row and banner once",
    ]);
  });

  test.each([
    ["no list", { kind: "collection" }],
    ["a list id of zero", { collectionId: 0, kind: "collection" }],
    ["a list id as text", { collectionId: "8", kind: "collection" }],
  ])("refuses a row with %s", (_case, section) => {
    expect(savePageLayoutSchema.safeParse(layout([section])).success).toBe(
      false
    );
  });
});

describe('the "how to buy" block (FER-076)', () => {
  test("is a kind with no target, which a page holds at most once", () => {
    expect(PAGE_SECTION_KINDS).toContain("how_to_buy");
    expect(UNTARGETED_SECTION_KINDS).toEqual([
      "best_sellers",
      "featured",
      "how_to_buy",
    ]);
  });

  test("a page's order takes it once, anywhere in its sequence", () => {
    expect(
      savePageLayoutSchema.parse({
        coverBannerIds: [],
        featuredProductIds: [],
        rankingProductIds: [],
        sections: [{ kind: "how_to_buy" }, { kind: "best_sellers" }],
      }).sections
    ).toEqual([{ kind: "how_to_buy" }, { kind: "best_sellers" }]);
  });

  test("a page's order refuses it twice", () => {
    const parsed = savePageLayoutSchema.safeParse({
      coverBannerIds: [],
      featuredProductIds: [],
      rankingProductIds: [],
      sections: [{ kind: "how_to_buy" }, { kind: "how_to_buy" }],
    });

    expect(parsed.error?.issues.map((issue) => issue.message)).toEqual([
      "Give each row and banner once",
    ]);
  });
});

describe("saveAnnouncementSchema", () => {
  test("trims the texts and reads blank optional ones as none", () => {
    expect(
      saveAnnouncementSchema.parse(
        makeAnnouncement({
          linkUrl: " /productos ",
          shortTextEs: "  ",
          textEn: " Find us ",
          textEs: "  Encontranos  ",
        })
      )
    ).toEqual(
      makeAnnouncement({
        linkUrl: "/productos",
        shortTextEs: null,
        textEn: "Find us",
        textEs: "Encontranos",
      })
    );
  });

  test.each([
    ["the text at 120", { textEs: "a".repeat(120) }, true],
    ["the text at 121", { textEs: "a".repeat(121) }, false],
    ["a blank Spanish text", { textEs: "   " }, false],
    ["the short line at 40", { shortTextEs: "a".repeat(40) }, true],
    ["the short line at 41", { shortTextEs: "a".repeat(41) }, false],
    ["an English text at 121", { textEn: "a".repeat(121) }, false],
    [
      "an English short line without an English text",
      { shortTextEn: "Fair" },
      false,
    ],
    [
      "an English short line with its text",
      { shortTextEn: "Fair", textEn: "At the fair" },
      true,
    ],
    ["a javascript: link", { linkUrl: SCRIPT_URL }, false],
    ["a link of 500", { linkUrl: `/${"a".repeat(499)}` }, true],
    ["a link of 501", { linkUrl: `/${"a".repeat(500)}` }, false],
    [
      "the same first and last day",
      { endsOn: "2026-12-05", startsOn: "2026-12-05" },
      true,
    ],
    [
      "a last day before the first",
      { endsOn: "2026-12-04", startsOn: "2026-12-05" },
      false,
    ],
    ["a last day alone", { endsOn: "2027-01-05" }, true],
    ["a day not on the calendar", { startsOn: "2026-02-31" }, false],
  ])("%s is accepted: %s", (_case, overrides, accepted) => {
    expect(
      saveAnnouncementSchema.safeParse(makeAnnouncement(overrides)).success
    ).toBe(accepted);
  });
});

describe("createBannerSchema and updateBannerSchema", () => {
  test("a new banner needs its computer photo", () => {
    expect(
      refusals(createBannerSchema.safeParse(makeBanner({ image: null })))
    ).toEqual([["image", expect.any(String)]]);
  });

  test("an edit may leave its photos out, and removes the phone one with null", () => {
    const { image: _image, imagePhone: _phone, ...rest } = makeBanner();

    expect(updateBannerSchema.parse({ ...rest, id: "7" })).toEqual({
      ...rest,
      id: 7,
    });
    expect(
      updateBannerSchema.parse({ ...rest, id: 7, imagePhone: null })
    ).toMatchObject({ imagePhone: null });
  });

  test.each([
    ["no link", { link: { kind: "none" } }, true],
    ["an article", { link: { kind: "product", productId: 3 } }, true],
    ["a category", { link: { categoryId: 3, kind: "category" } }, true],
    ["a site path", { link: { kind: "url", url: "/productos" } }, true],
    ["a javascript: URL", { link: { kind: "url", url: SCRIPT_URL } }, false],
    ["an article id 0", { link: { kind: "product", productId: 0 } }, false],
    [
      "an id sent as text",
      { link: { kind: "product", productId: "3" } },
      false,
    ],
    ["a title at 60", { titleEs: "a".repeat(60) }, true],
    ["a title at 61", { titleEs: "a".repeat(61) }, false],
    ["a blank title", { titleEs: "  " }, false],
    ["a button at 24", { ctaLabelEs: "a".repeat(24) }, true],
    ["a button at 25", { ctaLabelEs: "a".repeat(25) }, false],
    ["an English button without its title", { ctaLabelEn: "Shop" }, false],
    [
      "an English button with its title",
      { ctaLabelEn: "Shop", titleEn: "Bubbles" },
      true,
    ],
    ["between rows at 0", { placement: "rows", rowsIndex: 0 }, true],
    ["between rows at 200", { placement: "rows", rowsIndex: 200 }, true],
    ["between rows at 201", { placement: "rows", rowsIndex: 201 }, false],
    ["between rows at -1", { placement: "rows", rowsIndex: -1 }, false],
    ["a placement nobody uses", { placement: "footer" }, false],
    [
      "a last day before the first",
      { endsOn: "2026-12-04", startsOn: "2026-12-05" },
      false,
    ],
    [
      "a photo on plain http",
      { image: { ...IMAGE, url: "http://x.com/a" } },
      false,
    ],
  ])("a new banner with %s is accepted: %s", (_case, overrides, accepted) => {
    expect(createBannerSchema.safeParse(makeBanner(overrides)).success).toBe(
      accepted
    );
  });

  test("an edit refuses the same English and day rules", () => {
    expect(
      refusals(
        updateBannerSchema.safeParse({
          ...makeBanner({
            ctaLabelEn: "Shop",
            endsOn: "2026-12-01",
            startsOn: "2026-12-05",
          }),
          id: 7,
        })
      )
    ).toEqual([
      ["ctaLabelEn", "Write the English title before the English button"],
      ["endsOn", "The last day comes on or after the first"],
    ]);
  });
});

describe("deleteBannerSchema", () => {
  test.each([
    ["7", true],
    ["0", false],
    ["", false],
  ])("id %j is accepted: %s", (id, accepted) => {
    expect(deleteBannerSchema.safeParse({ id }).success).toBe(accepted);
  });
});

describe("savePageLayoutSchema", () => {
  test.each([
    ["an empty home", {}, true],
    [
      "ten best sellers",
      { rankingProductIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
      true,
    ],
    [
      "eleven best sellers",
      { rankingProductIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
      false,
    ],
    ["a best seller twice", { rankingProductIds: [1, 1] }, false],
    ["one featured", { featuredProductIds: [1] }, false],
    ["two featured", { featuredProductIds: [1, 2] }, true],
    ["no featured", { featuredProductIds: [] }, true],
    ["sixteen featured", { featuredProductIds: idsUpTo(16) }, true],
    ["seventeen featured", { featuredProductIds: idsUpTo(17) }, false],
    ["a featured twice", { featuredProductIds: [1, 1] }, false],
    ["a cover banner twice", { coverBannerIds: [3, 3] }, false],
    [
      "each place once",
      {
        sections: [
          { kind: "best_sellers" },
          { categoryId: 1, kind: "category" },
          { bannerId: 1, kind: "banner" },
        ],
      },
      true,
    ],
    [
      "a category twice",
      {
        sections: [
          { categoryId: 1, kind: "category" },
          { categoryId: 1, kind: "category" },
        ],
      },
      false,
    ],
    ["an unknown kind", { sections: [{ kind: "footer" }] }, false],
  ])("%s is accepted: %s", (_case, overrides, accepted) => {
    expect(savePageLayoutSchema.safeParse(makeLayout(overrides)).success).toBe(
      accepted
    );
  });
});

describe("createAnnouncementFormSchema", () => {
  const schema = createAnnouncementFormSchema(ANNOUNCEMENT_MESSAGES);

  test("reads blank fields as none and the rest as typed, trimmed", () => {
    expect(
      schema.parse(
        makeAnnouncementFields({
          endsOn: "2027-01-05",
          linkUrl: " /productos ",
          shortTextEs: " En la feria ",
          textEn: "Find us",
        })
      )
    ).toEqual({
      endsOn: "2027-01-05",
      isActive: true,
      linkUrl: "/productos",
      shortTextEn: null,
      shortTextEs: "En la feria",
      startsOn: null,
      textEn: "Find us",
      textEs: "Encontranos en la feria",
    });
  });

  test.each([
    ["a blank text", { textEs: " " }, [["textEs", "textRequired"]]],
    ["a long text", { textEs: "a".repeat(121) }, [["textEs", "textTooLong"]]],
    [
      "a long short line",
      { shortTextEs: "a".repeat(41) },
      [["shortTextEs", "shortTooLong"]],
    ],
    [
      "a short line in English alone",
      { shortTextEn: "Fair" },
      [["shortTextEn", "shortNeedsText"]],
    ],
    ["an unsafe link", { linkUrl: SCRIPT_URL }, [["linkUrl", "linkInvalid"]]],
    [
      "a long link",
      { linkUrl: `/${"a".repeat(500)}` },
      [["linkUrl", "linkTooLong"]],
    ],
    [
      "a day off the calendar",
      { startsOn: "2026-02-31" },
      [["startsOn", "dateInvalid"]],
    ],
    [
      "days out of order",
      { endsOn: "2026-12-01", startsOn: "2026-12-05" },
      [["endsOn", "endBeforeStart"]],
    ],
  ])("says why it refuses %s", (_case, overrides, expected) => {
    expect(
      refusals(schema.safeParse(makeAnnouncementFields(overrides)))
    ).toEqual(expected);
  });
});

describe("createBannerFormSchema", () => {
  const schema = createBannerFormSchema(BANNER_MESSAGES);

  test("reads a banner in the cover with no link, blank fields as none", () => {
    expect(schema.parse(makeBannerFields())).toEqual({
      ctaLabelEn: null,
      ctaLabelEs: null,
      endsOn: null,
      image: IMAGE,
      imagePhone: null,
      isActive: true,
      link: { kind: "none" },
      placement: "cover",
      startsOn: null,
      titleEn: null,
      titleEs: "Burbujeros",
    });
  });

  test.each([
    [
      "an article",
      { linkKind: "product", linkProductId: "12" },
      { kind: "product", productId: 12 },
    ],
    [
      "a category",
      { linkCategoryId: "4", linkKind: "category" },
      { categoryId: 4, kind: "category" },
    ],
    [
      "an address",
      { linkKind: "url", linkUrl: " https://instagram.com/lr " },
      { kind: "url", url: "https://instagram.com/lr" },
    ],
  ] as const)("reads a link to %s", (_case, overrides, link) => {
    expect(schema.parse(makeBannerFields(overrides)).link).toEqual(link);
  });

  test("gives a banner between rows the place chosen", () => {
    expect(
      schema.parse(makeBannerFields({ placement: "rows", rowsIndex: "3" }))
    ).toMatchObject({ placement: "rows", rowsIndex: 3 });
  });

  test("keeps a stored seed photo, which is not an upload: the server decides", () => {
    const seeded = { height: 1067, url: "/seed/bubble-gun-2.jpg", width: 1600 };

    expect(
      schema.parse(makeBannerFields({ image: seeded, imagePhone: seeded }))
    ).toMatchObject({ image: seeded, imagePhone: seeded });
  });

  test("says a missing photo beside a missing title, in one read", () => {
    const result = schema.safeParse(
      makeBannerFields({ image: null, titleEs: " " })
    );

    expect(
      result.error?.issues.map((issue) => [issue.path.join("."), issue.message])
    ).toEqual([
      ["image", "imageRequired"],
      ["titleEs", "titleRequired"],
    ]);
  });

  test("sends no place for a banner in the cover, nor one the select does not read", () => {
    expect(
      schema.parse(makeBannerFields({ rowsIndex: "3" }))
    ).not.toHaveProperty("rowsIndex");
    expect(
      schema.parse(makeBannerFields({ placement: "rows", rowsIndex: "x" }))
    ).not.toHaveProperty("rowsIndex");
  });

  test.each([
    ["no photo", { image: null }, [["image", "imageRequired"]]],
    [
      "no article chosen",
      { linkKind: "product" },
      [["linkProductId", "articleRequired"]],
    ],
    [
      "an article id that is not one",
      { linkKind: "product", linkProductId: "1.5" },
      [["linkProductId", "articleRequired"]],
    ],
    [
      "no category chosen",
      { linkKind: "category" },
      [["linkCategoryId", "categoryRequired"]],
    ],
    ["a blank address", { linkKind: "url" }, [["linkUrl", "linkInvalid"]]],
    [
      "a javascript: address",
      { linkKind: "url", linkUrl: SCRIPT_URL },
      [["linkUrl", "linkInvalid"]],
    ],
    [
      "a long address",
      { linkKind: "url", linkUrl: `/${"a".repeat(500)}` },
      [["linkUrl", "linkTooLong"]],
    ],
    [
      "an English button alone",
      { ctaLabelEn: "Shop" },
      [["ctaLabelEn", "ctaNeedsTitle"]],
    ],
    [
      "days out of order",
      { endsOn: "2026-12-01", startsOn: "2026-12-05" },
      [["endsOn", "endBeforeStart"]],
    ],
    ["a blank title", { titleEs: "" }, [["titleEs", "titleRequired"]]],
    [
      "a long title",
      { titleEs: "a".repeat(61) },
      [["titleEs", "titleTooLong"]],
    ],
    [
      "a long button",
      { ctaLabelEs: "a".repeat(25) },
      [["ctaLabelEs", "ctaTooLong"]],
    ],
    [
      "a day off the calendar",
      { endsOn: "2026-13-01" },
      [["endsOn", "dateInvalid"]],
    ],
  ] as const)("says why it refuses %s", (_case, overrides, expected) => {
    expect(refusals(schema.safeParse(makeBannerFields(overrides)))).toEqual(
      expected
    );
  });
});

describe("createPageLayoutFormSchema", () => {
  const schema = createPageLayoutFormSchema({
    featuredCount: "featuredCount",
    repeated: "repeated",
  });

  function makeFields(
    overrides: Partial<PageLayoutFormFields> = {}
  ): PageLayoutFormFields {
    return {
      cover: [{ bannerId: 3 }, { bannerId: 1 }],
      featured: [],
      featuredPick: "8",
      ranking: [{ productId: 5 }],
      rankingPick: "",
      sections: [{ section: { kind: "best_sellers" } }],
      ...overrides,
    };
  }

  test("reads the lists into the order to save, leaving the pickers out", () => {
    expect(
      schema.parse(
        makeFields({ featured: [{ productId: 2 }, { productId: 4 }] })
      )
    ).toEqual({
      coverBannerIds: [3, 1],
      featuredProductIds: [2, 4],
      rankingProductIds: [5],
      sections: [{ kind: "best_sellers" }],
    });
  });

  test.each([
    [0, true],
    [1, false],
    [2, true],
    [16, true],
    [17, false],
  ])("%s featured are accepted: %s", (count, accepted) => {
    const result = schema.safeParse(
      makeFields({
        featured: Array.from({ length: count }, (_unused, index) => ({
          productId: index + 1,
        })),
      })
    );

    expect(result.success).toBe(accepted);
    expect(refusals(result)).toEqual(
      accepted ? [] : [["featured", "featuredCount"]]
    );
  });

  test.each<[string, Partial<PageLayoutFormFields>, string[][]]>([
    [
      "a banner twice in the cover",
      { cover: [{ bannerId: 3 }, { bannerId: 3 }] },
      [["cover", "repeated"]],
    ],
    [
      "a row twice",
      {
        sections: [
          { section: { categoryId: 2, kind: "category" } },
          { section: { categoryId: 2, kind: "category" } },
        ],
      },
      [["sections", "repeated"]],
    ],
    [
      "an article spotlight twice",
      {
        sections: [
          { section: { kind: "spotlight", spotlightId: 6 } },
          { section: { kind: "spotlight", spotlightId: 6 } },
        ],
      },
      [["sections", "repeated"]],
    ],
  ])("an entry listed twice is refused: %s", (_case, overrides, expected) => {
    expect(refusals(schema.safeParse(makeFields(overrides)))).toEqual(expected);
  });

  test.each<[string, PageLayoutFormFields["sections"][number]["section"][]]>([
    [
      "a category and a banner of the same id",
      [
        { categoryId: 2, kind: "category" },
        { bannerId: 2, kind: "banner" },
      ],
    ],
    [
      "two article spotlights",
      [
        { kind: "spotlight", spotlightId: 6 },
        { kind: "spotlight", spotlightId: 7 },
      ],
    ],
    [
      "a spotlight and a banner of the same id",
      [
        { kind: "spotlight", spotlightId: 2 },
        { bannerId: 2, kind: "banner" },
      ],
    ],
  ])("different entries are both kept: %s", (_case, sections) => {
    expect(
      schema.parse(
        makeFields({ sections: sections.map((section) => ({ section })) })
      ).sections
    ).toEqual(sections);
  });
});

function makeSpotlight(overrides: Record<string, unknown> = {}) {
  return {
    labelEn: null,
    labelEs: "Nuevo",
    pageId: 3,
    phraseEn: null,
    phraseEs: null,
    productId: 40,
    ...overrides,
  };
}

describe("createSpotlightSchema and updateSpotlightSchema", () => {
  test("trims the words and reads a blank one as none", () => {
    expect(
      createSpotlightSchema.parse(
        makeSpotlight({ labelEn: "  ", labelEs: " Nuevo ", phraseEs: "" })
      )
    ).toEqual(makeSpotlight({ labelEn: null, labelEs: "Nuevo" }));
  });

  test.each([
    ["a label at 24", { labelEs: "x".repeat(24) }],
    ["a phrase at 140", { phraseEn: "x".repeat(140) }],
    ["first on the page", { rowsIndex: 0 }],
    ["the last place a page holds", { rowsIndex: 200 }],
  ])("takes %s", (_case, overrides) => {
    expect(createSpotlightSchema.safeParse(makeSpotlight(overrides))).toEqual({
      data: makeSpotlight(overrides),
      success: true,
    });
  });

  test.each([
    [
      "a label at 25",
      { labelEs: "x".repeat(25) },
      ["labelEs", "too_big", "Keep the label to 24 characters"],
    ],
    [
      "a phrase at 141",
      { phraseEn: "x".repeat(141) },
      ["phraseEn", "too_big", "Keep the phrase to 140 characters"],
    ],
    [
      "a negative place",
      { rowsIndex: -1 },
      ["rowsIndex", "too_small", "Too small: expected number to be >=0"],
    ],
    [
      "a place past what a page holds",
      { rowsIndex: 201 },
      ["rowsIndex", "too_big", "Too big: expected number to be <=200"],
    ],
    [
      "no article",
      { productId: undefined },
      [
        "productId",
        "invalid_type",
        "Invalid input: expected number, received undefined",
      ],
    ],
    [
      "no page",
      { pageId: undefined },
      [
        "pageId",
        "invalid_type",
        "Invalid input: expected number, received undefined",
      ],
    ],
  ])("refuses %s, saying why on its field", (_case, overrides, expected) => {
    const result = createSpotlightSchema.safeParse(makeSpotlight(overrides));

    expect(
      result.error?.issues.map((issue) => [
        issue.path.join("."),
        issue.code,
        issue.message,
      ])
    ).toEqual([expected]);
  });

  test("an edit takes its id from the path, and the delete only that", () => {
    expect(
      updateSpotlightSchema.parse({ ...makeSpotlight(), id: "51" })
    ).toMatchObject({ id: 51 });
    expect(deleteSpotlightSchema.parse({ id: "51" })).toEqual({ id: 51 });
    expect(
      deleteSpotlightSchema
        .safeParse({ id: "0" })
        .error?.issues.map((issue) => [
          issue.path.join("."),
          issue.code,
          issue.message,
        ])
    ).toEqual([["id", "too_small", "Too small: expected number to be >0"]]);
  });
});

describe("createSpotlightFormSchema", () => {
  const schema = createSpotlightFormSchema({
    articleRequired: "articleRequired",
    labelTooLong: "labelTooLong",
    phraseTooLong: "phraseTooLong",
  });

  function makeFields(
    overrides: Partial<SpotlightFormFields> = {}
  ): SpotlightFormFields {
    return {
      labelEn: "",
      labelEs: " Nuevo ",
      phraseEn: "",
      phraseEs: "El que más piden.",
      productId: "40",
      rowsIndex: "2",
      ...overrides,
    };
  }

  test("reads the fields into a spotlight's values, blanks as none", () => {
    expect(schema.parse(makeFields())).toEqual({
      labelEn: null,
      labelEs: "Nuevo",
      phraseEn: null,
      phraseEs: "El que más piden.",
      productId: 40,
      rowsIndex: 2,
    });
  });

  test("with no place chosen, leaves the place out", () => {
    expect(schema.parse(makeFields({ rowsIndex: "" }))).toEqual({
      labelEn: null,
      labelEs: "Nuevo",
      phraseEn: null,
      phraseEs: "El que más piden.",
      productId: 40,
    });
  });

  test.each([
    [
      "no article",
      { productId: "" },
      ["productId", "custom", "articleRequired"],
    ],
    [
      "a long label",
      { labelEn: "x".repeat(25) },
      ["labelEn", "too_big", "labelTooLong"],
    ],
    [
      "a long phrase",
      { phraseEs: "x".repeat(141) },
      ["phraseEs", "too_big", "phraseTooLong"],
    ],
  ] as const)("refuses %s under its field", (_case, overrides, expected) => {
    const parsed = schema.safeParse(makeFields(overrides));

    expect(
      parsed.error?.issues.map((issue) => [
        issue.path.join("."),
        issue.code,
        issue.message,
      ])
    ).toEqual([expected]);
  });
});

describe("pages (FER-060)", () => {
  const MESSAGES = {
    nameRequired: "name required",
    nameTooLong: "name too long",
    seoDescriptionTooLong: "description too long",
    seoTitleTooLong: "title too long",
    slugInvalid: "slug invalid",
  };

  function makePage(overrides: Record<string, unknown> = {}) {
    return {
      isPublished: true,
      nameEn: "",
      nameEs: " Regalos ",
      seoDescriptionEn: null,
      seoDescriptionEs: "  ",
      seoTitleEn: null,
      seoTitleEs: null,
      showInHeader: false,
      slug: " regalos ",
      ...overrides,
    };
  }

  function makeFields(overrides: Partial<PageFormFields> = {}): PageFormFields {
    return {
      isPublished: false,
      nameEn: "",
      nameEs: "Regalos",
      seoDescriptionEn: "",
      seoDescriptionEs: "",
      seoTitleEn: "",
      seoTitleEs: "",
      showInHeader: true,
      slug: " Regalos ",
      ...overrides,
    };
  }

  test.each([
    ["regalos", true],
    ["regalos-de-navidad", true],
    ["a".repeat(80), true],
    ["a".repeat(81), false],
    ["Regalos", false],
    ["regalos-", false],
    ["regalos de navidad", false],
    ["", false],
    // Paths the site answers itself.
    ["productos", false],
    ["contacto", false],
    ["politicas", false],
    ["admin", false],
    ["en", false],
    ["cart", false],
    ["llms", false],
  ])("isPageSlug(%j) is %s", (slug, expected) => {
    expect(isPageSlug(slug)).toBe(expected);
  });

  test("reads a page's values: trimmed, blanks as none", () => {
    expect(createPageSchema.parse(makePage())).toEqual({
      isPublished: true,
      nameEn: null,
      nameEs: "Regalos",
      seoDescriptionEn: null,
      seoDescriptionEs: null,
      seoTitleEn: null,
      seoTitleEs: null,
      showInHeader: false,
      slug: "regalos",
    });
  });

  test.each([
    [{ nameEs: "  " }, "nameEs", "A Spanish name is required"],
    [
      { nameEs: "a".repeat(PAGE_NAME_MAX_LENGTH + 1) },
      "nameEs",
      `Keep the name to ${PAGE_NAME_MAX_LENGTH} characters`,
    ],
    [
      { nameEn: "a".repeat(PAGE_NAME_MAX_LENGTH + 1) },
      "nameEn",
      `Keep the name to ${PAGE_NAME_MAX_LENGTH} characters`,
    ],
    [
      { seoTitleEs: "a".repeat(PAGE_SEO_TITLE_MAX_LENGTH + 1) },
      "seoTitleEs",
      `Keep the title to ${PAGE_SEO_TITLE_MAX_LENGTH} characters`,
    ],
    [
      { seoDescriptionEn: "a".repeat(PAGE_SEO_DESCRIPTION_MAX_LENGTH + 1) },
      "seoDescriptionEn",
      `Keep the description to ${PAGE_SEO_DESCRIPTION_MAX_LENGTH} characters`,
    ],
    [
      { slug: "productos" },
      "slug",
      "Enter a free address: lowercase words joined by hyphens",
    ],
  ])("refuses %j", (overrides, path, message) => {
    expect(refusals(createPageSchema.safeParse(makePage(overrides)))).toEqual([
      [path, message],
    ]);
  });

  test.each([
    [{ nameEs: "a".repeat(PAGE_NAME_MAX_LENGTH) }],
    [{ seoTitleEn: "a".repeat(PAGE_SEO_TITLE_MAX_LENGTH) }],
    [{ seoDescriptionEs: "a".repeat(PAGE_SEO_DESCRIPTION_MAX_LENGTH) }],
  ])("takes %j, at its limit", (overrides) => {
    expect(createPageSchema.safeParse(makePage(overrides)).success).toBe(true);
  });

  test("an edit, a deletion and the choice of the home name the page by a positive id", () => {
    expect(updatePageSchema.parse(makePage({ id: "12" })).id).toBe(12);
    expect(deletePageSchema.parse({ id: 12 })).toEqual({ id: 12 });
    expect(setHomePageSchema.parse({ pageId: "12" })).toEqual({ pageId: 12 });
    expect(setHomePageSchema.safeParse({ pageId: "0" }).success).toBe(false);
    expect(deletePageSchema.safeParse({ id: -1 }).success).toBe(false);
  });

  test("the form reads its fields, lowercasing the address, blanks as none", () => {
    expect(createPageFormSchema(MESSAGES).parse(makeFields())).toEqual({
      isPublished: false,
      nameEn: null,
      nameEs: "Regalos",
      seoDescriptionEn: null,
      seoDescriptionEs: null,
      seoTitleEn: null,
      seoTitleEs: null,
      showInHeader: true,
      slug: "regalos",
    });
  });

  test.each([
    [{ nameEs: " " }, "nameEs", MESSAGES.nameRequired],
    [
      { nameEn: "a".repeat(PAGE_NAME_MAX_LENGTH + 1) },
      "nameEn",
      MESSAGES.nameTooLong,
    ],
    [
      { seoTitleEs: "a".repeat(PAGE_SEO_TITLE_MAX_LENGTH + 1) },
      "seoTitleEs",
      MESSAGES.seoTitleTooLong,
    ],
    [
      { seoDescriptionEs: "a".repeat(PAGE_SEO_DESCRIPTION_MAX_LENGTH + 1) },
      "seoDescriptionEs",
      MESSAGES.seoDescriptionTooLong,
    ],
    [{ slug: "cart" }, "slug", MESSAGES.slugInvalid],
  ])(
    "the form refuses %j with the screen's words",
    (overrides, path, message) => {
      expect(
        refusals(
          createPageFormSchema(MESSAGES).safeParse(makeFields(overrides))
        )
      ).toEqual([[path, message]]);
    }
  );
});
