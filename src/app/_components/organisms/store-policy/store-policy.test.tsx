import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { policies as en } from "@/content/en/policies";
import { policies as es } from "@/content/es/policies";
import type { PolicyKey } from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { DICTIONARIES } from "@/test/i18n";

import { StorePolicy, type StorePolicyProps } from "./store-policy";

const COPY = { en, es } satisfies Record<Locale, StorePolicyProps["copy"]>;

const WHATSAPP = "+59899123456";

function setup({
  copy,
  locale = "en",
  policy = "shipping",
  whatsappNumber = WHATSAPP,
}: {
  copy?: StorePolicyProps["copy"];
  locale?: Locale;
  policy?: PolicyKey;
  whatsappNumber?: string | null;
} = {}) {
  render(
    <StorePolicy
      className="custom"
      copy={copy ?? COPY[locale]}
      locale={locale}
      policy={policy}
      shell={DICTIONARIES[locale].storefront.shell}
      store={{ name: "LR Market", whatsappNumber }}
    />
  );
  const page = screen.getByTestId("store-policy");

  return {
    /** The way to the other pages, as name and address, in order. */
    helpLinks: () =>
      within(screen.getByTestId("store-policy-help"))
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    page,
    /** The section under `heading`: its paragraphs and lists. */
    section: (heading: string) => {
      const found = within(page)
        .getByRole("heading", { level: 2, name: heading })
        .closest("section");

      if (!found) {
        throw new Error(`No section under "${heading}"`);
      }

      return found;
    },
    within: within(page),
  };
}

describe("StorePolicy", () => {
  test("opens on the store's name, the page's one h1 and its opening line, then every section under its h2 in the copy's order", () => {
    const { page, within: inPage } = setup({ locale: "es" });

    expect(page).toHaveClass("custom");
    expect(page).toHaveAttribute("data-slot", "store-policy");
    expect(inPage.getByText("LR Market", { exact: true })).toHaveAttribute(
      "data-slot",
      "store-eyebrow"
    );
    expect(
      inPage
        .getAllByRole("heading")
        .map((heading) => [heading.tagName, heading.textContent])
    ).toEqual([
      ["H1", "Envíos y entregas"],
      ["H2", "Retirá en el puesto, sin costo"],
      ["H2", "Te lo mandamos por cadete o PedidosYa"],
      ["H2", "Te lo llevamos nosotros, sin costo"],
      ["H2", "Dónde entregamos"],
      ["H2", "Cuándo llega"],
      ["H2", "Cuando lo recibís"],
      // After the text: the way to the other pages.
      ["H2", "Ayuda"],
    ]);
    expect(inPage.getByTestId("store-policy-lead")).toHaveTextContent(
      /^Apenas confirmamos tu pedido, coordinamos la entrega con vos por WhatsApp\. Podés elegir cualquiera de estas tres formas\.$/u
    );
  });

  test("in English, the same page in English", () => {
    const { within: inPage, section } = setup({ locale: "en" });

    expect(inPage.getByRole("heading", { level: 1 })).toHaveTextContent(
      /^Shipping and delivery$/u
    );
    expect(section("Where we deliver")).toHaveTextContent(
      /^Where we deliverFor now we deliver in Montevideo only\.$/u
    );
  });

  test.each([
    [
      "es",
      "Si estás cerca del puesto o tu compra supera los $\u00A01.000, te lo llevamos nosotros sin costo, dentro de Montevideo.",
    ],
    [
      "en",
      "If you are near the stall or your order is over UYU\u00A01,000, we bring it to you ourselves at no cost, within Montevideo.",
    ],
  ] as const)(
    "in %s, writes the free delivery's amount as the site writes a price in that language",
    (locale, sentence) => {
      const { section } = setup({ locale });
      const heading = COPY[locale].pages.shipping.sections[2]?.title ?? "";

      expect(within(section(heading)).getByRole("paragraph").textContent).toBe(
        sentence
      );
    }
  );

  test("writes the exchange window in a heading, a sentence and a list of conditions", () => {
    const { section } = setup({ locale: "es", policy: "exchanges" });
    const exchanges = section("Cambios: tenés 30 días");

    expect(within(exchanges).getByRole("paragraph").textContent).toBe(
      "Podés cambiar cualquier artículo dentro de los 30 días corridos desde que lo recibiste."
    );
    expect(
      within(exchanges)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual([
      "El artículo tiene que estar sin uso, en las mismas condiciones en que lo recibiste y con su caja o empaque.",
      "Decinos tu número de pedido.",
      "Lo cambiás por otro artículo o por un vale por el mismo valor, para usar en la tienda.",
      "Si el artículo que elegís vale más, pagás la diferencia. Si vale menos, te queda un vale por la diferencia.",
    ]);
  });

  test("each section's heading carries its place in the address, so a link can lead to it", () => {
    const { page } = setup({ locale: "es" });

    expect(
      [...page.querySelectorAll("section > h2")].map((heading) => heading.id)
    ).toEqual([
      "retiro",
      "envio",
      "entrega-sin-costo",
      "donde",
      "cuando",
      "al-recibirlo",
    ]);
  });
});

describe("StorePolicy: the store's WhatsApp", () => {
  test("with a number, the closing line names it as people here write it, a link to the chat in another tab", () => {
    setup({ locale: "es" });
    const closing = screen.getByTestId("store-policy-closing");
    const link = within(closing).getByRole("link");

    expect(closing.textContent).toBe(
      "¿Dudas con tu envío? Escribinos por WhatsApp al 099 123 456 (se abre en otra pestaña)."
    );
    expect(link).toHaveTextContent(
      /^099 123 456 \(se abre en otra pestaña\)$/u
    );
    expect(link).toHaveAttribute("href", "https://wa.me/59899123456");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("with no number, every sentence that names it still reads whole, with no link and no gap", () => {
    setup({ locale: "es", whatsappNumber: null });
    const closing = screen.getByTestId("store-policy-closing");

    expect(closing.textContent).toBe(
      "¿Dudas con tu envío? Escribinos por WhatsApp."
    );
    expect(within(closing).queryByRole("link")).toBeNull();
  });

  test.each([
    [
      WHATSAPP,
      "LR Market is a business run by Lucas Regalado, based in Montevideo, Uruguay. You can reach us through this site, on WhatsApp at 099 123 456 (opens in a new tab) and on the contact page.",
    ],
    [
      null,
      "LR Market is a business run by Lucas Regalado, based in Montevideo, Uruguay. You can reach us through this site, on WhatsApp and on the contact page.",
    ],
  ])(
    "a sentence in the text takes the store's name and, with the number %s, reads as written",
    (whatsappNumber, sentence) => {
      const { section } = setup({ policy: "terms", whatsappNumber });

      expect(
        within(section("1. Who we are")).getByRole("paragraph").textContent
      ).toBe(sentence);
    }
  );

  test("in the text the number is a link on the page's ink; on the moss, in the accent", () => {
    const { section } = setup({ locale: "es", policy: "exchanges" });
    const inText = within(section("Cómo hacer un cambio")).getByRole("link");
    const onMoss = within(screen.getByTestId("store-policy-closing")).getByRole(
      "link"
    );

    expect(inText).toHaveAttribute("href", "https://wa.me/59899123456");
    expect(inText).not.toHaveClass("text-store-accent");
    expect(onMoss).toHaveClass("text-store-accent");
  });
});

describe("StorePolicy: links between the pages", () => {
  test.each([
    [
      "es",
      "shipping",
      [
        ["Cambios y devoluciones", "/politicas/cambios"],
        ["Términos y condiciones", "/politicas/terminos"],
        ["Página de contacto", "/contacto"],
      ],
    ],
    [
      "es",
      "exchanges",
      [
        ["Envíos y entregas", "/politicas/envios"],
        ["Términos y condiciones", "/politicas/terminos"],
        ["Página de contacto", "/contacto"],
      ],
    ],
    [
      "en",
      "terms",
      [
        ["Shipping and delivery", "/en/politicas/envios"],
        ["Exchanges and returns", "/en/politicas/cambios"],
        ["Contact page", "/en/contacto"],
      ],
    ],
  ] as const)(
    "in %s, the %s page leads to the other two and to the contact page, never to itself",
    (locale, policy, links) => {
      const { helpLinks } = setup({ locale, policy });

      expect(
        screen.getByRole("navigation", {
          name: DICTIONARIES[locale].storefront.shell.help,
        })
      ).toBe(screen.getByTestId("store-policy-help"));
      expect(helpLinks()).toEqual(links);
    }
  );

  test("where the shipping text names the exchanges page, its words are the link", () => {
    const { section } = setup({ locale: "es" });
    const received = section("Cuando lo recibís");

    expect(within(received).getByRole("paragraph").textContent).toBe(
      "Revisá que esté todo lo que pediste. Si algo no está bien, escribinos y lo solucionamos: mirá la página de cambios y devoluciones."
    );
    expect(
      within(received).getByRole("link", {
        name: "página de cambios y devoluciones",
      })
    ).toHaveAttribute("href", "/politicas/cambios");
  });

  test("the terms lead to the shipping, exchanges and contact pages where they name them, in the page's language", () => {
    const { section } = setup({ locale: "en", policy: "terms" });

    expect(
      within(section("7. Shipping and delivery")).getByRole("link", {
        name: "shipping and delivery page",
      })
    ).toHaveAttribute("href", "/en/politicas/envios");
    expect(
      within(section("8. Exchanges, returns and warranty")).getByRole("link", {
        name: "exchanges and returns page",
      })
    ).toHaveAttribute("href", "/en/politicas/cambios");
    expect(
      within(section("1. Who we are")).getByRole("link", {
        name: "contact page",
      })
    ).toHaveAttribute("href", "/en/contacto");
  });
});

describe("StorePolicy: the terms", () => {
  test.each([
    ["es", "Última actualización: 4 de diciembre de 2026"],
    ["en", "Last updated: December 4, 2026"],
  ] as const)(
    "in %s, say when they last changed, as a date",
    (locale, line) => {
      setup({ locale, policy: "terms" });
      const updated = screen.getByTestId("store-policy-updated");

      expect(updated.textContent).toBe(line);
      expect(updated.querySelector("time")).toHaveAttribute(
        "datetime",
        "2026-12-04"
      );
    }
  );

  test("have no closing line", () => {
    setup({ policy: "terms" });

    expect(screen.queryByTestId("store-policy-closing")).toBeNull();
  });

  test("a page without a date draws none, and its closing line is on the page", () => {
    setup({ policy: "shipping" });

    expect(screen.queryByTestId("store-policy-updated")).toBeNull();
    expect(screen.getByTestId("store-policy-closing")).toBeVisible();
  });
});

describe("StorePolicy: every page, in both languages", () => {
  test.each([
    ["es", "shipping", "Envíos y entregas"],
    ["es", "exchanges", "Cambios y devoluciones"],
    ["es", "terms", "Términos y condiciones"],
    ["en", "shipping", "Shipping and delivery"],
    ["en", "exchanges", "Exchanges and returns"],
    ["en", "terms", "Terms and conditions"],
  ] as const)(
    "in %s, the %s page is titled %s, one h1, and leaves no value unfilled",
    (locale, policy, title) => {
      const { page, within: inPage } = setup({ locale, policy });

      expect(page).toHaveAttribute("data-policy", policy);
      expect(
        inPage
          .getAllByRole("heading", { level: 1 })
          .map((heading) => heading.textContent)
      ).toEqual([title]);
      // Every `{value}` was filled: none is left as written.
      expect(page.textContent?.match(/\{\w*\}?/gu)).toBeNull();
      // And every section of the copy is on the page.
      expect(page.querySelectorAll("section > h2")).toHaveLength(
        COPY[locale].pages[policy].sections.length
      );
    }
  );

  test.each([
    ["es", "terms"],
    ["en", "terms"],
    ["es", "shipping"],
    ["es", "exchanges"],
  ] as const)(
    "in %s, the %s page renders without a React error: a sentence that starts with a value gives no two parts the same key",
    (locale, policy) => {
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const { section } = setup({ locale, policy });

      expect(errors).not.toHaveBeenCalled();
      // The terms' first sentence starts with the store's name.
      expect(
        policy === "terms"
          ? within(section(COPY[locale].pages.terms.sections[0]?.title ?? ""))
              .getByRole("paragraph")
              .textContent?.startsWith("LR Market ")
          : true
      ).toBe(true);
    }
  );

  test("a value the page does not know stays as written, never a crash", () => {
    const { section } = setup({
      copy: {
        ...en,
        pages: {
          ...en.pages,
          shipping: {
            ...en.pages.shipping,
            sections: [
              { body: ["Ask for {nothing} here."], id: "x", title: "Odd" },
            ],
          },
        },
      },
    });

    expect(within(section("Odd")).getByRole("paragraph").textContent).toBe(
      "Ask for {nothing} here."
    );
  });
});
