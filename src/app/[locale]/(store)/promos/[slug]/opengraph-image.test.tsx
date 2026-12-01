import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, test, vi } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import type * as PromotionCache from "@/server/cache/promotion";
import type { PublicStore } from "@/server/services/store";

import PromotionOpenGraphImage, {
  generateImageMetadata,
} from "./opengraph-image";

type PromotionCard = NonNullable<
  Awaited<ReturnType<typeof PromotionCache.readPromotionCard>>
>;

const {
  cacheLife,
  cardJpeg,
  ImageResponse,
  readCardPhoto,
  readPromotionCard,
  readStore,
} = vi.hoisted(() => ({
  // How long the drawing keeps: an hour whole, a minute short of a photo.
  cacheLife: vi.fn<(profile: string) => void>(),
  // The encoder has its own tests: here it answers bytes of its own.
  cardJpeg: vi.fn(
    async (_png: ArrayBuffer, _background: string): Promise<Buffer> =>
      await Promise.resolve(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7]))
  ),
  // Records what it was asked to draw; the drawing itself is next/og's.
  // Its PNG is four bytes, and it caches as the real one says it does.
  ImageResponse: vi.fn(
    class FakeImageResponse {
      element: ReactElement;
      headers = new Headers({
        "cache-control": "public, immutable, no-transform, max-age=31536000",
      });
      options: unknown;

      constructor(element: ReactElement, options: unknown) {
        this.element = element;
        this.options = options;
      }

      async arrayBuffer(): Promise<ArrayBuffer> {
        return await Promise.resolve(
          new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer
        );
      }
    }
  ),
  // Fetching and shrinking a photo have their own tests
  // (`server/cache/share-photo.test.ts`): here a photo comes back as a
  // data address named after it, and `/sin-foto.jpg` cannot be had.
  readCardPhoto: vi.fn(
    async (url: string, _origin: string, _background: string) =>
      await Promise.resolve(
        url === "/sin-foto.jpg" ? null : `data:image/jpeg;base64,${url}`
      )
  ),
  readPromotionCard:
    vi.fn<
      (
        store: PublicStore,
        slug: string,
        locale: Locale
      ) => Promise<PromotionCard | null>
    >(),
  readStore: vi.fn<() => Promise<PublicStore | null>>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/cache/store", () => ({ readStore }));
// The address check stays the real one: it decides what is read at all.
vi.mock("@/server/cache/promotion", async (importOriginal) => ({
  ...(await importOriginal<typeof PromotionCache>()),
  readPromotionCard,
}));
vi.mock("@/server/cache/share-photo", () => ({ readCardPhoto }));
vi.mock("next/og", () => ({ ImageResponse }));
// The drawing's cache runs as a plain function outside a Next render.
vi.mock("next/cache", () => ({ cacheLife }));
vi.mock("@/lib/seo/card-jpeg", () => ({ cardJpeg }));

// Distinct colors, so each part of the card shows which one it took.
vi.mock("@/styles/theme", () => ({
  STORE_THEME: {
    accent: "#aa0001",
    background: "#bb0002",
    contrast: "#cc0003",
    foreground: "#dd0004",
    surface: "#ee0005",
  },
}));

/** The space a formatted price keeps between the currency and the amount. */
const NBSP = " ";
const NOT_FOUND = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

function makeStore(): PublicStore {
  return {
    currencyCode: "UYU",
    id: 7,
    instagramUrl: null,
    name: "LR Market",
    tiktokUrl: null,
    translations: [],
    whatsappNumber: null,
  };
}

function makeCard(overrides: Partial<PromotionCard> = {}): PromotionCard {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    description: { lang: "es", text: "Llevá tres por $ 600." },
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    name: "Promo feria ñandú",
    photos: ["/uploads/a.jpg", "/uploads/b.jpg"],
    ...overrides,
  };
}

/**
 * The store's reads answer `store` (`null`: its row is missing) and its
 * running promotion `card` at `combo` only (`null`: none runs).
 */
function setup({
  card = makeCard(),
  locale = "es",
  slug = "combo",
  store = makeStore(),
}: {
  card?: PromotionCard | null;
  locale?: string;
  slug?: string;
  store?: PublicStore | null;
} = {}) {
  readStore.mockResolvedValue(store);
  readPromotionCard.mockImplementation(
    async (asked, askedSlug) =>
      await Promise.resolve(
        asked === store && askedSlug === "combo" ? card : null
      )
  );
  const params = { locale, slug };

  return {
    draw: async () => {
      await PromotionOpenGraphImage({ params: Promise.resolve(params) });
      const [element, options] = ImageResponse.mock.calls[0] ?? [];

      if (!element) {
        throw new Error("No image was drawn");
      }

      render(element);

      return {
        name: screen.getByTestId("promotion-card-name"),
        options,
        photos: screen
          .queryAllByTestId("promotion-card-photo")
          .map((photo) => photo.getAttribute("src")),
        rule: screen.getByTestId("promotion-card-rule"),
      };
    },
    metadata: async () => await generateImageMetadata({ params }),
    request: async () =>
      await PromotionOpenGraphImage({ params: Promise.resolve(params) }),
    store,
  };
}

describe("PromotionOpenGraphImage", () => {
  test.each([
    ["es", `3 x $${NBSP}600`, "PROMO FERIA ÑANDÚ"],
    ["en", `3 for UYU${NBSP}600`, "PROMO FERIA ÑANDÚ"],
  ] as const)(
    "in %s, draws the promotion's rule as that language says it and its name in capitals, at the card's size",
    async (locale, rule, name) => {
      const { draw, store } = setup({ locale });

      const card = await draw();

      expect(card.rule.textContent).toBe(rule);
      expect(card.name.textContent).toBe(name);
      expect(card.options).toEqual({ height: 630, width: 1200 });
      expect(readPromotionCard).toHaveBeenCalledExactlyOnceWith(
        store,
        "combo",
        locale
      );
    }
  );

  test("draws the colors the promotion's editor picked", async () => {
    const { draw } = setup({
      card: makeCard({ markColor: "#1e3a8a", markTextColor: "#ffffff" }),
    });

    const { rule } = await draw();

    expect(rule.style.background).toBe("#1e3a8a");
    expect(rule.style.color).toBe("#ffffff");
  });

  test("draws its articles' photos as their cached small reads hand them over, fetched on this site's origin onto the store's tile color", async () => {
    const { draw } = setup();

    const { photos } = await draw();

    expect(photos).toEqual([
      "data:image/jpeg;base64,/uploads/a.jpg",
      "data:image/jpeg;base64,/uploads/b.jpg",
    ]);
    expect(readCardPhoto.mock.calls).toEqual([
      ["/uploads/a.jpg", "http://localhost:3000", "#ee0005"],
      ["/uploads/b.jpg", "http://localhost:3000", "#ee0005"],
    ]);
    // Whole, the card is kept an hour.
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith("hours");
  });

  test("leaves out a photo that cannot be had, drawing the rest, and draws the card again in a minute rather than an hour", async () => {
    const { draw } = setup({
      card: makeCard({ photos: ["/sin-foto.jpg", "/uploads/b.jpg"] }),
    });

    const { photos } = await draw();

    expect(photos).toEqual(["data:image/jpeg;base64,/uploads/b.jpg"]);
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith("minutes");
  });

  test("with no photo to draw, draws the words alone", async () => {
    const { draw } = setup({ card: makeCard({ photos: [] }) });

    const { photos, rule } = await draw();

    expect(photos).toEqual([]);
    expect(rule.style.fontSize).toBe("132px");
    expect(readCardPhoto).not.toHaveBeenCalled();
    // Nothing was missed: kept the hour.
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith("hours");
  });

  test("answers the card as a JPEG light enough for WhatsApp, flattened on the card's moss, cached as the renderer says", async () => {
    const { request } = setup();

    const response = await request();

    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe(
      "public, immutable, no-transform, max-age=31536000"
    );
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([
      0xff, 0xd8, 0xff, 0xe0, 7,
    ]);
    const [png, background] = cardJpeg.mock.calls[0] ?? [];
    expect(background).toBe("#cc0003");
    expect([...new Uint8Array(png ?? new ArrayBuffer(0))]).toEqual([
      0x89, 0x50, 0x4e, 0x47,
    ]);
  });

  test.each([
    ["the build's sample", "__sample__"],
    ["an address with spaces", " combo "],
  ])(
    "answers 404 for %s before the store is read, drawing nothing",
    async (_case, slug) => {
      const { request } = setup({ slug });

      await expect(request()).rejects.toMatchObject(NOT_FOUND);
      expect(readStore).not.toHaveBeenCalled();
      expect(readPromotionCard).not.toHaveBeenCalled();
      expect(ImageResponse).not.toHaveBeenCalled();
    }
  );

  test("answers 404 when the store's row is missing, asking for no promotion", async () => {
    const { request } = setup({ store: null });

    await expect(request()).rejects.toMatchObject(NOT_FOUND);
    expect(readPromotionCard).not.toHaveBeenCalled();
    expect(ImageResponse).not.toHaveBeenCalled();
  });

  test("answers 404 for a promotion that does not run, drawing nothing", async () => {
    const { request } = setup({ card: null });

    await expect(request()).rejects.toMatchObject(NOT_FOUND);
    expect(ImageResponse).not.toHaveBeenCalled();
  });
});

describe("generateImageMetadata", () => {
  test.each([
    [
      "es",
      "the promotion, in Spanish",
      {},
      `Promo feria ñandú: 3 x $${NBSP}600 en LR Market`,
    ],
    [
      "en",
      "the promotion, in English",
      { locale: "en" },
      `Promo feria ñandú: 3 for UYU${NBSP}600 at LR Market`,
    ],
    ["es", "a missing store row", { store: null }, ""],
    ["es", "a promotion that does not run", { card: null }, ""],
    ["es", "the build's sample", { slug: "__sample__" }, ""],
    ["fr", "a language the product does not speak", { locale: "fr" }, ""],
  ] as const)(
    "(%s) for %s, describes one 1200×630 JPEG card whose alt text is %j",
    async (_locale, _case, options, alt) => {
      const { metadata } = setup(options);

      await expect(metadata()).resolves.toEqual([
        {
          alt,
          contentType: "image/jpeg",
          id: "card",
          size: { height: 630, width: 1200 },
        },
      ]);
    }
  );

  test.each([
    ["a language the product does not speak", { locale: "fr" }],
    ["the build's sample", { slug: "__sample__" }],
  ] as const)("reads nothing for %s", async (_case, options) => {
    const { metadata } = setup(options);

    await metadata();

    expect(readStore).not.toHaveBeenCalled();
    expect(readPromotionCard).not.toHaveBeenCalled();
  });
});
