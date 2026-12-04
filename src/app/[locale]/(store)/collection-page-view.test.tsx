import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import type { CollectionPage } from "@/server/services/collection-page";
import type { PublicStore } from "@/server/services/store";
import { holdRequest, settle } from "@/test/connection";

import {
  CollectionPageView,
  collectionPageMetadata,
  resolveCollectionPage,
} from "./collection-page-view";

const mocks = vi.hoisted(() => ({
  collectionProps: vi.fn<(props: Record<string, unknown>) => void>(),
  connection: vi.fn(async () => undefined),
  frameProps: vi.fn<(props: Record<string, unknown>) => void>(),
  readCollectionPage:
    vi.fn<
      (
        store: unknown,
        slug: string,
        locale: string,
        today: string
      ) => Promise<unknown>
    >(),
  readStore: vi.fn<() => Promise<PublicStore | null>>(),
  shellOf: vi.fn(async (_store: unknown, _locale: string) => ({
    announcement: Promise.resolve(null),
    categories: [],
  })),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/server", () => ({ connection: mocks.connection }));

// The cached reads have their own tests; here they answer what the test says.
vi.mock("@/server/cache/store", () => ({ readStore: mocks.readStore }));

vi.mock("@/server/cache/collection", () => ({
  readCollectionPage: mocks.readCollectionPage,
}));

vi.mock("./store-shell", () => ({ shellOf: mocks.shellOf }));

vi.mock("@/app/_components/organisms/store-frame", () => ({
  StoreFrame: ({
    children,
    ...props
  }: Record<string, unknown> & { children: ReactNode }) => {
    mocks.frameProps(props);
    return <div data-testid="store-frame">{children}</div>;
  },
}));

// The list's look has its own tests (`organisms/store-collection`).
vi.mock("@/app/_components/organisms/store-collection", () => ({
  StoreCollection: (props: Record<string, unknown>) => {
    mocks.collectionProps(props);
    return <h1>list</h1>;
  },
}));

vi.mock("./store-page-footer", () => ({
  StorePageFooter: ({ locale }: { locale: Locale }) => (
    <footer data-testid="footer">{locale}</footer>
  ),
}));

const ORIGIN = "http://localhost:3000";

function makeStore(): PublicStore {
  return {
    currencyCode: "UYU",
    id: 7,
    instagramUrl: "https://instagram.com/lrmarket.uy",
    name: "LR Market",
    tiktokUrl: null,
    translations: [],
    whatsappNumber: null,
  };
}

/** An article card of the list. */
function makeCard(id: number, slug: string, title: string) {
  return {
    categorySlug: null,
    cover: null,
    currencyCode: "UYU" as const,
    id,
    isAvailable: true,
    lang: "es" as const,
    priceAmount: 25_000,
    promotion: null,
    slug,
    title,
  };
}

function makeList(overrides: Partial<CollectionPage> = {}): CollectionPage {
  return {
    articles: [
      makeCard(21, "collar-ojo", "Collar ojo"),
      makeCard(20, "pulsera-ojo", "Pulsera ojo"),
    ],
    cover: {
      alt: "Collares de ojo turco",
      computer: { height: 960, url: "/seed/ring-2.jpg", width: 2400 },
      phone: null,
    },
    description: { lang: "es", text: "Collares y pulseras.\n\nPara regalar." },
    id: 8,
    lang: "es",
    name: "Ojo turco",
    others: [],
    seoDescription: null,
    seoTitle: null,
    slug: "ojo-turco",
    ...overrides,
  };
}

/** A visit to `/<slug>` in `locale`, the store and its list as given. */
function setup({
  found = makeList(),
  locale = "es",
  slug = "ojo-turco",
  store = makeStore(),
}: {
  found?: CollectionPage | null;
  locale?: Locale;
  slug?: string;
  store?: PublicStore | null;
} = {}) {
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  mocks.readStore.mockResolvedValue(store);
  mocks.readCollectionPage.mockResolvedValue(found);

  return {
    resolve: async () =>
      await resolveCollectionPage({
        params: Promise.resolve({ group: slug, locale }),
      }),
  };
}

describe("resolveCollectionPage", () => {
  test("answers the published list at the address, read in the visit's language on the store's day", async () => {
    // 01:00 UTC on Dec 6 is still Dec 5 in Montevideo: the store's day.
    vi.setSystemTime(new Date("2026-12-06T01:00:00.000Z"));
    const { resolve } = setup({ locale: "en" });

    await expect(resolve()).resolves.toEqual({
      list: makeList(),
      locale: "en",
      store: makeStore(),
    });
    // Keyed by what the read needs of the store, never its texts.
    expect(mocks.readCollectionPage).toHaveBeenCalledExactlyOnceWith(
      { currencyCode: "UYU", id: 7 },
      "ojo-turco",
      "en",
      "2026-12-05"
    );
  });

  test("reads only once the request is there: the build has no database", async () => {
    const { resolve } = setup();
    const request = holdRequest(mocks.connection);

    const resolved = resolve();
    await settle();

    expect(mocks.readStore).not.toHaveBeenCalled();
    expect(mocks.readCollectionPage).not.toHaveBeenCalled();

    request.arrive();

    await expect(resolved).resolves.toMatchObject({ list: makeList() });
  });

  test("answers null for an address with no published list, for the catalog's turn", async () => {
    const { resolve } = setup({ found: null, slug: "bijouterie" });

    await expect(resolve()).resolves.toBeNull();
  });

  test("answers null before the store's row exists, reading no list", async () => {
    const { resolve } = setup({ store: null });

    await expect(resolve()).resolves.toBeNull();
    expect(mocks.readCollectionPage).not.toHaveBeenCalled();
  });
});

describe("collectionPageMetadata", () => {
  test("without texts of its own, titles the page with its name and the store's, describes it with the start of its intro, and shares its cover, at its address in both languages", () => {
    vi.stubEnv("BETTER_AUTH_URL", ORIGIN);

    expect(
      collectionPageMetadata({
        list: makeList(),
        locale: "es",
        store: makeStore(),
      })
    ).toEqual({
      alternates: {
        canonical: "/ojo-turco",
        languages: {
          en: "/en/ojo-turco",
          es: "/ojo-turco",
          "x-default": "/ojo-turco",
        },
      },
      // Its paragraphs read as one line.
      description: "Collares y pulseras. Para regalar.",
      openGraph: {
        description: "Collares y pulseras. Para regalar.",
        images: [
          {
            alt: "Collares de ojo turco",
            height: 960,
            url: `${ORIGIN}/seed/ring-2.jpg`,
            width: 2400,
          },
        ],
        siteName: "LR Market",
        title: "Ojo turco",
        type: "website",
      },
      title: { absolute: "Ojo turco · LR Market" },
    });
  });

  test("its own title and description for search engines win", () => {
    const metadata = collectionPageMetadata({
      list: makeList({
        seoDescription: "Dijes y collares contra la envidia.",
        seoTitle: "Ojo turco: dijes y collares",
      }),
      locale: "es",
      store: makeStore(),
    });

    expect(metadata.title).toEqual({ absolute: "Ojo turco: dijes y collares" });
    expect(metadata.description).toBe("Dijes y collares contra la envidia.");
    expect(metadata.openGraph).toMatchObject({
      description: "Dijes y collares contra la envidia.",
      title: "Ojo turco: dijes y collares",
    });
  });

  test("in English, a list with no English name uses none of its Spanish texts for search engines", () => {
    const metadata = collectionPageMetadata({
      list: makeList({
        seoDescription: "Dijes y collares contra la envidia.",
        seoTitle: "Ojo turco: dijes y collares",
      }),
      locale: "en",
      store: makeStore(),
    });

    expect(metadata.title).toEqual({ absolute: "Ojo turco · LR Market" });
    expect(metadata.description).toBe(
      "Ojo turco at LR Market. See the prices and order online."
    );
    expect(metadata.openGraph).toMatchObject({
      description: "Ojo turco at LR Market. See the prices and order online.",
      title: "Ojo turco",
    });
  });

  test("a long intro is cut at a word, within what a search result shows", () => {
    const sentence = "Collares, pulseras y dijes de ojo turco para regalar.";
    const { description } = collectionPageMetadata({
      list: makeList({
        description: {
          lang: "es",
          text: `${sentence} ${sentence}\n\n${sentence} ${sentence}`,
        },
      }),
      locale: "es",
      store: makeStore(),
    });

    expect(description).toBe(
      `${sentence} ${sentence} Collares, pulseras y dijes de ojo turco para…`
    );
    expect(description?.length).toBeLessThanOrEqual(160);
  });

  test.each([
    [
      "an English page whose intro is only in Spanish",
      "en",
      { lang: "es" as const, text: "Collares y pulseras." },
      "Ojo turco at LR Market. See the prices and order online.",
    ],
    [
      "a list with no intro",
      "es",
      null,
      "Ojo turco en LR Market. Mirá los precios y hacé tu pedido online.",
    ],
  ] as const)(
    "%s is described in the page's language from its name and the store's",
    (_case, locale, description, expected) => {
      expect(
        collectionPageMetadata({
          list: makeList({ description }),
          locale,
          store: makeStore(),
        }).description
      ).toBe(expected);
    }
  );

  test("without a cover, the brand's card is its share card", () => {
    vi.stubEnv("BETTER_AUTH_URL", ORIGIN);

    expect(
      collectionPageMetadata({
        list: makeList({ cover: null }),
        locale: "en",
        store: makeStore(),
      }).openGraph?.images
    ).toEqual([
      {
        alt: "LR Market",
        height: 630,
        type: "image/png",
        url: "/en/opengraph-image",
        width: 1200,
      },
    ]);
  });

  test.each([
    [0, { follow: true, index: false }],
    [1, undefined],
  ])("with %i articles to show, its robots rule is %j", (count, robots) => {
    const list = makeList();

    expect(
      collectionPageMetadata({
        list: { ...list, articles: list.articles.slice(0, count) },
        locale: "es",
        store: makeStore(),
      }).robots
    ).toEqual(robots);
  });
});

describe("CollectionPageView", () => {
  test("draws the list in the store's frame with its structured data, then the footer", async () => {
    setup();
    const loaded = {
      list: makeList(),
      locale: "es" as const,
      store: makeStore(),
    };

    render(await CollectionPageView(loaded));

    expect(screen.getByRole("main")).toHaveAttribute(
      "data-slot",
      "store-collection-page"
    );
    expect(screen.getByTestId("footer")).toHaveTextContent("es");
    expect(mocks.frameProps).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ currentPath: "/ojo-turco", locale: "es" })
    );
    expect(mocks.shellOf).toHaveBeenCalledExactlyOnceWith(makeStore(), "es");
    expect(mocks.collectionProps).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ collection: makeList(), locale: "es" })
    );
    const script = document.querySelector('script[type="application/ld+json"]');
    const trail = [
      { "@type": "ListItem", item: `${ORIGIN}/`, name: "Home", position: 1 },
      {
        "@type": "ListItem",
        item: `${ORIGIN}/ojo-turco`,
        name: "Ojo turco",
        position: 2,
      },
    ];
    expect(JSON.parse(script?.textContent ?? "null")).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        breadcrumb: {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: trail,
        },
        description: "Collares y pulseras. Para regalar.",
        // Its cover shows it, on the store's site (FER-099).
        image: [`${ORIGIN}/seed/ring-2.jpg`],
        inLanguage: "es",
        isPartOf: {
          "@type": "WebSite",
          name: "LR Market",
          url: `${ORIGIN}/`,
        },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: [
            {
              "@type": "ListItem",
              name: "Collar ojo",
              position: 1,
              url: `${ORIGIN}/productos/collar-ojo`,
            },
            {
              "@type": "ListItem",
              name: "Pulsera ojo",
              position: 2,
              url: `${ORIGIN}/productos/pulsera-ojo`,
            },
          ],
          numberOfItems: 2,
        },
        name: "Ojo turco",
        url: `${ORIGIN}/ojo-turco`,
      },
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: trail,
      },
      // The store behind it, as a promotion's page names it (FER-099).
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        logo: `${ORIGIN}/brand/lr-market-logo.svg`,
        name: "LR Market",
        sameAs: ["https://instagram.com/lrmarket.uy"],
        url: `${ORIGIN}/`,
      },
    ]);
  });

  test("without a cover, is shown by the photos of its articles on sale", async () => {
    setup();
    const { articles } = makeList();

    render(
      await CollectionPageView({
        list: makeList({
          articles: articles.map((article, index) => ({
            ...article,
            cover: {
              alt: article.title,
              height: 800,
              url: `/seed/ring-${index + 1}.jpg`,
              width: 800,
            },
            // The first is sold out: on the page, never its picture.
            isAvailable: index > 0,
          })),
          cover: null,
        }),
        locale: "es",
        store: makeStore(),
      })
    );

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(script?.textContent ?? "null")).toMatchObject([
      { image: [`${ORIGIN}/seed/ring-2.jpg`] },
      { "@type": "BreadcrumbList" },
      { "@type": "Organization" },
    ]);
  });

  test("in English, its addresses are under /en", async () => {
    setup({ locale: "en" });

    render(
      await CollectionPageView({
        list: makeList(),
        locale: "en",
        store: makeStore(),
      })
    );

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(script?.textContent ?? "null")).toMatchObject([
      {
        isPartOf: { url: `${ORIGIN}/en` },
        mainEntity: {
          itemListElement: [
            { url: `${ORIGIN}/en/productos/collar-ojo` },
            { url: `${ORIGIN}/en/productos/pulsera-ojo` },
          ],
        },
        url: `${ORIGIN}/en/ojo-turco`,
      },
      {
        itemListElement: [
          { item: `${ORIGIN}/en` },
          { item: `${ORIGIN}/en/ojo-turco` },
        ],
      },
      { "@type": "Organization", url: `${ORIGIN}/en` },
    ]);
  });
});
