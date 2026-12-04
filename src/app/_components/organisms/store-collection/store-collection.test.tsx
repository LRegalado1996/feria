import { screen, within } from "@testing-library/react";
import useEmblaCarousel from "embla-carousel-react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import { createFakeEmbla } from "@/test/embla";
import { DICTIONARIES, renderWithI18n } from "@/test/i18n";
import { stubReducedMotion } from "@/test/reduced-motion";
import { required } from "@/test/required";

import {
  StoreCollection,
  type StoreCollectionArticle,
  type StoreCollectionProps,
  type StoreCollectionSuggestion,
} from "./store-collection";

// happy-dom lays nothing out: the row's carousel rests on one place.
vi.mock("embla-carousel-react", () => ({ default: vi.fn() }));

/** The 3 x $ 600's rule, its mark in the store's lime and ink. */
const COMBO = {
  bundlePriceAmount: 60_000,
  bundleQuantity: 3,
  markColor: "#c8f31d",
  markTextColor: "#15160f",
};

function makeArticle(
  overrides: Partial<StoreCollectionArticle> = {}
): StoreCollectionArticle {
  return {
    cover: { alt: "Collar de ojo turco", url: "/seed/necklace-1.jpg" },
    currencyCode: "UYU",
    id: 20,
    isAvailable: true,
    lang: "es",
    priceAmount: 25_000,
    promotion: null,
    slug: "collar-ojo",
    title: "Collar ojo",
    ...overrides,
  };
}

function makeSuggestion(
  overrides: Partial<StoreCollectionSuggestion> = {}
): StoreCollectionSuggestion {
  return {
    id: 30,
    image: { url: "/seed/ring-3.jpg" },
    lang: "es",
    name: "Verano",
    slug: "verano",
    ...overrides,
  };
}

function makeCollection(
  overrides: Partial<StoreCollectionProps["collection"]> = {}
): StoreCollectionProps["collection"] {
  return {
    articles: [
      makeArticle(),
      makeArticle({
        cover: null,
        id: 21,
        isAvailable: false,
        slug: "pulsera-ojo",
        title: "Pulsera ojo",
      }),
      makeArticle({
        id: 22,
        promotion: COMBO,
        slug: "aros-ojo",
        title: "Aros ojo",
      }),
    ],
    cover: {
      alt: "Collares de ojo turco sobre una mesa",
      computer: { height: 960, url: "/seed/ring-2.jpg", width: 2400 },
      phone: { height: 1200, url: "/seed/ring-1.jpg", width: 1200 },
    },
    description: {
      lang: "es",
      text: "Collares y pulseras\ncontra la envidia.\n\nPara regalar.",
    },
    lang: "es",
    name: "Ojo turco",
    others: [
      makeSuggestion(),
      makeSuggestion({
        id: 31,
        image: null,
        lang: "en",
        name: "Initials",
        slug: "iniciales",
      }),
    ],
    ...overrides,
  };
}

function setup({
  collection = makeCollection(),
  locale = "es",
}: {
  collection?: StoreCollectionProps["collection"];
  locale?: Locale;
} = {}) {
  stubReducedMotion(false);
  vi.mocked(useEmblaCarousel).mockReturnValue(
    createFakeEmbla({ snaps: 1 }).hook
  );
  renderWithI18n(
    <StoreCollection
      collection={collection}
      copy={DICTIONARIES[locale].storefront}
      locale={locale}
    />,
    { locale }
  );
  const root = screen.getByTestId("store-collection");

  return {
    grid: () => screen.getByTestId("store-collection-grid"),
    intro: () => screen.queryByTestId("store-collection-intro"),
    root,
    /** The other lists' row, found by its heading: none without one. */
    suggestions: () =>
      screen
        .queryByRole("heading", {
          level: 2,
          name: DICTIONARIES[locale].storefront.collection.keepExploring,
        })
        ?.closest<HTMLElement>('[data-slot="store-article-row"]') ?? null,
  };
}

describe("StoreCollection", () => {
  test("names the list over its cover, the page's one h1, in the language its name is in", () => {
    const { root } = setup();

    const name = screen.getByRole("heading", { level: 1 });
    expect(name).toHaveTextContent("Ojo turco");
    expect(name).toHaveAttribute("lang", "es");
    // Over the photo, at the catalog's measure.
    expect(
      screen.getByTestId("store-catalog-cover").contains(name)
    ).toBeTruthy();
    expect(name).toHaveClass("max-w-[18ch]", "store-display-page");
    expect(screen.getAllByRole("heading", { level: 1 })).toEqual([name]);
    expect(root).toHaveAttribute("data-cover", "true");
    // The cover's photo is the page's largest, described by its words.
    expect(
      within(screen.getByTestId("store-catalog-cover")).getByRole("img", {
        name: "Collares de ojo turco sobre una mesa",
      })
    ).toHaveAttribute("fetchpriority", "high");
  });

  test("without a cover, names the list alone, centered, and its intro under it centered too", () => {
    const { intro, root } = setup({
      collection: makeCollection({ cover: null }),
    });

    expect(screen.queryByTestId("store-catalog-cover")).toBeNull();
    const name = screen.getByRole("heading", { level: 1 });
    expect(name).toHaveTextContent("Ojo turco");
    expect(name).not.toHaveClass("max-w-[18ch]");
    expect(name.parentElement).toHaveClass("items-center", "text-center");
    expect(intro()).toHaveClass("mx-auto", "text-center");
    expect(root).toHaveAttribute("data-cover", "false");
  });

  test("leads home from its trail, the list itself the page's own step", () => {
    setup();

    const trail = screen.getByRole("navigation", { name: "Ruta" });
    expect(within(trail).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/"
    );
    const here = within(trail).getByText("Ojo turco");
    expect(here).toHaveAttribute("aria-current", "page");
    expect(here).toHaveAttribute("lang", "es");
  });

  test("says its intro one paragraph per blank line, lines kept, in the language it is in, under the trail", () => {
    const { intro } = setup();

    const shown = intro();
    expect(
      [...(shown?.querySelectorAll("p") ?? [])].map(
        (paragraph) => paragraph.textContent
      )
    ).toEqual(["Collares y pulseras\ncontra la envidia.", "Para regalar."]);
    expect(shown?.querySelector("p")).toHaveClass("whitespace-pre-line");
    expect(shown).toHaveAttribute("lang", "es");
    expect(shown).not.toHaveClass("text-center");
  });

  test.each([
    ["no intro", null],
    ["an intro of blank lines", { lang: "es" as const, text: "\n\n  \n" }],
  ])("with %s, says none", (_case, description) => {
    const { intro } = setup({ collection: makeCollection({ description }) });

    expect(intro()).toBeNull();
  });

  test("shows its articles as the catalog's cards in its order, each leading to its page, a sold-out one marked and a promotion's marked", () => {
    const { grid } = setup();

    const cards = within(grid()).getAllByRole("article");
    expect(
      within(grid())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")])
    ).toEqual([
      ["Collar ojo", "/productos/collar-ojo"],
      ["Pulsera ojo", "/productos/pulsera-ojo"],
      ["Aros ojo", "/productos/aros-ojo"],
    ]);
    // Sold out, as the catalog says it; without a photo, its tile says so.
    expect(cards[1]).toHaveAttribute("data-unavailable", "true");
    expect(cards[1]).toHaveTextContent("Agotado");
    expect(cards[1]).toHaveTextContent("Sin foto");
    expect(
      within(required(cards[0])).getByRole("img", {
        name: "Collar de ojo turco",
      })
    ).toBeVisible();
    expect(
      within(required(cards[2])).getByTestId("store-article-card-promotion")
    ).toHaveTextContent("En promo: 3 x $ 600");
    // The catalog's grid: one a row on a phone, two from sm, four from lg.
    expect(grid()).toHaveClass(
      "grid-cols-1",
      "sm:grid-cols-2",
      "lg:grid-cols-4"
    );
    // Each card's name is a heading under the list's name.
    expect(
      within(grid())
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent)
    ).toEqual(["Collar ojo", "Pulsera ojo", "Aros ojo"]);
  });

  test("a list with nothing to show yet says so and leads to the catalog", () => {
    setup({ collection: makeCollection({ articles: [] }) });

    expect(screen.queryByTestId("store-collection-grid")).toBeNull();
    const empty = screen.getByTestId("store-collection-empty");
    expect(empty).toHaveTextContent(
      "Esta lista todavía no tiene artículos a la venta."
    );
    expect(
      within(empty).getByRole("link", { name: "Ver el catálogo" })
    ).toHaveAttribute("href", "/productos");
  });

  test("ends with «Seguí recorriendo»: the other lists in their order, each a card leading to its page, named in its own language", () => {
    const { suggestions } = setup();

    const row = suggestions();
    expect(
      within(required(row)).getByRole("heading", { level: 2 })
    ).toHaveTextContent("Seguí recorriendo");
    expect(
      within(required(row))
        .getAllByRole("link")
        .map((link) => [
          link.textContent,
          link.getAttribute("href"),
          link.getAttribute("lang"),
        ])
    ).toEqual([
      ["Verano", "/verano", "es"],
      ["Initials", "/iniciales", "en"],
    ]);
    // Each list's name is a heading under the row's.
    expect(
      within(required(row))
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(["Verano", "Initials"]);
    // A list with no picture says so on its tile.
    expect(row).toHaveTextContent("Sin foto");
  });

  test("with no other list to suggest, ends with its articles", () => {
    const { suggestions } = setup({
      collection: makeCollection({ others: [] }),
    });

    expect(suggestions()).toBeNull();
  });

  test("in English, its interface is English and its links are under /en, its own Spanish texts marked so", () => {
    const { grid, intro, suggestions } = setup({ locale: "en" });

    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole(
        "link",
        { name: "Home" }
      )
    ).toHaveAttribute("href", "/en");
    expect(
      within(grid())
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual([
      "/en/productos/collar-ojo",
      "/en/productos/pulsera-ojo",
      "/en/productos/aros-ojo",
    ]);
    expect(within(grid()).getAllByRole("article")[1]).toHaveTextContent(
      "Sold out"
    );
    expect(intro()).toHaveAttribute("lang", "es");
    const row = suggestions();
    expect(
      within(required(row)).getByRole("heading", { level: 2 })
    ).toHaveTextContent("Keep exploring");
    expect(
      within(required(row))
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(["/en/verano", "/en/iniciales"]);
  });

  test("in English, a list with nothing to show leads to the English catalog", () => {
    setup({ collection: makeCollection({ articles: [] }), locale: "en" });

    const empty = screen.getByTestId("store-collection-empty");
    expect(empty).toHaveTextContent("This list has no articles for sale yet.");
    expect(
      within(empty).getByRole("link", { name: "See the catalog" })
    ).toHaveAttribute("href", "/en/productos");
  });
});
