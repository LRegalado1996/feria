import type { Page } from "@playwright/test";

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

// FER-096: a published list's page at its own address. Each test seeds a
// category, articles and lists of its own in the one store every spec
// shares (FER-038) and reads only them. What the page suggests at its end,
// "Seguí recorriendo", is the first six other lists in the store's order,
// which every spec's lists share: `lists.serial.e2e.ts` covers it, alone.
test.use({ storageState: { cookies: [], origins: [] } });

const BINGBOT =
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";

/** The seed's photos as a list's covers (`public/seed/`). */
const COVER = { height: 800, url: "/seed/ring-2.jpg", width: 1200 };
const COVER_PHONE = { height: 800, url: "/seed/ring-2-phone.jpg", width: 800 };

/**
 * Articles of the test's own (a ring, a sold-out chain and a draft) and its
 * lists: "Ojo turco", published, with a cover and both languages, holding
 * the chain, the draft and the ring in that order; a draft list; and a
 * published one with only the draft in it, which has nothing to show. Every
 * name ends in the test's tag.
 */
async function setup({ db }: { db: DbFixture["db"] }) {
  const tag = uniqueTag();
  const jewelry = await db.seed.createCategory({
    nameEs: `Joyas ${tag}`,
    slug: `joyas-${tag}`,
  });
  const ring = await db.seed.createArticle({
    categoryId: jewelry.id,
    priceAmount: 79_000,
    title: `Anillo ojo ${tag}`,
  });
  const chain = await db.seed.createArticle({
    categoryId: jewelry.id,
    isAvailable: false,
    priceAmount: 99_000,
    title: `Cadena ojo ${tag}`,
  });
  const draft = await db.seed.createArticle({
    categoryId: jewelry.id,
    title: `Borrador ojo ${tag}`,
  });
  const evilEye = await db.seed.createCollection({
    cover: COVER,
    coverPhone: COVER_PHONE,
    descriptionEn: `Necklaces and rings against envy.\n\nTo give away ${tag}.`,
    descriptionEs: `Collares y anillos contra la envidia.\n\nPara regalar ${tag}.`,
    isPublished: true,
    nameEn: `Evil eye ${tag}`,
    nameEs: `Ojo turco ${tag}`,
    productIds: [chain.id, draft.id, ring.id],
    slug: `ojo-turco-${tag}`,
  });
  const draftList = await db.seed.createCollection({
    nameEs: `Borrador ${tag}`,
    productIds: [ring.id],
    slug: `borrador-${tag}`,
  });
  const nothingToShow = await db.seed.createCollection({
    descriptionEs: "Todavía la estamos armando.",
    isPublished: true,
    nameEs: `Sin nada ${tag}`,
    productIds: [draft.id],
    slug: `sin-nada-${tag}`,
  });

  return {
    articles: { chain, draft, ring },
    lists: { draftList, evilEye, nothingToShow },
    tag,
  };
}

/** The titles the list's grid shows, in order. */
function titles(page: Page) {
  return page
    .getByTestId("store-collection-grid")
    .filter({ visible: true })
    .getByRole("heading", { level: 2 });
}

/** The page's structured data, by type. */
async function structuredData(page: Page) {
  return JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()) ?? "null"
  ) as { "@type": string; mainEntity?: { itemListElement: unknown[] } }[];
}

test.describe("A list's page", () => {
  test("shows a published list's cover, intro and articles in its order, with its own title, description, addresses and structured data, in Spanish and in English", async ({
    db,
    page,
  }) => {
    const { articles, lists, tag } = await setup({ db });
    const store = new StorePage(page);

    const response = await page.goto(`/${lists.evilEye.slug}`);

    expect(response?.status()).toBe(200);
    const shown = page
      .getByTestId("store-collection")
      .filter({ visible: true });
    // The name over the cover, the page's one h1.
    await expect(
      shown
        .getByTestId("store-catalog-cover")
        .getByRole("heading", { level: 1 })
    ).toHaveText(`Ojo turco ${tag}`);
    await expect(
      page.getByRole("navigation", { name: "Ruta" }).getByRole("listitem")
    ).toHaveText(["Home", `Ojo turco ${tag}`]);
    await expect(
      shown.getByTestId("store-collection-intro").locator("p")
    ).toHaveText([
      "Collares y anillos contra la envidia.",
      `Para regalar ${tag}.`,
    ]);
    // In the list's order, the draft left out, the sold-out chain marked.
    await expect(titles(page)).toHaveText([
      `Cadena ojo ${tag}`,
      `Anillo ojo ${tag}`,
    ]);
    await expect(
      shown.getByRole("article").filter({ hasText: `Cadena ojo ${tag}` })
    ).toContainText("Agotado");
    await expect(page).toHaveTitle(`Ojo turco ${tag} · ${STORE_SETTINGS.name}`);
    // Without texts of its own, the start of its intro.
    expect(await store.readMeta("description")).toBe(
      `Collares y anillos contra la envidia. Para regalar ${tag}.`
    );
    expect(await store.readMeta("og:image")).toMatch(/\/seed\/ring-2\.jpg$/u);
    expect(
      new URL(
        (await page.locator('link[rel="canonical"]').getAttribute("href")) ?? ""
      ).pathname
    ).toBe(`/${lists.evilEye.slug}`);
    const data = await structuredData(page);
    // Its articles, the trail, and the store behind them (FER-099).
    expect(data.map((entry) => entry["@type"])).toEqual([
      "CollectionPage",
      "BreadcrumbList",
      "Organization",
    ]);
    expect(data[0]).toMatchObject({
      image: [expect.stringMatching(/^https?:\/\/[^/]+\/seed\/ring-2\.jpg$/u)],
      isPartOf: { "@type": "WebSite", name: STORE_SETTINGS.name },
    });
    expect(data[0]?.mainEntity?.itemListElement).toEqual([
      expect.objectContaining({
        name: `Cadena ojo ${tag}`,
        url: expect.stringMatching(
          new RegExp(`/productos/${articles.chain.slug}$`, "u")
        ),
      }),
      expect.objectContaining({ name: `Anillo ojo ${tag}` }),
    ]);

    await page.goto(`/en/${lists.evilEye.slug}`);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      `Evil eye ${tag}`
    );
    await expect(
      page
        .getByTestId("store-collection-intro")
        .filter({ visible: true })
        .locator("p")
    ).toHaveText(["Necklaces and rings against envy.", `To give away ${tag}.`]);
    await expect(titles(page)).toHaveText([
      `Cadena ojo ${tag}`,
      `Anillo ojo ${tag}`,
    ]);
    await expect(
      page
        .getByRole("article")
        .filter({ hasText: `Cadena ojo ${tag}` })
        .filter({ visible: true })
    ).toContainText("Sold out");
    expect(
      new URL(
        (await page
          .locator('link[rel="alternate"][hreflang="es"]')
          .getAttribute("href")) ?? ""
      ).pathname
    ).toBe(`/${lists.evilEye.slug}`);
  });

  test("a crawler that runs no script finds the list's name, intro, articles and metadata in the HTML", async ({
    baseURL,
    browser,
    db,
  }) => {
    const { lists, tag } = await setup({ db });
    const context = await browser.newContext({
      baseURL: requireBaseURL(baseURL),
      ignoreHTTPSErrors: IGNORE_HTTPS_ERRORS,
      javaScriptEnabled: false,
      userAgent: BINGBOT,
    });

    try {
      const page = await context.newPage();
      const response = await page.goto(`/${lists.evilEye.slug}`);

      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        `Ojo turco ${tag}`
      );
      await expect(
        page.getByTestId("store-collection-intro").locator("p")
      ).toHaveText([
        "Collares y anillos contra la envidia.",
        `Para regalar ${tag}.`,
      ]);
      await expect(titles(page)).toHaveText([
        `Cadena ojo ${tag}`,
        `Anillo ojo ${tag}`,
      ]);
      // Its metadata is in the head the crawler reads.
      await expect(
        page.locator('head meta[name="description"]')
      ).toHaveAttribute(
        "content",
        `Collares y anillos contra la envidia. Para regalar ${tag}.`
      );
    } finally {
      await context.close();
    }
  });

  test("a list with nothing to show says so, leads to the catalog and is kept from search engines", async ({
    db,
    page,
  }) => {
    const { lists, tag } = await setup({ db });
    const store = new StorePage(page);

    const response = await page.goto(`/${lists.nothingToShow.slug}`);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      `Sin nada ${tag}`
    );
    const empty = page.getByTestId("store-collection-empty");
    await expect(empty).toContainText(
      "Esta lista todavía no tiene artículos a la venta."
    );
    await expect(
      empty.getByRole("link", { name: "Ver el catálogo" })
    ).toHaveAttribute("href", "/productos");
    expect(await store.readMeta("robots")).toBe("noindex, follow");
  });

  test("a draft list's address is the store's not-found page with a real 404, for the public and for a signed-in admin", async ({
    authenticatedPage,
    db,
    page,
  }) => {
    const { lists } = await setup({ db });

    for (const [visitor, path, heading] of [
      [page, `/${lists.draftList.slug}`, "Esta página no existe"],
      [page, `/en/${lists.draftList.slug}`, "This page doesn't exist"],
      // An admin previews no draft list: it has no page for anyone.
      [authenticatedPage, `/${lists.draftList.slug}`, "Esta página no existe"],
    ] as const) {
      const response = await visitor.goto(path);

      expect(response?.status()).toBe(404);
      await expect(
        visitor.getByRole("heading", { level: 1, name: heading })
      ).toBeVisible();
    }
  });

  test("an address no list, page or category has is the store's not-found page with a real 404", async ({
    page,
  }) => {
    const response = await page.goto(`/ninguna-lista-${uniqueTag()}`);

    expect(response?.status()).toBe(404);
    await expect(new StorePage(page).getNotFoundHeading()).toBeVisible();
  });

  test("the sitemap and llms.txt list a published list with something to show, llms.txt saying what it is, never a draft or an empty one", async ({
    db,
    request,
  }) => {
    const { lists, tag } = await setup({ db });
    const listed = (paths: string[]) =>
      paths.filter((path) =>
        [lists.evilEye, lists.draftList, lists.nothingToShow].some((list) =>
          path.endsWith(`/${list.slug}`)
        )
      );

    const sitemap = await (await request.get("/sitemap.xml")).text();
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
      (match) => new URL(match[1] ?? "").pathname
    );

    expect(listed(locs)).toEqual([
      `/${lists.evilEye.slug}`,
      `/en/${lists.evilEye.slug}`,
    ]);

    const llms = await (await request.get("/en/llms.txt")).text();

    // Its link, then what it is: the start of its intro, on one line.
    expect(llms).toMatch(
      new RegExp(
        String.raw`^- \[Evil eye ${tag}\]\(https?://[^/)]+/en/${lists.evilEye.slug}\): Necklaces and rings against envy\. To give away ${tag}\.$`,
        "mu"
      )
    );
    expect(llms).not.toContain(lists.draftList.slug);
    expect(llms).not.toContain(lists.nothingToShow.slug);
  });
});
