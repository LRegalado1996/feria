import type { Page } from "@playwright/test";

import {
  type DbFixture,
  expect,
  IGNORE_HTTPS_ERRORS,
  requireBaseURL,
  test,
  uniqueTag,
} from "../../fixtures";
import { expectInPlace } from "../../fixtures/expect-in-place";
import { StorePage } from "../../page-objects/store.page";

// FER-096: a list's page ends with "Seguí recorriendo", the first six other
// lists in the store's order that have something to show. That order is
// every spec's, so this runs alone, in the serial project, and its lists
// take the first place in it (`position: 0`, after the one list a store
// may already hold there): whatever lists a development database holds, the
// six hold this test's. Everything else of the page is `lists.e2e.ts`'s.
test.use({ storageState: { cookies: [], origins: [] } });

const BINGBOT =
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";

/** The seed's photo as a list's cover (`public/seed/`). */
const COVER = { height: 800, url: "/seed/ring-3.jpg", width: 1200 };

/**
 * "Ojo turco", the page visited, and the lists it can suggest: "Verano",
 * with no cover, and "Iniciales", covered and named in English too, both
 * first in the store's order; and a draft and a list with only a draft
 * article in it, first too, which it never suggests. Every name ends in
 * the test's tag.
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
  const draft = await db.seed.createArticle({
    categoryId: jewelry.id,
    title: `Borrador ojo ${tag}`,
  });
  const first = { isPublished: true, position: 0, productIds: [ring.id] };
  const summer = await db.seed.createCollection({
    ...first,
    nameEs: `Verano ${tag}`,
    slug: `verano-${tag}`,
  });
  const initials = await db.seed.createCollection({
    ...first,
    cover: COVER,
    nameEn: `Initials ${tag}`,
    nameEs: `Iniciales ${tag}`,
    slug: `iniciales-${tag}`,
  });
  await db.seed.createCollection({
    ...first,
    isPublished: false,
    nameEs: `Borrador ${tag}`,
    slug: `borrador-${tag}`,
  });
  await db.seed.createCollection({
    ...first,
    nameEs: `Sin nada ${tag}`,
    productIds: [draft.id],
    slug: `sin-nada-${tag}`,
  });
  const evilEye = await db.seed.createCollection({
    isPublished: true,
    nameEs: `Ojo turco ${tag}`,
    productIds: [ring.id],
    slug: `ojo-turco-${tag}`,
  });

  return { lists: { evilEye, initials, summer }, tag };
}

/** The test's own lists among those the page suggests under `heading`. */
function suggested(page: Page, heading: string, tag: string) {
  return page
    .getByRole("region", { exact: true, name: heading })
    .filter({ visible: true })
    .getByRole("link")
    .filter({ hasText: tag });
}

test.describe("Other lists on a list's page", () => {
  test("suggests the other lists in the store's order, each pictured and leading to its page, never a draft or one with nothing to show, in Spanish and in English", async ({
    db,
    page,
  }) => {
    const { lists, tag } = await setup({ db });
    const store = new StorePage(page);

    await page.goto(`/${lists.evilEye.slug}`);

    await expect(suggested(page, "Seguí recorriendo", tag)).toHaveText([
      `Verano ${tag}`,
      `Iniciales ${tag}`,
    ]);
    const cards = page
      .getByRole("region", { exact: true, name: "Seguí recorriendo" })
      .getByRole("article");
    // No cover: its article's photo. Covered: its cover.
    await expect(
      cards.filter({ hasText: `Verano ${tag}` }).locator("img")
    ).toHaveAttribute("src", /ring-1\.jpg/u);
    await expect(
      cards.filter({ hasText: `Iniciales ${tag}` }).locator("img")
    ).toHaveAttribute("src", /ring-3\.jpg/u);

    await page.goto(`/en/${lists.evilEye.slug}`);

    // Each named in its language, or in Spanish when it has none.
    const english = suggested(page, "Keep exploring", tag);
    await expect(english).toHaveText([`Verano ${tag}`, `Initials ${tag}`]);
    await expect(english.first()).toHaveAttribute(
      "href",
      `/en/${lists.summer.slug}`
    );
    await expect(english.first()).toHaveAttribute("lang", "es");

    // A suggestion leads to that list's page, in place, once React owns the
    // page: a link pressed before that loads the whole document instead.
    await store.getLiveCartButton();
    await expectInPlace(page, async () => {
      await english.filter({ hasText: `Initials ${tag}` }).click();
      await expect(page).toHaveURL(`/en/${lists.initials.slug}`);
      await expect(
        page.getByRole("heading", { level: 1 }).filter({ visible: true })
      ).toHaveText(`Initials ${tag}`);
    });
  });

  test("a crawler that runs no script finds the other lists in the HTML", async ({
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
      await page.goto(`/${lists.evilEye.slug}`);

      const links = suggested(page, "Seguí recorriendo", tag);
      await expect(links).toHaveText([`Verano ${tag}`, `Iniciales ${tag}`]);
      await expect(links.last()).toHaveAttribute(
        "href",
        `/${lists.initials.slug}`
      );
    } finally {
      await context.close();
    }
  });
});
