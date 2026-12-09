import { render, screen } from "@testing-library/react";
import { isValidElement, type ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { policies as en } from "@/content/en/policies";
import { policies as es } from "@/content/es/policies";
import type { Locale } from "@/lib/i18n/config";
import type { PublicStore } from "@/server/services/store";
import { holdRequest, settle } from "@/test/connection";
import { DICTIONARIES } from "@/test/i18n";

import { StorePageFooter } from "../store-page-footer";
import { PolicyPageView, policyMetadata } from "./policy-page";

const { connection, frameProps, policyProps, readStore, shellOf } = vi.hoisted(
  () => ({
    connection: vi.fn(async () => undefined),
    frameProps: vi.fn<(props: Record<string, unknown>) => void>(),
    policyProps: vi.fn<(props: Record<string, unknown>) => void>(),
    readStore: vi.fn<() => Promise<PublicStore | null>>(),
    shellOf: vi.fn((store: { name: string }, locale: string) => ({
      shellOf: `${store.name} ${locale}`,
    })),
  })
);

// The frame's parts have their own tests (`store-shell.test.ts`).
vi.mock("../store-shell", () => ({ shellOf }));

// The frame has its own tests; here it records what the page handed it.
vi.mock("@/app/_components/organisms/store-frame", () => ({
  StoreFrame: ({
    children,
    ...props
  }: Record<string, unknown> & { children: ReactNode }) => {
    frameProps(props);
    return <div data-testid="store-frame">{children}</div>;
  },
}));

// `server-only` throws on import outside a React Server Components build.
vi.mock("server-only", () => ({}));

vi.mock("next/server", () => ({ connection }));

// The cached read has its own tests; here it answers what the test says.
vi.mock("@/server/cache/store", () => ({ readStore }));

// The page's view has its own tests; here it records what it was handed.
vi.mock("@/app/_components/organisms/store-policy", () => ({
  StorePolicy: (props: Record<string, unknown>) => {
    policyProps(props);
    return <div data-testid="policy-view" />;
  },
}));

vi.mock("@/lib/seo/origin", () => ({
  absoluteUrl: (path: string) => `http://localhost:3000${path}`,
}));

// The footer has its own tests; here it only shows whose it is.
vi.mock("../store-page-footer", () => ({
  StorePageFooter: ({
    locale,
    store,
  }: {
    locale: Locale;
    store: PublicStore;
  }) => <footer data-testid="footer">{`${store.name} ${locale}`}</footer>,
}));

const COPY = { en, es };

function makeStore(overrides: Partial<PublicStore> = {}): PublicStore {
  return {
    currencyCode: "UYU",
    id: 7,
    instagramUrl: null,
    name: "Sample Store",
    tiktokUrl: null,
    translations: [],
    whatsappNumber: "+59899123456",
    ...overrides,
  };
}

async function makeParams(locale: string) {
  return await Promise.resolve({ locale });
}

async function setup({
  locale = "es",
  policy = "shipping",
  store = makeStore(),
}: {
  locale?: Locale;
  policy?: "exchanges" | "shipping" | "terms";
  store?: PublicStore;
} = {}) {
  readStore.mockResolvedValue(store);
  const page = await PolicyPageView({ params: makeParams(locale), policy });
  render(page);

  return { main: screen.getByTestId("store-policy-page"), page };
}

/** The page's JSON-LD, as a search engine reads it. */
function structuredData(): unknown {
  const script = document.querySelector('script[type="application/ld+json"]');

  return JSON.parse(script?.textContent ?? "null");
}

describe("PolicyPageView", () => {
  test.each([
    ["es", "shipping"],
    ["es", "exchanges"],
    ["en", "terms"],
  ] as const)(
    "in %s, hands the view the %s policy, the store and the words in that language",
    async (locale, policy) => {
      const { main } = await setup({ locale, policy });

      expect(main.tagName).toBe("MAIN");
      expect(policyProps).toHaveBeenCalledExactlyOnceWith({
        copy: COPY[locale],
        locale,
        policy,
        shell: DICTIONARIES[locale].storefront.shell,
        store: makeStore(),
      });
      expect(main).toContainElement(screen.getByTestId("policy-view"));
    }
  );

  test.each([
    ["es", "shipping", "/politicas/envios"],
    ["en", "exchanges", "/politicas/cambios"],
    ["en", "terms", "/politicas/terminos"],
  ] as const)(
    "in %s, the %s page sits in the store's frame, made from the store it read, marked as %s",
    async (locale, policy, currentPath) => {
      await setup({ locale, policy });

      expect(frameProps).toHaveBeenCalledExactlyOnceWith({
        copy: DICTIONARIES[locale].storefront.shell,
        currentPath,
        locale,
        shellOf: `Sample Store ${locale}`,
      });
      expect(screen.getByTestId("footer")).toHaveTextContent(
        `Sample Store ${locale}`
      );
    }
  );

  test("puts the page and its footer behind no boundary, so a crawler that runs no script reads them in the HTML", async () => {
    const { page } = await setup();
    const children = isValidElement<{ children?: ReactNode }>(page)
      ? page.props.children
      : null;
    const parts: unknown[] = Array.isArray(children) ? children : [children];

    expect(
      parts.map((part) => (isValidElement(part) ? part.type : null))
    ).toEqual(["main", StorePageFooter]);
  });

  test("reads the store only once a request is there: the build has no database", async () => {
    readStore.mockResolvedValue(makeStore());
    const request = holdRequest(connection);

    const pending = PolicyPageView({
      params: makeParams("es"),
      policy: "shipping",
    });
    await settle();

    expect(readStore).not.toHaveBeenCalled();

    request.arrive();
    await pending;

    expect(readStore).toHaveBeenCalledExactlyOnceWith();
  });

  test("answers the not-found page before the store's row exists", async () => {
    readStore.mockResolvedValue(null);

    await expect(
      PolicyPageView({ params: makeParams("es"), policy: "terms" })
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  test.each([
    [
      "es",
      "exchanges",
      "http://localhost:3000/",
      "http://localhost:3000/politicas/cambios",
      "Cambios y devoluciones",
    ],
    [
      "en",
      "terms",
      "http://localhost:3000/en",
      "http://localhost:3000/en/politicas/terminos",
      "Terms and conditions",
    ],
  ] as const)(
    "in %s, tells search engines where the %s page sits, and nothing of reviews",
    async (locale, policy, home, here, title) => {
      await setup({ locale, policy });

      expect(structuredData()).toEqual({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", item: home, name: "Home", position: 1 },
          { "@type": "ListItem", item: here, name: title, position: 2 },
        ],
      });
    }
  );
});

describe("policyMetadata", () => {
  test.each([
    [
      "es",
      "shipping",
      "Envíos y entregas",
      "Cómo te llega tu pedido de Sample Store: retiro en el puesto 86 de la Feria del Prado, envío por cadete o PedidosYa en Montevideo, y entrega sin costo en compras de más de $\u00A01.000.",
      "/politicas/envios",
    ],
    [
      "en",
      "shipping",
      "Shipping and delivery",
      "How your Sample Store order reaches you: pickup at stall 86 of Feria del Prado, courier or PedidosYa delivery in Montevideo, and free delivery on orders over UYU\u00A01,000.",
      "/politicas/envios",
    ],
    [
      "es",
      "exchanges",
      "Cambios y devoluciones",
      "Tenés 30 días para cambiar tu compra en Sample Store. También cómo arrepentirte de una compra por internet y qué hacemos si un artículo llega fallado.",
      "/politicas/cambios",
    ],
    [
      "en",
      "exchanges",
      "Exchanges and returns",
      "You have 30 days to exchange your Sample Store purchase. Also how to withdraw from an online purchase and what we do if an item arrives faulty.",
      "/politicas/cambios",
    ],
    [
      "es",
      "terms",
      "Términos y condiciones",
      "Las condiciones para comprar en Sample Store: pedidos, precios, medios de pago, envíos, cambios, datos personales y ley aplicable.",
      "/politicas/terminos",
    ],
    [
      "en",
      "terms",
      "Terms and conditions",
      "The conditions for buying at Sample Store: orders, prices, payment methods, shipping, exchanges, personal data and governing law.",
      "/politicas/terminos",
    ],
  ] as const)(
    "in %s, the %s page is titled %j with the store's name, described in that language with the policy's figures, with its canonical address and both languages",
    async (locale, policy, title, description, path) => {
      readStore.mockResolvedValue(makeStore());

      await expect(policyMetadata(policy, makeParams(locale))).resolves.toEqual(
        {
          alternates: {
            canonical: locale === "en" ? `/en${path}` : path,
            languages: { en: `/en${path}`, es: path, "x-default": path },
          },
          description,
          openGraph: {
            description,
            images: [
              {
                alt: "LR Market",
                height: 630,
                type: "image/png",
                url: `/${locale}/opengraph-image`,
                width: 1200,
              },
            ],
            siteName: "Sample Store",
            title,
            type: "website",
          },
          title: { absolute: `${title} · Sample Store` },
        }
      );
    }
  );

  test("reads the store only once a request is there", async () => {
    readStore.mockResolvedValue(makeStore());
    const request = holdRequest(connection);

    const pending = policyMetadata("shipping", makeParams("es"));
    await settle();

    expect(readStore).not.toHaveBeenCalled();

    request.arrive();
    await pending;

    expect(readStore).toHaveBeenCalledExactlyOnceWith();
  });

  test("before the store's row exists, is titled by the page alone", async () => {
    readStore.mockResolvedValue(null);

    await expect(policyMetadata("terms", makeParams("en"))).resolves.toEqual({
      title: "Terms and conditions",
    });
  });
});
