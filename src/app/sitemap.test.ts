import { describe, expect, test, vi } from "vitest";

import { db } from "@/server/db";
import { holdRequest, settle } from "@/test/connection";

import sitemap from "./sitemap";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => {
    await Promise.resolve();
  }),
  findIndexableStore: vi.fn(),
  listIndexableArticles: vi.fn(),
  listIndexableCategories: vi.fn(),
  listIndexableCollections: vi.fn(),
  listIndexablePages: vi.fn(),
  listRunningPromotionPages: vi.fn(),
  readComingSoon: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));

vi.mock("@/server/cache/coming-soon", () => ({
  readComingSoon: mocks.readComingSoon,
}));

vi.mock("@/server/services/collection-page", () => ({
  listIndexableCollections: mocks.listIndexableCollections,
}));

vi.mock("@/server/services/page-settings", () => ({
  listIndexablePages: mocks.listIndexablePages,
}));

vi.mock("@/server/services/promotion-page", () => ({
  listRunningPromotionPages: mocks.listRunningPromotionPages,
}));

vi.mock("@/server/services/seo", () => ({
  findIndexableStore: mocks.findIndexableStore,
  listIndexableArticles: mocks.listIndexableArticles,
  listIndexableCategories: mocks.listIndexableCategories,
}));

const ORIGIN = "https://lrmarket.example";
const STORE_UPDATED = new Date("2026-11-10T10:00:00.000Z");
// The day the terms' words last changed (`TERMS_UPDATED_ON`), at noon UTC.
const TERMS_UPDATED = new Date("2026-12-04T12:00:00.000Z");
const RING_UPDATED = new Date("2026-11-12T10:00:00.000Z");
const CHAIN_UPDATED = new Date("2026-11-11T10:00:00.000Z");
const RINGS_PAGE_UPDATED = new Date("2026-11-13T10:00:00.000Z");
const GIFTS_UPDATED = new Date("2026-11-14T10:00:00.000Z");
const COMBO_UPDATED = new Date("2026-11-15T10:00:00.000Z");
const EVIL_EYE_UPDATED = new Date("2026-11-16T10:00:00.000Z");

/** One page in both languages, as the sitemap lists it. */
function pair(spanish: string, english: string, lastModified: Date) {
  const languages = { en: `${ORIGIN}${english}`, es: `${ORIGIN}${spanish}` };

  return [
    { alternates: { languages }, lastModified, url: languages.es },
    { alternates: { languages }, lastModified, url: languages.en },
  ];
}

function setup({
  articles = [
    { slug: "anillo-sello", updatedAt: RING_UPDATED },
    { slug: "cadena", updatedAt: CHAIN_UPDATED },
  ],
  collections = [
    { name: "Ojo turco", path: "/ojo-turco", updatedAt: EVIL_EYE_UPDATED },
    // Changed before the catalog did: dated by the catalog.
    { name: "Verano", path: "/verano", updatedAt: STORE_UPDATED },
  ],
  categories = [
    {
      name: "Bijouterie",
      path: "/bijouterie",
      slug: "bijouterie",
      updatedAt: STORE_UPDATED,
    },
    {
      name: "Anillos",
      path: "/bijouterie/anillos",
      slug: "anillos",
      updatedAt: RINGS_PAGE_UPDATED,
    },
  ],
  launched = true,
  pages = [
    { name: "Regalos", path: "/regalos", updatedAt: GIFTS_UPDATED },
    // Changed before the catalog did: dated by the catalog.
    { name: "Viejo", path: "/viejo", updatedAt: STORE_UPDATED },
  ],
  promotions = [
    { name: "Armá tu combo", slug: "combo", updatedAt: COMBO_UPDATED },
  ],
  store = { id: 7, updatedAt: STORE_UPDATED },
}: {
  collections?: { name: string; path: string; updatedAt: Date }[];
  pages?: { name: string; path: string; updatedAt: Date }[];
  promotions?: { name: string; slug: string; updatedAt: Date }[];
  articles?: { slug: string; updatedAt: Date }[];
  categories?: {
    name: string;
    path: string;
    slug: string;
    updatedAt: Date;
  }[];
  launched?: boolean;
  store?: { id: number; updatedAt: Date } | null;
} = {}) {
  vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
  mocks.readComingSoon.mockResolvedValue({
    countdownTo: null,
    published: !launched,
    translations: [],
  });
  mocks.findIndexableStore.mockResolvedValue(store);
  mocks.listIndexableArticles.mockResolvedValue(articles);
  mocks.listIndexableCategories.mockResolvedValue(categories);
  mocks.listIndexablePages.mockResolvedValue(pages);
  mocks.listIndexableCollections.mockResolvedValue(collections);
  mocks.listRunningPromotionPages.mockResolvedValue(promotions);
}

describe("sitemap", () => {
  test("lists the store's home, all articles, its group and category pages, its pages, lists and promotions, and its articles in both languages, at request time", async () => {
    vi.setSystemTime(new Date("2026-12-06T01:00:00.000Z"));
    setup();

    await expect(sitemap()).resolves.toEqual([
      ...pair("/", "/en", STORE_UPDATED),
      // The catalog changed when its newest article did.
      ...pair("/productos", "/en/productos", RING_UPDATED),
      // The contact page says the store's details: dated by the store.
      ...pair("/contacto", "/en/contacto", STORE_UPDATED),
      // The shipping, exchanges and terms pages (FER-103), dated the same.
      ...pair("/politicas/envios", "/en/politicas/envios", STORE_UPDATED),
      ...pair("/politicas/cambios", "/en/politicas/cambios", STORE_UPDATED),
      // The terms say when their words last changed, after this store's
      // settings did: dated by that day.
      ...pair("/politicas/terminos", "/en/politicas/terminos", TERMS_UPDATED),
      // A page's address is the same in both languages (FER-043). It
      // changed with the catalog, or later with its own texts.
      ...pair("/bijouterie", "/en/bijouterie", RING_UPDATED),
      ...pair(
        "/bijouterie/anillos",
        "/en/bijouterie/anillos",
        RINGS_PAGE_UPDATED
      ),
      // The published pages built from sections but the home (FER-060).
      ...pair("/regalos", "/en/regalos", GIFTS_UPDATED),
      ...pair("/viejo", "/en/viejo", RING_UPDATED),
      // The published lists holding a published article (FER-096).
      ...pair("/ojo-turco", "/en/ojo-turco", EVIL_EYE_UPDATED),
      ...pair("/verano", "/en/verano", RING_UPDATED),
      // Every running promotion's page (FER-093), on the store's day.
      ...pair("/promos/combo", "/en/promos/combo", COMBO_UPDATED),
      ...pair(
        "/productos/anillo-sello",
        "/en/productos/anillo-sello",
        RING_UPDATED
      ),
      ...pair("/productos/cadena", "/en/productos/cadena", CHAIN_UPDATED),
    ]);
    expect(mocks.connection).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.findIndexableStore).toHaveBeenCalledExactlyOnceWith(db);
    expect(mocks.listIndexableArticles).toHaveBeenCalledExactlyOnceWith(db, {
      storeId: 7,
    });
    expect(mocks.listIndexableCategories).toHaveBeenCalledExactlyOnceWith(db, {
      locale: "es",
      storeId: 7,
    });
    expect(mocks.listIndexablePages).toHaveBeenCalledExactlyOnceWith(db, {
      locale: "es",
      storeId: 7,
    });
    expect(mocks.listIndexableCollections).toHaveBeenCalledExactlyOnceWith(db, {
      locale: "es",
      storeId: 7,
    });
    // 01:00 UTC on Dec 6 is still Dec 5 in Montevideo: the store's day.
    expect(mocks.listRunningPromotionPages).toHaveBeenCalledExactlyOnceWith(
      db,
      { locale: "es", storeId: 7, today: "2026-12-05" }
    );
  });

  test("dates the catalog of a store with no articles by the store itself", async () => {
    setup({
      articles: [],
      categories: [],
      collections: [],
      pages: [],
      promotions: [],
    });

    await expect(sitemap()).resolves.toEqual([
      ...pair("/", "/en", STORE_UPDATED),
      ...pair("/productos", "/en/productos", STORE_UPDATED),
      ...pair("/contacto", "/en/contacto", STORE_UPDATED),
      ...pair("/politicas/envios", "/en/politicas/envios", STORE_UPDATED),
      ...pair("/politicas/cambios", "/en/politicas/cambios", STORE_UPDATED),
      ...pair("/politicas/terminos", "/en/politicas/terminos", TERMS_UPDATED),
    ]);
  });

  test("dates the terms page by the store once its settings changed after the terms' words did", async () => {
    const later = new Date("2026-12-20T09:00:00.000Z");
    setup({
      articles: [],
      categories: [],
      collections: [],
      pages: [],
      promotions: [],
      store: { id: 7, updatedAt: later },
    });

    await expect(sitemap()).resolves.toEqual([
      ...pair("/", "/en", later),
      ...pair("/productos", "/en/productos", later),
      ...pair("/contacto", "/en/contacto", later),
      ...pair("/politicas/envios", "/en/politicas/envios", later),
      ...pair("/politicas/cambios", "/en/politicas/cambios", later),
      ...pair("/politicas/terminos", "/en/politicas/terminos", later),
    ]);
  });

  test("reads only once a request is there, so the build needs no database", async () => {
    setup();
    const request = holdRequest(mocks.connection);

    const entries = sitemap();
    await settle();

    expect(mocks.connection).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.findIndexableStore).not.toHaveBeenCalled();

    request.arrive();
    await entries;

    expect(mocks.findIndexableStore).toHaveBeenCalledExactlyOnceWith(db);
  });

  test("lists nothing while the coming-soon page is published, reading no store", async () => {
    setup({ launched: false });

    await expect(sitemap()).resolves.toEqual([]);
    expect(mocks.readComingSoon).toHaveBeenCalledExactlyOnceWith();
    expect(mocks.findIndexableStore).not.toHaveBeenCalled();
  });

  test("lists nothing when the store's row is missing, reading no article", async () => {
    setup({ store: null });

    await expect(sitemap()).resolves.toEqual([]);
    expect(mocks.listIndexableArticles).not.toHaveBeenCalled();
  });
});
