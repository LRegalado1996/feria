import { describe, expect, test, vi } from "vitest";

import GroupPage, { generateMetadata, instant } from "./page";

const {
  CatalogPageView,
  CollectionPageView,
  catalogMetadata,
  collectionPageMetadata,
  resolveCollectionPage,
  resolveStorePage,
  StorePageView,
  storePageMetadata,
} = vi.hoisted(() => ({
  CatalogPageView: vi.fn(
    async (_props: unknown) => await Promise.resolve("catalog")
  ),
  CollectionPageView: vi.fn(
    async (_list: unknown) => await Promise.resolve("list")
  ),
  StorePageView: vi.fn(
    async (_page: unknown) => await Promise.resolve("store page")
  ),
  catalogMetadata: vi.fn(
    async (_props: unknown) => await Promise.resolve({ title: "Bijouterie" })
  ),
  collectionPageMetadata: vi.fn((_list: unknown) => ({ title: "Ojo turco" })),
  resolveCollectionPage: vi.fn<(props: unknown) => Promise<unknown>>(),
  resolveStorePage: vi.fn<(props: unknown) => Promise<unknown>>(),
  storePageMetadata: vi.fn((_page: unknown) => ({ title: "Regalos" })),
}));

// Every catalog page is one view (`catalog-page.test.tsx`), every page
// built from sections another (`store-page-view.test.tsx`) and every list a
// third (`collection-page-view.test.tsx`); a route only hands them its
// address.
vi.mock("../catalog-page", () => ({ CatalogPageView, catalogMetadata }));

vi.mock("../collection-page-view", () => ({
  CollectionPageView,
  collectionPageMetadata,
  resolveCollectionPage,
}));

vi.mock("../store-page-view", () => ({
  resolveStorePage,
  StorePageView,
  storePageMetadata,
}));

function makeProps(group: string) {
  return {
    params: Promise.resolve({ group, locale: "en" }),
    searchParams: Promise.resolve({}),
  };
}

/** What each kind of page answers at the address, nothing by default. */
function setup({
  list = null,
  page = null,
}: { list?: unknown; page?: unknown } = {}) {
  resolveStorePage.mockResolvedValue(page);
  resolveCollectionPage.mockResolvedValue(list);
}

describe("GroupPage", () => {
  test("opts out of the instant-navigation check: it waits for its articles by design", () => {
    expect(instant).toBe(false);
  });

  test("renders the catalog view and its metadata for a group's address, no page or list being there", async () => {
    setup();
    const props = makeProps("bijouterie");

    await expect(GroupPage(props)).resolves.toBe("catalog");
    await expect(generateMetadata(props)).resolves.toEqual({
      title: "Bijouterie",
    });
    expect(resolveStorePage.mock.calls).toEqual([[props], [props]]);
    expect(resolveCollectionPage.mock.calls).toEqual([[props], [props]]);
    expect(CatalogPageView).toHaveBeenCalledExactlyOnceWith(props);
    expect(catalogMetadata).toHaveBeenCalledExactlyOnceWith(props);
    expect(StorePageView).not.toHaveBeenCalled();
    expect(CollectionPageView).not.toHaveBeenCalled();
  });

  test("renders a page built from sections and its metadata at its address, asking for no list (FER-060)", async () => {
    const page = { draft: false, locale: "en", page: { id: 2 } };
    setup({ list: { list: { id: 8 } }, page });
    const props = makeProps("regalos");

    await expect(GroupPage(props)).resolves.toBe("store page");
    await expect(generateMetadata(props)).resolves.toEqual({
      title: "Regalos",
    });
    expect(StorePageView).toHaveBeenCalledExactlyOnceWith(page);
    expect(storePageMetadata).toHaveBeenCalledExactlyOnceWith(page);
    expect(resolveCollectionPage).not.toHaveBeenCalled();
    expect(CatalogPageView).not.toHaveBeenCalled();
    expect(catalogMetadata).not.toHaveBeenCalled();
  });

  test("renders a published list and its metadata at its address, before any category (FER-096)", async () => {
    const list = { list: { id: 8 }, locale: "en" };
    setup({ list });
    const props = makeProps("ojo-turco");

    await expect(GroupPage(props)).resolves.toBe("list");
    await expect(generateMetadata(props)).resolves.toEqual({
      title: "Ojo turco",
    });
    expect(CollectionPageView).toHaveBeenCalledExactlyOnceWith(list);
    expect(collectionPageMetadata).toHaveBeenCalledExactlyOnceWith(list);
    expect(CatalogPageView).not.toHaveBeenCalled();
    expect(catalogMetadata).not.toHaveBeenCalled();
  });
});
