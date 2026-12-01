import { render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import type { PromotionPage as Promotion } from "@/server/services/promotion-page";
import type { PublicStore } from "@/server/services/store";
import { holdRequest, settle } from "@/test/connection";
import { DICTIONARIES } from "@/test/i18n";

import { StorePageFooter } from "../../store-page-footer";
import PromotionPage, { generateMetadata, instant } from "./page";

const {
  connection,
  frameProps,
  promotionProps,
  readPromotionPage,
  readStore,
  shellOf,
} = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  frameProps: vi.fn<(props: Record<string, unknown>) => void>(),
  promotionProps: vi.fn<(props: Record<string, unknown>) => void>(),
  readPromotionPage:
    vi.fn<
      (
        store: unknown,
        slug: string,
        locale: string,
        today: string
      ) => Promise<unknown>
    >(),
  readStore: vi.fn<() => Promise<PublicStore | null>>(),
  shellOf: vi.fn((store: { name: string }, locale: string) => ({
    shellOf: `${store.name} ${locale}`,
  })),
}));

// The frame's parts have their own tests (`store-shell.test.ts`).
vi.mock("../../store-shell", () => ({ shellOf }));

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

// The cached reads have their own tests; here they answer what the test says.
vi.mock("@/server/cache/store", () => ({ readStore }));
vi.mock("@/server/cache/promotion", () => ({ readPromotionPage }));

// The page's view has its own tests; here it records what it was handed.
vi.mock("@/app/_components/organisms/store-promotion", () => ({
  StorePromotion: (props: Record<string, unknown>) => {
    promotionProps(props);
    return <div data-testid="promotion-view" />;
  },
}));

// As the real one resolves: a site path on the origin, an absolute URL (a
// photo in the Blob store) kept as it is.
vi.mock("@/lib/seo/origin", () => ({
  absoluteUrl: (path: string) => new URL(path, "http://localhost:3000").href,
}));

// The footer has its own tests; here it only shows whose it is.
vi.mock("../../store-page-footer", () => ({
  StorePageFooter: ({
    locale,
    store,
  }: {
    locale: Locale;
    store: PublicStore;
  }) => <footer data-testid="footer">{`${store.name} ${locale}`}</footer>,
}));

function makeStore(): PublicStore {
  return {
    currencyCode: "UYU",
    id: 7,
    instagramUrl: null,
    name: "Sample Store",
    tiktokUrl: null,
    translations: [],
    whatsappNumber: null,
  };
}

type Card = Promotion["articles"][number];

/** An article's card on the page: one with no photo, unless given one. */
function makeArticle(overrides: Partial<Card> = {}): Card {
  return {
    categorySlug: null,
    cover: null,
    currencyCode: "UYU",
    id: 20,
    isAvailable: true,
    lang: "es",
    priceAmount: 25_000,
    promotion: null,
    slug: "anillo-sello",
    title: "Anillo sello",
    ...overrides,
  };
}

/** An article's photo on its card, stored in the Blob store. */
function makeCover(name: string): NonNullable<Card["cover"]> {
  return {
    alt: name,
    height: 800,
    url: `https://store.public.blob.vercel-storage.com/production/product/${name}.webp`,
    width: 800,
  };
}

function makePromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    articles: [makeArticle()],
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    cover: null,
    description: { lang: "es", text: "Llevá tres por menos." },
    lang: "es",
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    name: "Armá tu combo",
    slug: "combo",
    terms: null,
    ...overrides,
  };
}

async function makeParams(locale: string, slug = "combo") {
  return await Promise.resolve({ locale, slug });
}

async function setup({
  locale = "es",
  promotion = makePromotion(),
}: { locale?: Locale; promotion?: Promotion | null } = {}) {
  // 23:30 on December 5 in Montevideo: the store's day is still the 5th.
  vi.setSystemTime(new Date("2026-12-06T02:30:00.000Z"));
  readStore.mockResolvedValue(makeStore());
  readPromotionPage.mockResolvedValue(promotion);
  const page = await PromotionPage({ params: makeParams(locale) });
  render(page);

  return { main: screen.getByTestId("store-promotion-page"), page };
}

/** The page's JSON-LD, as a search engine reads it. */
function structuredData(): unknown {
  const script = document.querySelector('script[type="application/ld+json"]');

  return JSON.parse(script?.textContent ?? "null");
}

/** The images the page's `CollectionPage`, its first block, names, if any. */
function pageImages(): unknown {
  const data = structuredData();
  const [page]: unknown[] = Array.isArray(data) ? data : [];

  return typeof page === "object" && page !== null && "image" in page
    ? page.image
    : undefined;
}

describe("PromotionPage", () => {
  test.each(["es", "en"] as const)(
    "in %s, reads the promotion at the address for the store, and hands the view it with the store's currency",
    async (locale) => {
      const { main } = await setup({ locale });

      // On the store's day, read with the request: the cache's key.
      expect(readPromotionPage).toHaveBeenCalledExactlyOnceWith(
        makeStore(),
        "combo",
        locale,
        "2026-12-05"
      );
      expect(main.tagName).toBe("MAIN");
      expect(promotionProps).toHaveBeenCalledExactlyOnceWith({
        copy: DICTIONARIES[locale].storefront,
        locale,
        promotion: { ...makePromotion(), currencyCode: "UYU" },
      });
      expect(frameProps).toHaveBeenCalledExactlyOnceWith({
        copy: DICTIONARIES[locale].storefront.shell,
        currentPath: "/promos/combo",
        locale,
        shellOf: `Sample Store ${locale}`,
      });
    }
  );

  test("puts the page and its footer behind no boundary, so a crawler that runs no script reads them in the HTML", async () => {
    const { page } = await setup();
    const { children } = (page as ReactElement<{ children: ReactElement[] }>)
      .props;

    expect(children.map((part) => part.type)).toEqual([
      "main",
      StorePageFooter,
    ]);
    expect(instant).toBe(false);
  });

  test("tells search engines it is a collection of articles on the store's site, under its home, and which store is behind it (FER-099)", async () => {
    await setup();

    expect(structuredData()).toEqual([
      expect.objectContaining({
        "@type": "CollectionPage",
        description: "Llevá tres por menos.",
        isPartOf: {
          "@type": "WebSite",
          name: "Sample Store",
          url: "http://localhost:3000/",
        },
        name: "Armá tu combo",
        url: "http://localhost:3000/promos/combo",
      }),
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            item: "http://localhost:3000/",
            name: "Home",
            position: 1,
          },
          {
            "@type": "ListItem",
            item: "http://localhost:3000/promos/combo",
            name: "Armá tu combo",
            position: 2,
          },
        ],
      },
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        logo: "http://localhost:3000/brand/lr-market-logo.svg",
        name: "Sample Store",
        url: "http://localhost:3000/",
      },
    ]);
  });

  test("in English, the store's site is its English home", async () => {
    await setup({ locale: "en" });

    expect(structuredData()).toEqual([
      expect.objectContaining({
        inLanguage: "en",
        isPartOf: {
          "@type": "WebSite",
          name: "Sample Store",
          url: "http://localhost:3000/en",
        },
        url: "http://localhost:3000/en/promos/combo",
      }),
      expect.anything(),
      expect.objectContaining({
        "@type": "Organization",
        url: "http://localhost:3000/en",
      }),
    ]);
  });

  test("without a cover, is shown by the photos of its first four articles on sale, as its share card draws them, never a price of its own", async () => {
    await setup({
      promotion: makePromotion({
        articles: [
          makeArticle({ cover: makeCover("a"), id: 1, slug: "a" }),
          makeArticle({
            cover: makeCover("agotado"),
            id: 2,
            isAvailable: false,
            slug: "agotado",
          }),
          makeArticle({ id: 3, slug: "sin-foto" }),
          ...["b", "c", "d", "e"].map((name, index) =>
            makeArticle({ cover: makeCover(name), id: 4 + index, slug: name })
          ),
        ],
      }),
    });

    expect(pageImages()).toEqual(
      ["a", "b", "c", "d"].map(
        (name) =>
          `https://store.public.blob.vercel-storage.com/production/product/${name}.webp`
      )
    );
    // Its rule prices no article: there is no offer to tell.
    expect(JSON.stringify(structuredData())).not.toMatch(/"offers?"|"price"/u);
  });

  test("with a cover, is shown by its cover alone", async () => {
    await setup({
      promotion: makePromotion({
        articles: [makeArticle({ cover: makeCover("a") })],
        cover: {
          alt: "Tres anillos",
          computer: { height: 900, url: "/seed/ring-1.jpg", width: 1600 },
          phone: null,
        },
      }),
    });

    expect(pageImages()).toEqual(["http://localhost:3000/seed/ring-1.jpg"]);
  });

  test("with no photo at all, names no image", async () => {
    await setup();

    expect(pageImages()).toBeUndefined();
  });

  test("reads only once a request is there: the build has no database", async () => {
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(makePromotion());
    const request = holdRequest(connection);

    const pending = PromotionPage({ params: makeParams("es") });
    await settle();

    expect(readStore).not.toHaveBeenCalled();

    request.arrive();
    await pending;

    expect(readStore).toHaveBeenCalledExactlyOnceWith();
  });

  test("a promotion that does not run, or none at the address, is the not-found page", async () => {
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(null);

    await expect(
      PromotionPage({ params: makeParams("es", "nada") })
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  test("answers the not-found page before the store's row exists, asking for no promotion", async () => {
    readStore.mockResolvedValue(null);

    await expect(
      PromotionPage({ params: makeParams("es") })
    ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(readPromotionPage).not.toHaveBeenCalled();
  });
});

describe("the promotion page's metadata", () => {
  test("is titled with its name and the store's, described by its lead, with its address in both languages", async () => {
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(makePromotion());

    await expect(
      generateMetadata({ params: makeParams("es") })
    ).resolves.toEqual({
      alternates: {
        canonical: "/promos/combo",
        languages: {
          en: "/en/promos/combo",
          es: "/promos/combo",
          "x-default": "/promos/combo",
        },
      },
      description: "Llevá tres por menos.",
      // No image of its own: Next names the card beside the page
      // (`opengraph-image.tsx`, its rule, name and photos) for the open
      // graph and, with no `twitter` here, for Twitter's tags too, alt text
      // included. The brand's card would be the store's, not the promotion.
      openGraph: {
        description: "Llevá tres por menos.",
        siteName: "Sample Store",
        title: "Armá tu combo",
        type: "website",
      },
      title: { absolute: "Armá tu combo · Sample Store" },
    });
  });

  test("a long lead is told to search engines on one line, cut at a word to a result's length", async () => {
    const sentence = "Combiná aros, collares y pulseras de la feria.";
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(
      makePromotion({
        description: {
          lang: "es",
          text: `${sentence}\n\n${sentence.repeat(5)}`,
        },
      })
    );

    const metadata = await generateMetadata({ params: makeParams("es") });

    expect(metadata.description?.length).toBeLessThanOrEqual(160);
    expect(metadata.description?.startsWith(`${sentence} Combiná`)).toBe(true);
    expect(metadata.description?.endsWith("…")).toBe(true);
    expect(metadata.openGraph?.description).toBe(metadata.description);
  });

  test.each([
    [
      "es",
      "3 x $ 600 en Sample Store: llevá 3 artículos de la promo por $ 600.",
    ],
    [
      "en",
      "3 for UYU 600 at Sample Store: take 3 articles of the promotion for UYU 600.",
    ],
  ] as const)(
    "in %s, without a lead of its own, is described by its rule",
    async (locale, description) => {
      readStore.mockResolvedValue(makeStore());
      readPromotionPage.mockResolvedValue(makePromotion({ description: null }));

      await expect(
        generateMetadata({ params: makeParams(locale) })
      ).resolves.toMatchObject({ description });
    }
  );

  test("in English, a lead only in Spanish shows on the page, but search engines are told the rule in English", async () => {
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(makePromotion());

    await expect(
      generateMetadata({ params: makeParams("en") })
    ).resolves.toMatchObject({
      // Prices keep their no-break space.
      description:
        "3 for UYU\u00A0600 at Sample Store: take 3 articles of the promotion for UYU\u00A0600.",
    });
  });

  test("its cover is its share card", async () => {
    readStore.mockResolvedValue(makeStore());
    readPromotionPage.mockResolvedValue(
      makePromotion({
        cover: {
          alt: "Tres anillos",
          computer: { height: 900, url: "/seed/ring-1.jpg", width: 1600 },
          phone: null,
        },
      })
    );

    await expect(
      generateMetadata({ params: makeParams("en") })
    ).resolves.toMatchObject({
      openGraph: {
        images: [
          {
            alt: "Tres anillos",
            height: 900,
            url: "http://localhost:3000/seed/ring-1.jpg",
            width: 1600,
          },
        ],
      },
    });
  });
});
