import { describe, expect, test, vi } from "vitest";

import { db } from "@/server/db";
import { holdRequest, settle } from "@/test/connection";

import { GET } from "./route";

vi.mock("server-only", () => ({}));

const services = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  findIndexableStore: vi.fn(),
  listIndexableArticles: vi.fn(),
  listIndexableCategories: vi.fn(),
  listIndexableCollections: vi.fn(),
  listIndexablePages: vi.fn(),
  listRunningPromotionPages: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: services.connection }));

vi.mock("@/server/services/collection-page", () => ({
  listIndexableCollections: services.listIndexableCollections,
}));

vi.mock("@/server/services/page-settings", () => ({
  listIndexablePages: services.listIndexablePages,
}));

vi.mock("@/server/services/promotion-page", () => ({
  listRunningPromotionPages: services.listRunningPromotionPages,
}));

vi.mock("@/server/services/seo", () => ({
  findIndexableStore: services.findIndexableStore,
  listIndexableArticles: services.listIndexableArticles,
  listIndexableCategories: services.listIndexableCategories,
}));

const ORIGIN = "https://lrmarket.example";

function makeStore() {
  return {
    currencyCode: "UYU",
    id: 7,
    name: "LR Market",
    translations: [
      { description: "Bijou en Montevideo.", locale: "es", tagline: "Bijou" },
    ],
    updatedAt: new Date("2026-11-10T12:00:00.000Z"),
  };
}

/** A request for `/{locale}/llms.txt`; `store: null` is a missing row. */
function setup({
  store = makeStore(),
}: { store?: ReturnType<typeof makeStore> | null } = {}) {
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  services.findIndexableStore.mockResolvedValue(store);
  services.listIndexableArticles.mockResolvedValue([
    {
      priceAmount: 69_000,
      slug: "anillo-sello",
      titles: [{ locale: "es", title: "Anillo sello" }],
    },
  ]);
  services.listIndexableCategories.mockResolvedValue([
    { name: "Anillos", path: "/bijouterie/anillos", slug: "anillos" },
  ]);
  // A list with no English name: all its words are in Spanish (FER-096).
  services.listIndexableCollections.mockResolvedValue([
    {
      description: { lang: "es", text: "Una lista de dijes." },
      lang: "es",
      name: "Ojo turco",
      path: "/ojo-turco",
      seoDescription: "Dijes contra la envidia.",
      updatedAt: new Date(),
    },
  ]);
  services.listIndexablePages.mockResolvedValue([
    { name: "Regalos", path: "/regalos", updatedAt: new Date() },
  ]);
  // A 3 x $ 600 with a lead only in Spanish (FER-099).
  services.listRunningPromotionPages.mockResolvedValue([
    {
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      description: { lang: "es", text: "Llevá tres por $ 600." },
      name: "Armá tu combo",
      slug: "combo",
      updatedAt: new Date(),
    },
  ]);

  return {
    get: async (locale: string) =>
      await GET(new Request(`${ORIGIN}/${locale}/llms.txt`), {
        params: Promise.resolve({ locale }),
      }),
  };
}

describe("GET /[locale]/llms.txt", () => {
  test.each([
    [
      "es",
      "## Categorías",
      `${ORIGIN}/bijouterie/anillos`,
      `${ORIGIN}/productos/anillo-sello`,
      `${ORIGIN}/en/llms.txt`,
    ],
    [
      "en",
      "## Categories",
      `${ORIGIN}/en/bijouterie/anillos`,
      `${ORIGIN}/en/productos/anillo-sello`,
      `${ORIGIN}/llms.txt`,
    ],
  ])(
    "serves the store's file in %s as Markdown, every link without a store in it",
    async (locale, heading, categoryUrl, articleUrl, otherLanguageUrl) => {
      // 01:00 UTC on Dec 6 is still Dec 5 in Montevideo: the store's day.
      vi.setSystemTime(new Date("2026-12-06T01:00:00.000Z"));
      const { get } = setup();

      const response = await get(locale);
      const body = await response.text();

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(
        "text/markdown; charset=utf-8"
      );
      expect(body.startsWith("# LR Market\n\n> Bijou\n")).toBe(true);
      expect(body).toContain(`${heading}\n`);
      expect(body).toContain(`(${categoryUrl})`);
      expect(body).toContain(`(${articleUrl})`);
      expect(body).toContain(`(${otherLanguageUrl})`);
      expect(services.findIndexableStore).toHaveBeenCalledExactlyOnceWith(db);
      expect(services.listIndexableArticles).toHaveBeenCalledExactlyOnceWith(
        db,
        { storeId: 7 }
      );
      expect(services.listIndexableCategories).toHaveBeenCalledExactlyOnceWith(
        db,
        { locale, storeId: 7 }
      );
      // The store's published lists (FER-096), each with what it is in the
      // file's language, as its page tells search engines (FER-099): none of
      // its Spanish words are told in English.
      expect(body).toContain(
        locale === "en"
          ? `- [Ojo turco](${ORIGIN}/en/ojo-turco)\n`
          : `- [Ojo turco](${ORIGIN}/ojo-turco): Dijes contra la envidia.\n`
      );
      expect(services.listIndexableCollections).toHaveBeenCalledExactlyOnceWith(
        db,
        { locale, storeId: 7 }
      );
      // The store's pages (FER-060), in the file's language.
      expect(body).toContain(
        `(${ORIGIN}${locale === "en" ? "/en" : ""}/regalos)`
      );
      expect(services.listIndexablePages).toHaveBeenCalledExactlyOnceWith(db, {
        locale,
        storeId: 7,
      });
      // The promotions running on the store's day (FER-093), each with
      // what it is in the file's language (FER-099), as its page tells
      // search engines: its lead, else its rule, on one line of plain
      // spaces.
      expect(body).toContain(
        locale === "en"
          ? `- [Armá tu combo](${ORIGIN}/en/promos/combo): 3 for UYU 600 at LR Market: take 3 articles of the promotion for UYU 600.\n`
          : `- [Armá tu combo](${ORIGIN}/promos/combo): Llevá tres por $ 600.\n`
      );
      expect(
        services.listRunningPromotionPages
      ).toHaveBeenCalledExactlyOnceWith(db, {
        locale,
        storeId: 7,
        today: "2026-12-05",
      });
      // The shipping, exchanges and terms pages (FER-103), each with what
      // its page tells search engines: the store's name and the policy's
      // figures filled in, in the file's language, the amount as a price
      // of the site, on one line of plain spaces.
      expect(body).toContain(
        locale === "en"
          ? [
              "## Help",
              "",
              `- [Shipping and delivery](${ORIGIN}/en/politicas/envios): How your LR Market order reaches you: pickup at stall 86 of Feria del Prado, courier or PedidosYa delivery in Montevideo, and free delivery on orders over UYU 1,000.`,
              `- [Exchanges and returns](${ORIGIN}/en/politicas/cambios): You have 30 days to exchange your LR Market purchase. Also how to withdraw from an online purchase and what we do if an item arrives faulty.`,
              `- [Terms and conditions](${ORIGIN}/en/politicas/terminos): The conditions for buying at LR Market: orders, prices, payment methods, shipping, exchanges, personal data and governing law.`,
              "",
            ].join("\n")
          : [
              "## Ayuda",
              "",
              `- [Envíos y entregas](${ORIGIN}/politicas/envios): Cómo te llega tu pedido de LR Market: retiro en el puesto 86 de la Feria del Prado, envío por cadete o PedidosYa en Montevideo, y entrega sin costo en compras de más de $ 1.000.`,
              `- [Cambios y devoluciones](${ORIGIN}/politicas/cambios): Tenés 30 días para cambiar tu compra en LR Market. También cómo arrepentirte de una compra por internet y qué hacemos si un artículo llega fallado.`,
              `- [Términos y condiciones](${ORIGIN}/politicas/terminos): Las condiciones para comprar en LR Market: pedidos, precios, medios de pago, envíos, cambios, datos personales y ley aplicable.`,
              "",
            ].join("\n")
      );
    }
  );

  test("reads the store only once a request is there, so the build needs no database", async () => {
    const { get } = setup();
    const request = holdRequest(services.connection);

    const response = get("es");
    await settle();

    expect(services.connection).toHaveBeenCalledExactlyOnceWith();
    expect(services.findIndexableStore).not.toHaveBeenCalled();

    request.arrive();

    expect((await response).status).toBe(200);
    expect(services.findIndexableStore).toHaveBeenCalledExactlyOnceWith(db);
  });

  test("answers 404 when the store's row is missing, listing nothing", async () => {
    const { get } = setup({ store: null });

    const response = await get("es");

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
    expect(services.listIndexableArticles).not.toHaveBeenCalled();
    expect(services.listIndexableCategories).not.toHaveBeenCalled();
  });

  test("answers 404 for a language the product does not speak, before any read", async () => {
    const { get } = setup();

    const response = await get("fr");

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
    expect(services.connection).not.toHaveBeenCalled();
    expect(services.findIndexableStore).not.toHaveBeenCalled();
  });
});
