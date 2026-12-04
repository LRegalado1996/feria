import { describe, expect, test } from "vitest";

import { es } from "@/content/es";

import {
  composePageSections,
  isOffer,
  type PageBanner,
  type PageContentSection,
  type PageRow,
  type PageSectionSources,
  pageHref,
  pageRowHeading,
} from "./content";

function makeBanner(overrides: Partial<PageBanner> = {}): PageBanner {
  return {
    ctaLabel: null,
    href: "/burbujeros",
    id: 9,
    image: { height: 1067, url: "/seed/bubbles-1.jpg", width: 1600 },
    lang: "es",
    phoneImage: null,
    title: "Encontranos en la feria",
    ...overrides,
  };
}

const SPOTLIGHT = {
  article: "pez",
  id: 5,
  label: { lang: "es" as const, text: "Nuevo" },
  phrase: null,
};

function makeSources(
  overrides: Partial<PageSectionSources<string>> = {}
): PageSectionSources<string> {
  return {
    bestSellers: ["pez", "corona"],
    categories: new Map([
      [
        1,
        {
          articles: ["anillo"],
          lang: "es" as const,
          name: "Anillos",
          path: "/bijouterie/anillos",
        },
      ],
      [
        2,
        {
          articles: [],
          lang: "es" as const,
          name: "Relojes",
          path: "/relojes",
        },
      ],
    ]),
    collections: new Map([
      [
        8,
        {
          articles: ["ojo", "dije"],
          lang: "es" as const,
          name: "Ojo turco",
          path: "/ojo-turco",
        },
      ],
      [
        9,
        {
          articles: [],
          lang: "es" as const,
          name: "Verano",
          path: "/verano",
        },
      ],
    ]),
    featured: ["esclavas", "sello"],
    rowBanners: new Map([[9, makeBanner()]]),
    spotlights: new Map([[5, SPOTLIGHT]]),
    ...overrides,
  };
}

describe("pageHref", () => {
  test.each([
    ["/productos", "es", "/productos"],
    ["/productos", "en", "/en/productos"],
    ["https://instagram.com/lr", "en", "https://instagram.com/lr"],
  ] as const)("%s in %s is %s", (link, locale, href) => {
    expect(pageHref(link, locale)).toBe(href);
  });
});

describe("composePageSections", () => {
  test("gives each place its content, in the order given", () => {
    expect(
      composePageSections(
        [
          { kind: "featured" },
          { bannerId: 9, kind: "banner" },
          { kind: "spotlight", spotlightId: 5 },
          { categoryId: 1, kind: "category" },
          { kind: "best_sellers" },
        ],
        makeSources()
      )
    ).toEqual([
      { articles: ["esclavas", "sello"], key: "featured", kind: "featured" },
      { banner: makeBanner(), key: "banner:9", kind: "banner" },
      { key: "spotlight:5", kind: "spotlight", spotlight: SPOTLIGHT },
      {
        articles: ["anillo"],
        category: {
          id: 1,
          lang: "es",
          name: "Anillos",
          path: "/bijouterie/anillos",
        },
        key: "category:1",
        kind: "category",
      },
      {
        articles: ["pez", "corona"],
        key: "best_sellers",
        kind: "best_sellers",
      },
    ]);
  });

  test("a list's row holds its articles in its order, its name and its page (FER-097)", () => {
    expect(
      composePageSections(
        [
          { collectionId: 8, kind: "collection" },
          { categoryId: 1, kind: "category" },
        ],
        makeSources()
      )
    ).toEqual([
      {
        articles: ["ojo", "dije"],
        collection: {
          id: 8,
          lang: "es",
          name: "Ojo turco",
          path: "/ojo-turco",
        },
        key: "collection:8",
        kind: "collection",
      },
      expect.objectContaining({ key: "category:1", kind: "category" }),
    ]);
  });

  test("leaves out a row with no article, a category or a list not there, a banner that does not show and a spotlight that cannot", () => {
    expect(
      composePageSections(
        [
          { categoryId: 2, kind: "category" },
          { categoryId: 3, kind: "category" },
          { collectionId: 9, kind: "collection" },
          { collectionId: 10, kind: "collection" },
          { bannerId: 8, kind: "banner" },
          { kind: "spotlight", spotlightId: 6 },
          { kind: "best_sellers" },
          { kind: "featured" },
        ],
        makeSources({ bestSellers: [], featured: [] })
      )
    ).toEqual([]);
  });

  test('"how to buy" shows where it was placed, between the rows around it (FER-076)', () => {
    expect(
      composePageSections(
        [
          { kind: "featured" },
          { kind: "how_to_buy" },
          { kind: "best_sellers" },
        ],
        makeSources()
      )
    ).toEqual([
      { articles: ["esclavas", "sello"], key: "featured", kind: "featured" },
      { key: "how_to_buy", kind: "how_to_buy" },
      {
        articles: ["pez", "corona"],
        key: "best_sellers",
        kind: "best_sellers",
      },
    ]);
  });

  test('"how to buy" needs no article: its words are the interface\'s, so it shows beside a row left out', () => {
    expect(
      composePageSections(
        [{ kind: "how_to_buy" }, { kind: "featured" }],
        makeSources({ featured: [] })
      )
    ).toEqual([{ key: "how_to_buy", kind: "how_to_buy" }]);
  });

  test("a row with one article shows", () => {
    expect(
      composePageSections(
        [{ kind: "featured" }],
        makeSources({ featured: ["sello"] })
      )
    ).toEqual([{ articles: ["sello"], key: "featured", kind: "featured" }]);
  });
});

describe("pageRowHeading", () => {
  const copy = { home: es.storefront.home };
  const target = { id: 8, lang: "en" as const, name: "Evil eye", path: "/x" };
  const row = { articles: [], key: "row" };
  const cases: [PageRow<unknown>, ReturnType<typeof pageRowHeading>][] = [
    [
      { ...row, kind: "best_sellers" },
      { lang: null, path: null, text: "Más vendidos" },
    ],
    [
      { ...row, kind: "featured" },
      { lang: null, path: null, text: "Destacados" },
    ],
    [
      { ...row, category: target, kind: "category" },
      { lang: "en", path: "/x", text: "Evil eye" },
    ],
    // A list's row (FER-097), never "Destacados".
    [
      { ...row, collection: target, kind: "collection" },
      { lang: "en", path: "/x", text: "Evil eye" },
    ],
  ];

  test.each(cases)("%o is %o", (section, heading) => {
    expect(pageRowHeading(section, copy)).toEqual(heading);
  });
});

describe("isOffer (FER-076)", () => {
  const cases: [PageContentSection<string>, boolean][] = [
    [{ key: "how_to_buy", kind: "how_to_buy" }, false],
    [{ articles: ["sello"], key: "featured", kind: "featured" }, true],
    [
      {
        articles: ["ojo"],
        collection: {
          id: 8,
          lang: "es",
          name: "Ojo turco",
          path: "/ojo-turco",
        },
        key: "collection:8",
        kind: "collection",
      },
      true,
    ],
    [{ banner: makeBanner(), key: "banner:9", kind: "banner" }, true],
    [{ key: "spotlight:5", kind: "spotlight", spotlight: SPOTLIGHT }, true],
  ];

  test.each(cases)("%o offers something: %s", (section, offers) => {
    expect(isOffer(section)).toBe(offers);
  });
});
