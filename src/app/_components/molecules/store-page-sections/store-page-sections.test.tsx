import { screen, within } from "@testing-library/react";
import useEmblaCarousel from "embla-carousel-react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import type { PageBanner, PageContentSection } from "@/lib/page/content";
import { createFakeEmbla } from "@/test/embla";
import { DICTIONARIES, renderWithI18n } from "@/test/i18n";
import { stubReducedMotion } from "@/test/reduced-motion";
import { required } from "@/test/required";

import {
  type StorePageArticle,
  StorePageSections,
  type StorePageSectionsProps,
} from "./store-page-sections";

// The rows measure a layout happy-dom does not have.
vi.mock("embla-carousel-react", () => ({ default: vi.fn() }));

type Section = PageContentSection<StorePageArticle>;

function makeArticle(
  overrides: Partial<StorePageArticle> = {}
): StorePageArticle {
  return {
    cover: {
      alt: "Anillo sello dorado",
      height: 900,
      url: "/seed/ring-2.jpg",
      width: 900,
    },
    currencyCode: "UYU",
    id: 21,
    isAvailable: true,
    lang: "es",
    priceAmount: 129_000,
    promotion: null,
    slug: "anillo-sello",
    title: "Anillo sello",
    ...overrides,
  };
}

function makeBanner(overrides: Partial<PageBanner> = {}): PageBanner {
  return {
    ctaLabel: null,
    href: "/burbujeros",
    id: 31,
    image: { height: 1063, url: "/seed/bubbles-1.jpg", width: 1600 },
    lang: "es",
    phoneImage: { height: 1063, url: "/seed/bubbles-1-phone.jpg", width: 850 },
    title: "Encontranos en la feria",
    ...overrides,
  };
}

function bannerSection(overrides: Partial<PageBanner> = {}): Section {
  const banner = makeBanner(overrides);

  return { banner, key: `banner:${banner.id}`, kind: "banner" };
}

function spotlightSection(id = 51): Section {
  return {
    key: `spotlight:${String(id)}`,
    kind: "spotlight",
    spotlight: {
      article: makeArticle({
        id: 6,
        slug: "burbujero-pez",
        title: "Burbujero pez",
      }),
      id,
      label: { lang: "es", text: "Nuevo" },
      phrase: null,
    },
  };
}

function categorySection(
  overrides: { articles?: StorePageArticle[]; lang?: Locale } = {}
): Section {
  return {
    articles: overrides.articles ?? [makeArticle({ id: 22, title: "Aro" })],
    category: {
      id: 4,
      lang: overrides.lang ?? "es",
      name: "Aros",
      path: "/bijouterie/aros",
    },
    key: "category:4",
    kind: "category",
  };
}

const SEQUENCE: Section[] = [
  { articles: [makeArticle()], key: "best_sellers", kind: "best_sellers" },
  bannerSection(),
  categorySection(),
  {
    articles: [makeArticle({ id: 23, title: "Cadena corona" })],
    key: "featured",
    kind: "featured",
  },
];

function setup({
  locale = "es",
  ...props
}: Partial<StorePageSectionsProps> = {}) {
  stubReducedMotion(false);
  vi.mocked(useEmblaCarousel).mockReturnValue(
    createFakeEmbla({ snaps: 1 }).hook
  );
  renderWithI18n(
    <StorePageSections
      copy={DICTIONARIES[locale].storefront}
      locale={locale}
      sections={SEQUENCE}
      {...props}
    />,
    { locale }
  );

  return {
    sections: () => screen.getAllByTestId("store-page-section"),
  };
}

describe("StorePageSections", () => {
  test.each([
    ["es", "Más vendidos", "Destacados", "/productos/anillo-sello"],
    ["en", "Best sellers", "Featured", "/en/productos/anillo-sello"],
  ] as const)(
    "in %s, draws the rows and the banners in their order, each under its h2",
    (locale, bestSellers, featured, articleHref) => {
      const { sections } = setup({ locale });

      expect(sections().map((section) => section.dataset.kind)).toEqual([
        "best_sellers",
        "banner",
        "category",
        "featured",
      ]);
      expect(
        screen
          .getAllByRole("heading", { level: 2 })
          .map((heading) => heading.textContent)
      ).toEqual([bestSellers, "Encontranos en la feria", "Aros", featured]);
      // The catalog's cards: one link each, to the article's page.
      expect(
        within(required(sections()[0])).getByRole("link", {
          name: "Anillo sello",
        })
      ).toHaveAttribute("href", articleHref);
    }
  );

  test('a category\'s row leads to its page with "Ver todo"; the curated rows, which show everything they hold, have none', () => {
    setup();

    expect(
      screen
        .getAllByRole("link", { name: /^Ver todo/u })
        .map((link) => [
          link.getAttribute("aria-label"),
          link.getAttribute("href"),
        ])
    ).toEqual([["Ver todo: Aros", "/bijouterie/aros"]]);
  });

  test.each([
    ["es", "Ver todo: Ojo turco", "/ojo-turco"],
    ["en", "See all: Ojo turco", "/en/ojo-turco"],
  ] as const)(
    "in %s, a list's row is named after it and leads to its page, like a category's (FER-097)",
    (locale, viewAll, href) => {
      const { sections } = setup({
        locale,
        sections: [
          {
            articles: [makeArticle()],
            collection: {
              id: 8,
              lang: "es",
              name: "Ojo turco",
              path: "/ojo-turco",
            },
            key: "collection:8",
            kind: "collection",
          },
        ],
      });

      expect(sections().map((section) => section.dataset.kind)).toEqual([
        "collection",
      ]);
      const heading = screen.getByRole("heading", { level: 2 });
      expect(heading).toHaveTextContent("Ojo turco");
      expect(heading).toHaveAttribute("lang", "es");
      expect(screen.getByRole("link", { name: viewAll })).toHaveAttribute(
        "href",
        href
      );
      expect(
        screen.getByRole("link", { name: "Anillo sello" })
      ).toBeInTheDocument();
    }
  );

  test("marks a category's name with its own language, which may not be the page's", () => {
    setup({ locale: "en" });

    expect(screen.getByRole("heading", { name: "Aros" })).toHaveAttribute(
      "lang",
      "es"
    );
    expect(
      screen.getByRole("heading", { name: "Best sellers" })
    ).not.toHaveAttribute("lang");
  });

  test("shows the cards as the catalog does: the photo for a row's width, the price, and a sold-out one said so", () => {
    setup({
      locale: "en",
      sections: [
        categorySection({
          articles: [
            makeArticle(),
            makeArticle({
              cover: null,
              id: 24,
              isAvailable: false,
              title: "Aro perla",
            }),
          ],
        }),
      ],
    });

    const photo = screen.getByRole("img", { name: "Anillo sello dorado" });
    expect(photo).toHaveAttribute(
      "sizes",
      "(min-width: 1024px) 24vw, (min-width: 640px) 40vw, 62vw"
    );
    expect(screen.getByText("UYU 1,290")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Aro perla" }).closest("article")
    ).toHaveTextContent("Sold out");
  });

  test("marks a row's article of a running promotion with its rule on its photo (FER-092)", () => {
    setup({
      locale: "en",
      sections: [
        categorySection({
          articles: [
            makeArticle({
              promotion: {
                bundlePriceAmount: 60_000,
                bundleQuantity: 3,
                markColor: "#c8f31d",
                markTextColor: "#15160f",
              },
            }),
            makeArticle({ id: 24, title: "Aro perla" }),
          ],
        }),
      ],
    });

    expect(
      screen
        .getAllByTestId("store-article-card-promotion")
        .map((mark) => mark.textContent)
    ).toEqual(["On offer: 3 for UYU\u00A0600"]);
    expect(
      screen.getByRole("link", { name: "Aro perla" }).closest("article")
    ).not.toContainElement(screen.getByTestId("store-article-card-promotion"));
  });

  test("a banner between rows leads where it was set, with its phone crop and its own words in its language", () => {
    setup({
      locale: "en",
      sections: [
        bannerSection({ ctaLabel: "Ver el catálogo", href: "/productos" }),
      ],
    });

    const banner = screen.getByRole("link", {
      name: "Encontranos en la feria Ver el catálogo",
    });
    expect(banner).toHaveAttribute("href", "/en/productos");
    expect(banner).toHaveAttribute("data-size", "row");
    expect(banner.querySelector("img")?.getAttribute("src")).toContain(
      encodeURIComponent("/seed/bubbles-1-phone.jpg")
    );
    expect(screen.getByText("Ver el catálogo")).toHaveAttribute("lang", "es");
  });

  test("a banner with no link of its own is its photo and title, and an address keeps its own form", () => {
    setup({
      locale: "en",
      sections: [
        bannerSection({ href: null, id: 41, title: "Sin enlace" }),
        bannerSection({
          href: "https://instagram.com/lr",
          id: 42,
          title: "Seguinos",
        }),
      ],
    });

    expect(screen.getAllByRole("link")).toEqual([
      screen.getByRole("link", { name: "Seguinos Shop now" }),
    ]);
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "https://instagram.com/lr"
    );
    expect(screen.getByText("Shop now")).not.toHaveAttribute("lang");
  });

  test("below the fold, its photos wait; only a banner opening a page with no cover loads first", () => {
    setup({ sections: [bannerSection(), bannerSection({ id: 32 })] });

    expect(
      [...document.querySelectorAll('[data-slot="store-banner"] img')].map(
        (photo) => photo.getAttribute("loading")
      )
    ).toEqual(["lazy", "lazy"]);
  });

  test("a banner that opens the page is its priority image", () => {
    setup({
      leading: true,
      sections: [bannerSection(), bannerSection({ id: 32 })],
    });

    const photos = [
      ...document.querySelectorAll('[data-slot="store-banner"] img'),
    ];
    expect(photos.map((photo) => photo.getAttribute("fetchpriority"))).toEqual([
      "high",
      null,
    ]);
  });

  test("a row opening the page leaves nothing to load first", () => {
    setup({ leading: true, sections: [categorySection(), bannerSection()] });

    expect(
      document.querySelector('[data-slot="store-banner"] img')
    ).toHaveAttribute("loading", "lazy");
  });

  test.each([
    [false, ["", "mt-2.5"]],
    [true, ["mt-2.5", "mt-2.5"]],
  ] as const)(
    "a banner under another banner keeps a gutter from it (under the cover: %s)",
    (afterBanner, gutters) => {
      const { sections } = setup({
        afterBanner,
        sections: [
          bannerSection(),
          bannerSection({ id: 32 }),
          categorySection(),
        ],
      });

      expect(
        sections().map((section) =>
          section.classList.contains("mt-2.5") ? "mt-2.5" : ""
        )
      ).toEqual([...gutters, ""]);
    }
  );

  test.each([
    ["es", "/productos/burbujero-pez", "Agregar al carrito: Burbujero pez"],
    ["en", "/en/productos/burbujero-pez", "Add to cart: Burbujero pez"],
  ] as const)(
    "in %s, draws an article spotlight under its h2, its name the link to the article, beside its add button",
    (locale, href, add) => {
      const { sections } = setup({
        locale,
        sections: [spotlightSection(), categorySection()],
      });

      const [block] = sections();
      expect(block).toHaveAttribute("data-kind", "spotlight");
      const heading = within(required(block)).getByRole("heading", {
        level: 2,
        name: "Burbujero pez",
      });
      expect(
        within(heading).getByRole("link", { name: "Burbujero pez" })
      ).toHaveAttribute("href", href);
      expect(
        within(required(block)).getByRole("button", { name: add })
      ).toBeVisible();
    }
  );

  test.each([
    [
      "under the cover",
      true,
      [spotlightSection(), categorySection()],
      ["mt-2.5", ""],
    ],
    [
      "under a banner",
      false,
      [bannerSection(), spotlightSection()],
      ["", "mt-2.5"],
    ],
    [
      "above a banner",
      false,
      [spotlightSection(), bannerSection()],
      ["", "mt-2.5"],
    ],
    ["under a row", false, [categorySection(), spotlightSection()], ["", ""]],
  ] as const)(
    "a spotlight %s keeps the gutter a full-width block keeps",
    (_case, afterBanner, sequence, gutters) => {
      const { sections } = setup({ afterBanner, sections: [...sequence] });

      expect(
        sections().map((section) =>
          section.classList.contains("mt-2.5") ? "mt-2.5" : ""
        )
      ).toEqual(gutters);
    }
  );

  test.each([
    ["es", "Cómo comprar"],
    ["en", "How to buy"],
  ] as const)(
    'in %s, draws "how to buy" under its h2 (FER-076), with no link: its steps are the whole block (FER-086)',
    (locale, title) => {
      const { sections } = setup({
        locale,
        sections: [
          { key: "how_to_buy", kind: "how_to_buy" },
          categorySection(),
        ],
      });

      const [block] = sections();
      expect(block).toHaveAttribute("data-kind", "how_to_buy");
      expect(
        within(required(block)).getByRole("heading", { level: 2, name: title })
      ).toBeInTheDocument();
      expect(within(required(block)).queryByRole("link")).toBeNull();
    }
  );

  test.each([
    [
      "under the cover",
      true,
      [{ key: "how_to_buy", kind: "how_to_buy" }, categorySection()],
    ],
    [
      "under a banner",
      false,
      [bannerSection(), { key: "how_to_buy", kind: "how_to_buy" }],
    ],
    [
      "above a banner",
      false,
      [{ key: "how_to_buy", kind: "how_to_buy" }, bannerSection()],
    ],
    [
      "above a spotlight",
      false,
      [{ key: "how_to_buy", kind: "how_to_buy" }, spotlightSection()],
    ],
    [
      "under a row",
      false,
      [categorySection(), { key: "how_to_buy", kind: "how_to_buy" }],
    ],
  ] as const)(
    '"how to buy" %s sits flush, with no gutter of white (FER-086)',
    (_case, afterBanner, sequence) => {
      const { sections } = setup({ afterBanner, sections: [...sequence] });

      expect(
        sections().map((section) => section.classList.contains("mt-2.5"))
      ).toEqual([false, false]);
    }
  );

  test("a banner under a row needs no gutter: the row's own room is there", () => {
    const { sections } = setup({ afterBanner: true });

    expect(
      sections().map((section) => section.classList.contains("mt-2.5"))
    ).toEqual([false, false, false, false]);
  });

  test("rises into view section by section when asked, and stays plain otherwise", () => {
    const { sections } = setup({ reveal: true });

    expect(sections().map((section) => section.dataset.slot)).toEqual([
      "store-reveal",
      "store-reveal",
      "store-reveal",
      "store-reveal",
    ]);
  });

  test("without reveal, every section is a plain block", () => {
    const { sections } = setup();

    expect(sections().map((section) => section.dataset.slot)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  test("takes the heading level it is given, for a preview under its own headings", () => {
    setup({ headingLevel: "h3" });

    expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .filter((heading) => heading.dataset.slot === "store-banner-title")
        .map((heading) => heading.textContent)
    ).toEqual(["Encontranos en la feria"]);
  });

  test("with no section, is an empty block", () => {
    setup({ className: "pb-4", sections: [] });

    const root = document.querySelector('[data-slot="store-page-sections"]');
    expect(root).toBeEmptyDOMElement();
    expect(root).toHaveClass("flex", "flex-col", "pb-4");
  });
});
