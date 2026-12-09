import { describe, expect, test } from "vitest";

import { en } from "@/content/en";
import { es } from "@/content/es";
import { formatPrice } from "@/lib/utils/format";

import { buildStoreLlms, type StoreLlmsInput } from "./llms";

const ORIGIN = "https://lrmarket.example";

function makeStore(overrides: Partial<StoreLlmsInput["store"]> = {}) {
  return {
    name: "LR Market",
    translations: [
      {
        description: "Bijou y pistolas de burbujas en Montevideo.",
        locale: "es" as const,
        tagline: "Bijou y burbujas",
      },
      {
        description: "Jewelry and bubble guns in Montevideo.",
        locale: "en" as const,
        tagline: "Jewelry and bubbles",
      },
    ],
    ...overrides,
  };
}

function makeArticle(
  overrides: Partial<StoreLlmsInput["articles"][number]> = {}
) {
  return {
    priceAmount: 69_000,
    slug: "anillo-sello",
    titles: [
      { locale: "es" as const, title: "Anillo sello" },
      { locale: "en" as const, title: "Signet ring" },
    ],
    ...overrides,
  };
}

function build(overrides: Partial<StoreLlmsInput> = {}) {
  const locale = overrides.locale ?? "es";

  return buildStoreLlms({
    articles: [makeArticle()],
    categories: [{ name: "Anillos", path: "/bijouterie/anillos" }],
    collections: [
      {
        description: "Dijes y collares contra la envidia.",
        name: "Ojo turco",
        path: "/ojo-turco",
      },
    ],
    copy: (locale === "es" ? es : en).seo.llms,
    currencyCode: "UYU",
    locale,
    origin: ORIGIN,
    pages: [{ name: "Regalos de Navidad", path: "/regalos" }],
    policies: [
      {
        description: "Retiro en el puesto y envío en Montevideo.",
        name: "Envíos y entregas",
        path: "/politicas/envios",
      },
      { description: "", name: "Términos", path: "/politicas/terminos" },
    ],
    promotions: [],
    store: makeStore(),
    ...overrides,
  });
}

describe("buildStoreLlms", () => {
  test.each([
    [
      "es",
      "## Promociones",
      "https://lrmarket.example/promos/arma-tu-combo",
      "Llevá 3 artículos de bijouterie por $ 600. Combiná los que quieras.",
    ],
    [
      "en",
      "## Promotions",
      "https://lrmarket.example/en/promos/arma-tu-combo",
      "Take 3 bijouterie pieces for UYU 600. Mix and match.",
    ],
  ] as const)(
    "in %s, links each running promotion's page under its own heading (FER-093), followed by what it is (FER-099)",
    (locale, heading, link, description) => {
      const text = build({
        locale,
        promotions: [
          { description, name: "Armá tu combo", slug: "arma-tu-combo" },
        ],
      });

      expect(text).toContain(
        `${heading}\n\n- [Armá tu combo](${link}): ${description}\n`
      );
    }
  );

  test("says what a promotion is on its own line, however the words were typed", () => {
    const text = build({
      promotions: [
        {
          description: "  Llevá 3 por $ 600.\n\nCombiná  los que quieras.\n",
          name: "Armá tu combo",
          slug: "arma-tu-combo",
        },
      ],
    });

    expect(text).toContain(
      `- [Armá tu combo](${ORIGIN}/promos/arma-tu-combo): Llevá 3 por $ 600. Combiná los que quieras.\n`
    );
  });

  test("a promotion with nothing to say is its link alone, with no colon after it", () => {
    const text = build({
      promotions: [
        { description: " \n ", name: "Armá tu combo", slug: "arma-tu-combo" },
      ],
    });

    expect(text).toContain(
      `- [Armá tu combo](${ORIGIN}/promos/arma-tu-combo)\n`
    );
  });

  test("a list with nothing to say is its link alone (FER-096)", () => {
    expect(
      build({
        collections: [
          { description: "", name: "Ojo turco", path: "/ojo-turco" },
        ],
      })
    ).toContain(`- [Ojo turco](${ORIGIN}/ojo-turco)\n`);
  });

  test("with no running promotion, has no promotions' section", () => {
    expect(build()).not.toContain("## Promociones");
  });

  test("writes the store in Spanish: H1, summary, description, categories, lists, pages, articles and the optional links", () => {
    expect(build()).toBe(
      [
        "# LR Market",
        "",
        "> Bijou y burbujas",
        "",
        "Bijou y pistolas de burbujas en Montevideo.",
        "",
        "## Categorías",
        "",
        `- [Anillos](${ORIGIN}/bijouterie/anillos)`,
        "",
        "## Listas",
        "",
        // Followed by what it is, as a promotion (FER-099).
        `- [Ojo turco](${ORIGIN}/ojo-turco): Dijes y collares contra la envidia.`,
        "",
        "## Páginas",
        "",
        `- [Regalos de Navidad](${ORIGIN}/regalos)`,
        "",
        "## Artículos",
        "",
        `- [Anillo sello](${ORIGIN}/productos/anillo-sello): ${formatPrice(69_000, "UYU", "es")}`,
        "",
        // The policy pages (FER-103), each with what it says; one with
        // nothing to say is its link alone.
        "## Ayuda",
        "",
        `- [Envíos y entregas](${ORIGIN}/politicas/envios): Retiro en el puesto y envío en Montevideo.`,
        `- [Términos](${ORIGIN}/politicas/terminos)`,
        "",
        "## Optional",
        "",
        `- [Catálogo completo](${ORIGIN}/productos)`,
        `- [Contacto](${ORIGIN}/contacto)`,
        `- [English version](${ORIGIN}/en/llms.txt)`,
        "",
      ].join("\n")
    );
  });

  test("writes it in English under /en, pointing back at the Spanish file", () => {
    expect(build({ locale: "en" })).toBe(
      [
        "# LR Market",
        "",
        "> Jewelry and bubbles",
        "",
        "Jewelry and bubble guns in Montevideo.",
        "",
        "## Categories",
        "",
        `- [Anillos](${ORIGIN}/en/bijouterie/anillos)`,
        "",
        "## Lists",
        "",
        `- [Ojo turco](${ORIGIN}/en/ojo-turco): Dijes y collares contra la envidia.`,
        "",
        "## Pages",
        "",
        `- [Regalos de Navidad](${ORIGIN}/en/regalos)`,
        "",
        "## Articles",
        "",
        `- [Signet ring](${ORIGIN}/en/productos/anillo-sello): ${formatPrice(69_000, "UYU", "en")}`,
        "",
        "## Help",
        "",
        `- [Envíos y entregas](${ORIGIN}/en/politicas/envios): Retiro en el puesto y envío en Montevideo.`,
        `- [Términos](${ORIGIN}/en/politicas/terminos)`,
        "",
        "## Optional",
        "",
        `- [Full catalog](${ORIGIN}/en/productos)`,
        `- [Contact](${ORIGIN}/en/contacto)`,
        `- [Versión en español](${ORIGIN}/llms.txt)`,
        "",
      ].join("\n")
    );
  });

  test("prices in the store's currency, with the cents it has", () => {
    expect(
      build({
        articles: [makeArticle({ priceAmount: 129_050 })],
        currencyCode: "USD",
      })
    ).toContain(
      `/productos/anillo-sello): ${formatPrice(129_050, "USD", "es")}\n`
    );
    expect(formatPrice(129_050, "USD", "es")).toMatch(/^US\$\s1\.290,50$/u);
  });

  test("falls back to the Spanish texts, and leaves out what a store does not have", () => {
    const text = build({
      articles: [
        makeArticle({
          priceAmount: null,
          slug: "cadena",
          titles: [{ locale: "es", title: "Cadena" }],
        }),
      ],
      categories: [],
      collections: [],
      locale: "en",
      pages: [],
      policies: [],
      store: makeStore({
        translations: [
          { description: "  ", locale: "es", tagline: "Bijou\n y burbujas " },
        ],
      }),
    });

    expect(text).toBe(
      [
        "# LR Market",
        "",
        "> Bijou y burbujas",
        "",
        "## Articles",
        "",
        `- [Cadena](${ORIGIN}/en/productos/cadena)`,
        "",
        "## Optional",
        "",
        `- [Full catalog](${ORIGIN}/en/productos)`,
        `- [Contact](${ORIGIN}/en/contacto)`,
        `- [Versión en español](${ORIGIN}/llms.txt)`,
        "",
      ].join("\n")
    );
  });

  test("writes no summary, description or sections for a store with nothing to list", () => {
    expect(
      build({
        articles: [],
        categories: [],
        collections: [],
        pages: [],
        policies: [],
        store: makeStore({ translations: [] }),
      })
    ).toBe(
      [
        "# LR Market",
        "",
        "## Optional",
        "",
        `- [Catálogo completo](${ORIGIN}/productos)`,
        `- [Contacto](${ORIGIN}/contacto)`,
        `- [English version](${ORIGIN}/en/llms.txt)`,
        "",
      ].join("\n")
    );
  });

  test("keeps a link's text on one line and its brackets literal", () => {
    expect(
      build({
        articles: [
          makeArticle({
            titles: [{ locale: "es", title: "Aros [edición]\n limitada" }],
          }),
        ],
        categories: [{ name: "Aros \\ dijes", path: "/aros" }],
      })
    ).toContain(
      `${String.raw`- [Aros \[edición\] limitada](`}${ORIGIN}/productos/anillo-sello)`
    );
    expect(
      build({ categories: [{ name: "Aros \\ dijes", path: "/aros" }] })
    ).toContain(String.raw`- [Aros \\ dijes](`);
  });

  test("writes an article without any title as an empty link text", () => {
    expect(build({ articles: [makeArticle({ titles: [] })] })).toContain(
      `- [](${ORIGIN}/productos/anillo-sello)`
    );
  });
});
