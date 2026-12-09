import type { Locator } from "@playwright/test";

import {
  type DbFixture,
  expect,
  IGNORE_HTTPS_ERRORS,
  requireBaseURL,
  STORE_SETTINGS,
  test,
  uniqueTag,
} from "../../fixtures";
import { StorePage } from "../../page-objects/store.page";

// FER-103. The shipping, exchanges and terms pages, with the run's settings
// (`STORE_SETTINGS`: the store's name and a WhatsApp number). A store with
// no number is `store-settings.serial.e2e.ts`'s, which may change them.
test.use({ storageState: { cookies: [], origins: [] } });

const BINGBOT =
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";

const WA_HREF = `https://wa.me/${STORE_SETTINGS.whatsappNumber.slice(1)}`;

const STORE = STORE_SETTINGS.name;

/**
 * Each page in both languages: its address (the same Spanish path, English
 * under `/en`), its title, its description for search engines and the first
 * words of its last section, which a reader reaches only if the whole text
 * was sent.
 */
const PAGES = [
  {
    en: {
      description: `How your ${STORE} order reaches you: pickup at stall 86 of Feria del Prado, courier or PedidosYa delivery in Montevideo, and free delivery on orders over $ 1,000.`,
      last: "Check that everything you ordered is there.",
      title: "Shipping and delivery",
    },
    es: {
      description: `Cómo te llega tu pedido de ${STORE}: retiro en el puesto 86 de la Feria del Prado, envío por cadete o PedidosYa en Montevideo, y entrega sin costo en compras de más de $ 1.000.`,
      last: "Revisá que esté todo lo que pediste.",
      title: "Envíos y entregas",
    },
    path: "/politicas/envios",
  },
  {
    en: {
      description: `You have 30 days to exchange your ${STORE} purchase. Also how to withdraw from an online purchase and what we do if an item arrives faulty.`,
      last: "Normal wear from use, and damage from knocks",
      title: "Exchanges and returns",
    },
    es: {
      description: `Tenés 30 días para cambiar tu compra en ${STORE}. También cómo arrepentirte de una compra por internet y qué hacemos si un artículo llega fallado.`,
      last: "El desgaste normal por el uso y los daños por golpes",
      title: "Cambios y devoluciones",
    },
    path: "/politicas/cambios",
  },
  {
    en: {
      description: `The conditions for buying at ${STORE}: orders, prices, payment methods, shipping, exchanges, personal data and governing law.`,
      last: "Any dispute is settled before the competent courts of Uruguay.",
      title: "Terms and conditions",
    },
    es: {
      description: `Las condiciones para comprar en ${STORE}: pedidos, precios, medios de pago, envíos, cambios, datos personales y ley aplicable.`,
      last: "Cualquier diferencia se resuelve ante los tribunales competentes de Uruguay.",
      title: "Términos y condiciones",
    },
    path: "/politicas/terminos",
  },
] as const;

/** The exchange policy as an offer states it, leading to `link`. */
function returnPolicy(link: string) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "UY",
    merchantReturnDays: 30,
    merchantReturnLink: link,
    refundType: [
      "https://schema.org/ExchangeRefund",
      "https://schema.org/StoreCreditRefund",
    ],
    returnFees: "https://schema.org/FreeReturn",
    returnMethod: "https://schema.org/ReturnInStore",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  };
}

/** A published article of the test's own, at `priceAmount` pesos' cents. */
async function seedArticle(
  { db }: { db: DbFixture["db"] },
  priceAmount: number
) {
  const tag = uniqueTag();
  const rings = await db.seed.createCategory({
    nameEs: `Anillos ${tag}`,
    slug: `anillos-${tag}`,
  });

  return await db.seed.createArticle({
    categoryId: rings.id,
    priceAmount,
    title: `Anillo ${tag}`,
  });
}

/** A block's edges, in whole pixels. */
async function edgesOf(block: Locator) {
  const box = await block.boundingBox();

  if (!box) {
    throw new Error("The block has no box: it is not drawn");
  }

  return {
    bottom: Math.round(box.y + box.height),
    left: Math.round(box.x),
    right: Math.round(box.x + box.width),
    top: Math.round(box.y),
    width: Math.round(box.width),
  };
}

test.describe("The policy pages", () => {
  for (const [locale, prefix] of [
    ["es", ""],
    ["en", "/en"],
  ] as const) {
    test(`in ${locale}, each of the three answers with its one h1, its own title and description, its canonical address and its twin`, async ({
      page,
    }) => {
      const storePage = new StorePage(page);

      for (const entry of PAGES) {
        const { description, title } = entry[locale];
        const response = await page.goto(`${prefix}${entry.path}`);

        expect(response?.status()).toBe(200);
        await storePage.expectDocumentLanguage(locale);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(page).toHaveTitle(`${title} · ${STORE}`);
        await expect
          .poll(async () => await storePage.readMeta("description"))
          .toBe(description);
        await expect
          .poll(async () => await storePage.readLinkHref("canonical"))
          .toMatch(
            new RegExp(String.raw`^https?://[^/]+${prefix}${entry.path}$`, "u")
          );
        await expect
          .poll(async () => await storePage.readLinkHref("alternate", "es"))
          .toMatch(new RegExp(String.raw`^https?://[^/]+${entry.path}$`, "u"));
        await expect
          .poll(async () => await storePage.readLinkHref("alternate", "en"))
          .toMatch(
            new RegExp(String.raw`^https?://[^/]+/en${entry.path}$`, "u")
          );
      }
    });
  }

  test("the shipping page says how an order arrives, names the store's WhatsApp as people here write it, and leads to the exchanges page, the terms and the contact page", async ({
    page,
  }) => {
    await page.goto("/politicas/envios");
    const policy = page.getByTestId("store-policy");

    await expect(policy.getByText(STORE, { exact: true })).toBeVisible();
    await expect(policy.getByRole("heading", { level: 2 })).toHaveText([
      "Retirá en el puesto, sin costo",
      "Te lo mandamos por cadete o PedidosYa",
      "Te lo llevamos nosotros, sin costo",
      "Dónde entregamos",
      "Cuándo llega",
      "Cuando lo recibís",
      "Ayuda",
    ]);
    // The amount is the policy's, written as Spanish writes it.
    await expect(policy.getByTestId("store-policy-text")).toContainText(
      "Si estás cerca del puesto o tu compra supera los $ 1.000, te lo llevamos nosotros sin costo, dentro de Montevideo."
    );
    const closing = policy.getByTestId("store-policy-closing");
    await expect(closing).toHaveText(
      "¿Dudas con tu envío? Escribinos por WhatsApp al 099 123 456 (se abre en otra pestaña)."
    );
    await expect(closing.getByRole("link")).toHaveAttribute("href", WA_HREF);
    await expect(closing.getByRole("link")).toHaveAttribute("target", "_blank");

    // Where the text names the exchanges page, its words lead there.
    await policy
      .getByRole("link", { name: "página de cambios y devoluciones" })
      .click();
    await expect(page).toHaveURL(/\/politicas\/cambios$/u);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Cambios y devoluciones"
    );
    // The exchange window, the policy's 30 days.
    await expect(
      page.getByRole("heading", { level: 2, name: "Cambios: tenés 30 días" })
    ).toBeVisible();

    // Each page leads to the other two and to the contact page.
    const help = page
      .getByTestId("store-policy")
      .getByRole("navigation", { name: "Ayuda" });
    await expect(help.getByRole("link")).toHaveText([
      "Envíos y entregas",
      "Términos y condiciones",
      "Página de contacto",
    ]);
    await help.getByRole("link", { name: "Términos y condiciones" }).click();
    await expect(page).toHaveURL(/\/politicas\/terminos$/u);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Términos y condiciones"
    );
    await expect(page.getByTestId("store-policy-updated")).toHaveText(
      "Última actualización: 4 de diciembre de 2026"
    );
    await page
      .getByTestId("store-policy-text")
      .getByRole("link", { name: "página de contacto" })
      .click();
    await expect(page).toHaveURL(/\/contacto$/u);
    await expect(page.getByTestId("store-contact")).toBeVisible();
    // And the contact page leads back to the three.
    await expect(
      page.getByTestId("store-contact-policies").getByRole("link")
    ).toHaveText([
      "Envíos y entregas",
      "Cambios y devoluciones",
      "Términos y condiciones",
    ]);
  });

  test("in English, the terms lead to the English shipping and exchanges pages", async ({
    page,
  }) => {
    await page.goto("/en/politicas/terminos");
    const text = page.getByTestId("store-policy-text");

    await expect(page.getByTestId("store-policy-updated")).toHaveText(
      "Last updated: December 4, 2026"
    );
    await expect(
      text.getByRole("link", { name: "shipping and delivery page" })
    ).toHaveAttribute("href", "/en/politicas/envios");
    await expect(
      text.getByRole("link", { name: "exchanges and returns page" })
    ).toHaveAttribute("href", "/en/politicas/cambios");
    await expect(
      text.getByRole("link", { name: "contact page" })
    ).toHaveAttribute("href", "/en/contacto");
  });

  test("a crawler that runs no script finds each page's whole text in the HTML, down to its last section, with its footer and where it sits", async ({
    baseURL,
    browser,
  }) => {
    // A hand-made context gets none of the config's `use` options.
    const context = await browser.newContext({
      baseURL: requireBaseURL(baseURL),
      ignoreHTTPSErrors: IGNORE_HTTPS_ERRORS,
      javaScriptEnabled: false,
      userAgent: BINGBOT,
    });

    try {
      const page = await context.newPage();
      const storePage = new StorePage(page);

      for (const [locale, prefix] of [
        ["es", ""],
        ["en", "/en"],
      ] as const) {
        for (const entry of PAGES) {
          const { last, title } = entry[locale];
          const response = await page.goto(`${prefix}${entry.path}`);

          expect(response?.status()).toBe(200);
          await expect(page.getByRole("heading", { level: 1 })).toHaveText(
            title
          );
          await expect(page.getByTestId("store-policy-text")).toContainText(
            last
          );
          await expect(
            page
              .getByTestId("store-policy")
              .getByRole("navigation")
              .getByRole("link")
          ).toHaveCount(3);
          await expect(storePage.getFooter()).toBeVisible();
          expect(await storePage.readStructuredData()).toEqual([
            {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  item: new URL(prefix === "" ? "/" : prefix, page.url()).href,
                  name: "Home",
                  position: 1,
                },
                {
                  "@type": "ListItem",
                  item: new URL(`${prefix}${entry.path}`, page.url()).href,
                  name: title,
                  position: 2,
                },
              ],
            },
          ]);
        }
      }

      // The number is in the HTML too, a link that needs no script.
      await page.goto("/politicas/cambios");
      await expect(
        page.getByTestId("store-policy-closing").getByRole("link")
      ).toHaveAttribute("href", WA_HREF);
    } finally {
      await context.close();
    }
  });

  test("on a computer the text keeps a readable line with the closing line and the other pages beside it; on a 360 px phone they follow it and nothing scrolls sideways", async ({
    page,
  }) => {
    const storePage = new StorePage(page);
    const text = page.getByTestId("store-policy-text");
    const closing = page.getByTestId("store-policy-closing");
    const help = page.getByTestId("store-policy-help");

    await page.setViewportSize({ height: 900, width: 1280 });
    await page.goto("/politicas/envios");
    await expect(text).toBeVisible();
    const wide = {
      closing: await edgesOf(closing),
      help: await edgesOf(help),
      text: await edgesOf(text),
    };
    // A column of text a line of which is read in one sweep (65 characters
    // of 16 px Geist are about 600 px), never the window's whole width.
    expect(wide.text.width).toBeGreaterThanOrEqual(480);
    expect(wide.text.width).toBeLessThanOrEqual(720);
    // The moss tile and the other pages beside it, one over the other.
    expect(wide.closing.left).toBeGreaterThan(wide.text.right);
    expect(wide.closing.top).toBe(wide.text.top);
    expect(wide.help.left).toBe(wide.closing.left);
    expect(wide.help.top).toBeGreaterThan(wide.closing.bottom);

    await page.setViewportSize({ height: 780, width: 360 });
    await page.goto("/politicas/envios");
    await expect(text).toBeVisible();
    const narrow = {
      closing: await edgesOf(closing),
      help: await edgesOf(help),
      text: await edgesOf(text),
    };
    // One column, the page's width less its 16 px margins.
    expect(
      [narrow.text, narrow.closing, narrow.help].map((box) => [
        box.left,
        box.width,
      ])
    ).toEqual([
      [16, 360 - 32],
      [16, 360 - 32],
      [16, 360 - 32],
    ]);
    expect(narrow.closing.top).toBeGreaterThan(narrow.text.bottom);
    expect(narrow.help.top).toBeGreaterThan(narrow.closing.bottom);
    // Each way to another page is a thumb's target.
    const link = await edgesOf(help.getByRole("link").first());
    expect(link.bottom - link.top).toBeGreaterThanOrEqual(44);
    await storePage.expectNoHorizontalScroll();
  });

  test("an address under /politicas that is not one of the three, and /politicas itself, answer a real 404", async ({
    page,
  }) => {
    for (const path of ["/politicas", "/politicas/otra"]) {
      const response = await page.goto(path);

      expect(response?.status()).toBe(404);
      await expect(new StorePage(page).getNotFoundHeading()).toBeVisible();
    }

    // In English too, with the not-found page in English.
    const response = await page.goto("/en/politicas");

    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { level: 1, name: "This page doesn't exist" })
    ).toBeVisible();
  });
});

test.describe("The ways to the policy pages", () => {
  test("the footer's help block leads to the three in both languages", async ({
    page,
  }) => {
    const storePage = new StorePage(page);
    await storePage.goto();
    const help = storePage.getFooter().getByRole("region", { name: "Ayuda" });

    await expect(help.getByRole("link")).toHaveText([
      "Envíos y entregas",
      "Cambios y devoluciones",
      "Términos y condiciones",
      "Página de contacto",
    ]);
    await expect(
      help.getByRole("link", { name: "Cambios y devoluciones" })
    ).toHaveAttribute("href", "/politicas/cambios");
    await expect(
      help.getByRole("link", { name: "Términos y condiciones" })
    ).toHaveAttribute("href", "/politicas/terminos");
    await help.getByRole("link", { name: "Envíos y entregas" }).click();
    await expect(page).toHaveURL(/\/politicas\/envios$/u);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Envíos y entregas"
    );

    await storePage.gotoEnglish();
    const helpInEnglish = storePage
      .getFooter()
      .getByRole("region", { name: "Help" });
    await expect(
      helpInEnglish.getByRole("link", { name: "Shipping and delivery" })
    ).toHaveAttribute("href", "/en/politicas/envios");
    await expect(
      helpInEnglish.getByRole("link", { name: "Exchanges and returns" })
    ).toHaveAttribute("href", "/en/politicas/cambios");
    await expect(
      helpInEnglish.getByRole("link", { name: "Terms and conditions" })
    ).toHaveAttribute("href", "/en/politicas/terminos");
  });

  test("an article leads to the shipping and exchanges pages from beside its share button, quietly, and from nowhere near its buy action", async ({
    db,
    page,
  }) => {
    const article = await seedArticle({ db }, 89_000);
    await page.setViewportSize({ height: 780, width: 360 });
    await page.goto(`/productos/${article.slug}`);
    const view = page.getByTestId("store-article");
    const policies = view.getByTestId("store-article-policies");

    await expect(policies.getByRole("link")).toHaveText([
      "Envíos y entregas",
      "Cambios hasta 30 días",
    ]);
    // The only ways to them on the article itself (the footer has its own).
    await expect(
      view.getByRole("link", { name: /Envíos|Cambios/u })
    ).toHaveCount(2);
    // On the photos, in the row the share button is in, after it; the buy
    // action is further down the page, under the photos on a phone.
    const share = await edgesOf(
      view.getByRole("button", { name: "Compartir" })
    );
    const shipping = await edgesOf(
      policies.getByRole("link", { name: "Envíos y entregas" })
    );
    const exchanges = await edgesOf(
      policies.getByRole("link", { name: "Cambios hasta 30 días" })
    );
    const buy = await edgesOf(
      view.getByRole("button", { name: "Agregar al carrito" })
    );
    expect(shipping.top).toBe(share.top);
    expect(shipping.left).toBeGreaterThan(share.right);
    expect(buy.top).toBeGreaterThan(exchanges.bottom + 100);
    // On a 360 px phone the second moves under the first, inside the page.
    expect(exchanges.top).toBeGreaterThan(shipping.bottom);
    expect(exchanges.left).toBe(shipping.left);
    expect(Math.max(shipping.right, exchanges.right)).toBeLessThanOrEqual(360);
    // Smaller than the buy action, as tall as the share button.
    expect(shipping.bottom - shipping.top).toBe(share.bottom - share.top);
    expect(shipping.bottom - shipping.top).toBeLessThan(buy.bottom - buy.top);
    await new StorePage(page).expectNoHorizontalScroll();

    await policies.getByRole("link", { name: "Cambios hasta 30 días" }).click();
    await expect(page).toHaveURL(/\/politicas\/cambios$/u);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Cambios y devoluciones"
    );
  });

  test("in English, an article's links lead to the English pages", async ({
    db,
    page,
  }) => {
    const article = await seedArticle({ db }, 89_000);
    await page.goto(`/en/productos/${article.slug}`);
    const policies = page.getByTestId("store-article-policies");

    await expect(
      policies.getByRole("link", { name: "Shipping and delivery" })
    ).toHaveAttribute("href", "/en/politicas/envios");
    await expect(
      policies.getByRole("link", { name: "Exchanges within 30 days" })
    ).toHaveAttribute("href", "/en/politicas/cambios");
  });

  test("the sitemap lists the three pages in both languages", async ({
    page,
  }) => {
    const sitemap = await (await page.request.get("/sitemap.xml")).text();
    const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (match) => new URL(match[1] ?? "").pathname
    );

    expect(paths.filter((path) => path.includes("/politicas/"))).toEqual([
      "/politicas/envios",
      "/en/politicas/envios",
      "/politicas/cambios",
      "/en/politicas/cambios",
      "/politicas/terminos",
      "/en/politicas/terminos",
    ]);
  });

  for (const [locale, prefix, heading] of [
    ["es", "", "## Ayuda"],
    ["en", "/en", "## Help"],
  ] as const) {
    test(`llms.txt links the three pages in ${locale}, each with what it says`, async ({
      request,
    }) => {
      const body = await (await request.get(`${prefix}/llms.txt`)).text();
      const lines = body.split("\n");
      const start = lines.indexOf(heading);

      expect(start).toBeGreaterThan(0);
      expect(
        lines
          .slice(start + 2, start + 5)
          .map((line) => line.replace(/\(https?:\/\/[^/)]+/u, "("))
      ).toEqual(
        PAGES.map(
          (entry) =>
            `- [${entry[locale].title}](${prefix}${entry.path}): ${entry[locale].description}`
        )
      );
    });
  }
});

test.describe("An article's structured data", () => {
  for (const [priceAmount, price, free] of [
    // One peso under $ 1.000: the delivery's cost depends on the area.
    [99_900, "999.00", false],
    [100_000, "1000.00", true],
  ] as const) {
    test(`an article at $ ${price} states the 30-day exchange policy${free ? " and free delivery to Montevideo" : ", and nothing of shipping"}, never a review`, async ({
      db,
      page,
    }) => {
      const article = await seedArticle({ db }, priceAmount);
      await page.goto(`/productos/${article.slug}`);
      const [parsed] = await new StorePage(page).readStructuredData();
      const product: unknown = Array.isArray(parsed) ? parsed[0] : null;

      expect(product).toMatchObject({ "@type": "Product" });
      expect(product).toHaveProperty("offers", {
        "@type": "Offer",
        availability: "https://schema.org/InStock",
        hasMerchantReturnPolicy: returnPolicy(
          new URL("/politicas/cambios", page.url()).href
        ),
        price,
        priceCurrency: "UYU",
        seller: { "@type": "Organization", name: STORE },
        ...(free
          ? {
              shippingDetails: {
                "@type": "OfferShippingDetails",
                shippingDestination: {
                  "@type": "DefinedRegion",
                  addressCountry: "UY",
                  addressRegion: "MO",
                },
                shippingRate: {
                  "@type": "MonetaryAmount",
                  currency: "UYU",
                  value: 0,
                },
              },
            }
          : {}),
        url: new URL(`/productos/${article.slug}`, page.url()).href,
      });
      // The store has no reviews: nothing says it has.
      expect(product).not.toHaveProperty("aggregateRating");
      expect(product).not.toHaveProperty("review");
    });
  }

  test("in English, the exchange policy leads to the English exchanges page", async ({
    db,
    page,
  }) => {
    const article = await seedArticle({ db }, 120_000);
    await page.goto(`/en/productos/${article.slug}`);
    const [parsed] = await new StorePage(page).readStructuredData();
    const product: unknown = Array.isArray(parsed) ? parsed[0] : null;

    expect(product).toHaveProperty(
      "offers.hasMerchantReturnPolicy",
      returnPolicy(new URL("/en/politicas/cambios", page.url()).href)
    );
  });

  test("the home tells search engines the store's exchange policy", async ({
    page,
  }) => {
    const storePage = new StorePage(page);
    await storePage.goto();
    const [parsed] = await storePage.readStructuredData();
    const organization: unknown = Array.isArray(parsed)
      ? parsed.find(
          (entry: { "@type"?: string }) => entry["@type"] === "Organization"
        )
      : null;

    expect(organization).toHaveProperty(
      "hasMerchantReturnPolicy",
      returnPolicy(new URL("/politicas/cambios", page.url()).href)
    );
  });
});
