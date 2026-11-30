import { screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import { DICTIONARIES, renderWithI18n } from "@/test/i18n";

import {
  StorePromotion,
  type StorePromotionArticle,
  type StorePromotionProps,
} from "./store-promotion";

function makeArticle(
  overrides: Partial<StorePromotionArticle> = {}
): StorePromotionArticle {
  return {
    cover: { alt: "Anillo sello en lino", url: "/seed/ring-1.jpg" },
    currencyCode: "UYU",
    id: 20,
    isAvailable: true,
    lang: "es",
    priceAmount: 25_000,
    slug: "anillo-sello",
    title: "Anillo sello",
    ...overrides,
  };
}

function makePromotion(
  overrides: Partial<StorePromotionProps["promotion"]> = {}
): StorePromotionProps["promotion"] {
  return {
    articles: [
      makeArticle(),
      makeArticle({ id: 21, isAvailable: false, slug: "aros", title: "Aros" }),
    ],
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    cover: null,
    currencyCode: "UYU",
    description: { lang: "es", text: "Llevá tres por $ 600." },
    lang: "es",
    name: "Armá tu combo",
    terms: {
      lang: "es",
      text: "Válido en la feria.\n\nNo acumulable.\nHasta agotar stock.",
    },
    ...overrides,
  };
}

function setup({
  locale = "es",
  promotion = makePromotion(),
}: { locale?: Locale; promotion?: StorePromotionProps["promotion"] } = {}) {
  renderWithI18n(
    <StorePromotion
      copy={DICTIONARIES[locale].storefront}
      locale={locale}
      promotion={promotion}
    />,
    { locale }
  );
}

describe("StorePromotion", () => {
  test("names the promotion, says its rule and lead, in the language its texts are in", () => {
    setup();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Armá tu combo"
    );
    expect(screen.getByTestId("store-promotion-name")).toHaveAttribute(
      "lang",
      "es"
    );
    expect(screen.getByTestId("store-promotion-rule")).toHaveTextContent(
      "3 x $ 600"
    );
    expect(screen.getByTestId("store-promotion-description")).toHaveTextContent(
      "Llevá tres por $ 600."
    );
    expect(screen.getByTestId("store-promotion-description")).toHaveAttribute(
      "lang",
      "es"
    );
  });

  test("shows each of its articles as the catalog's cards, leading to its page", () => {
    setup();

    const grid = screen.getByTestId("store-promotion-grid");
    expect(
      within(grid)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(["/productos/anillo-sello", "/productos/aros"]);
    expect(
      within(grid).getByRole("heading", { level: 3, name: "Anillo sello" })
    ).toBeVisible();
  });

  test("its terms are a paragraph per blank line, each line kept", () => {
    setup();

    const terms = screen.getByTestId("store-promotion-terms");
    expect(
      within(terms).getByRole("heading", { name: "Bases y condiciones" })
    ).toBeVisible();
    expect(
      [...terms.querySelectorAll("p")].map((paragraph) => paragraph.textContent)
    ).toEqual(["Válido en la feria.", "No acumulable.\nHasta agotar stock."]);
  });

  test("a paragraph written twice shows twice, each with a key of its own", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    setup({
      promotion: makePromotion({
        terms: {
          lang: "es",
          text: "Hasta agotar stock.\n\nNo acumulable.\n\nHasta agotar stock.",
        },
      }),
    });

    expect(
      [
        ...screen.getByTestId("store-promotion-terms").querySelectorAll("p"),
      ].map((paragraph) => paragraph.textContent)
    ).toEqual(["Hasta agotar stock.", "No acumulable.", "Hasta agotar stock."]);
    // React says so when two siblings share a key.
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  test("with a cover, the name sits on it", () => {
    setup({
      promotion: makePromotion({
        cover: {
          alt: "Tres anillos",
          computer: { height: 900, url: "/seed/ring-2.jpg", width: 1600 },
          phone: null,
        },
      }),
    });

    expect(
      within(screen.getByTestId("store-catalog-cover")).getByRole("heading", {
        level: 1,
        name: "Armá tu combo",
      })
    ).toBeVisible();
  });

  test("with no articles on sale, no lead and no terms, says so and leaves the rest out", () => {
    setup({
      promotion: makePromotion({
        articles: [],
        description: null,
        terms: { lang: "es", text: "  \n\n " },
      }),
    });

    expect(screen.getByTestId("store-promotion-empty")).toHaveTextContent(
      "Esta promo todavía no tiene artículos a la venta."
    );
    expect(screen.queryByTestId("store-promotion-description")).toBeNull();
    expect(screen.queryByTestId("store-promotion-terms")).toBeNull();
  });

  test("on the English page, an English name beside a lead and terms only in Spanish shows each in its own language", () => {
    setup({
      locale: "en",
      promotion: makePromotion({ lang: "en", name: "Build your combo" }),
    });

    expect(screen.getByTestId("store-promotion-name")).toHaveAttribute(
      "lang",
      "en"
    );
    expect(screen.getByTestId("store-promotion-description")).toHaveAttribute(
      "lang",
      "es"
    );
    const terms = screen.getByTestId("store-promotion-terms");
    expect(
      within(terms).getByRole("heading", { name: "Terms and conditions" })
    ).toBeVisible();
    expect(
      [...terms.querySelectorAll("p")].map((paragraph) => paragraph.lang)
    ).toEqual(["es", "es"]);
  });

  test("in English, the English words, prices and addresses", () => {
    setup({ locale: "en", promotion: makePromotion({ terms: null }) });

    expect(screen.getByTestId("store-promotion-rule")).toHaveTextContent(
      "3 for UYU 600"
    );
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Articles in the promotion",
      })
    ).toBeVisible();
    expect(
      within(screen.getByTestId("store-promotion-grid")).getAllByRole("link")[0]
    ).toHaveAttribute("href", "/en/productos/anillo-sello");
  });
});
