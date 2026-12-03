import type { Browser, Page } from "@playwright/test";

import {
  type DbFixture,
  expect,
  IGNORE_HTTPS_ERRORS,
  requireBaseURL,
  test,
  uniqueTag,
} from "../../fixtures";
import { AdminHomePage } from "../../page-objects/admin-home.page";
import { AdminListsPage } from "../../page-objects/admin-lists.page";
import { AdminPagesPage } from "../../page-objects/admin-pages.page";

// FER-097: a list's row on a page. Serial: each test asks for `homeEdit`,
// whose end puts the home's order back and deletes the page it made, so no
// other spec sees either change.

/**
 * A category with a published, a sold-out and a draft article, and two
 * lists: "Ojo turco", published, in both languages, holding the three in
 * that order; and "Verano", a draft holding the first. Names end in the
 * test's tag.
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
    isPublished: true,
    nameEn: `Evil eye ${tag}`,
    nameEs: `Ojo turco ${tag}`,
    productIds: [chain.id, draft.id, ring.id],
    slug: `ojo-turco-${tag}`,
  });
  await db.seed.createCollection({
    nameEs: `Verano ${tag}`,
    productIds: [ring.id],
    slug: `verano-${tag}`,
  });

  return { evilEye, jewelry, tag };
}

/** A visitor's page, signed out. */
async function visit(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL: requireBaseURL(baseURL),
    ignoreHTTPSErrors: IGNORE_HTTPS_ERRORS,
    storageState: { cookies: [], origins: [] },
  });

  return { context, shopper: await context.newPage() };
}

/** The row of articles named `name`, among a page's blocks. */
function rowNamed(page: Page, name: string) {
  return page.getByTestId("store-page-section").filter({
    has: page.getByRole("heading", { exact: true, level: 2, name }),
  });
}

test.describe("A list's row on a page", () => {
  test("an admin adds a list's row to a page in the place it wants: the store shows it named after the list, with its articles and 'Ver todo', in both languages, until the list is deleted", async ({
    baseURL,
    browser,
    db,
    homeEdit,
    page,
  }) => {
    test.slow();
    const { evilEye, jewelry, tag } = await setup({ db });
    const pages = new AdminPagesPage(page);
    const editor = new AdminHomePage(page);
    const slug = `regalos-${tag}`;
    const pageId = await homeEdit.addPage({
      categoryIds: [jewelry.id],
      nameEs: `Regalos ${tag.slice(0, 8)}`,
      slug,
    });

    await pages.openEditor(pageId);
    // A draft is offered too, marked, and its row shows nothing on the store.
    await pages.addBlock(`Lista (borrador): Verano ${tag}`);
    await pages.addBlock(`Lista: Ojo turco ${tag}`);
    await page
      .getByRole("button", { name: `Subir: Lista: Ojo turco ${tag}` })
      .click();
    await page
      .getByRole("button", { name: `Subir: Lista: Ojo turco ${tag}` })
      .click();
    await editor.saveOrder();

    const { context, shopper } = await visit(browser, baseURL);

    try {
      for (const { name, path, viewAll, page: listPage } of [
        {
          name: `Ojo turco ${tag}`,
          page: `/${evilEye.slug}`,
          path: `/${slug}`,
          viewAll: `Ver todo: Ojo turco ${tag}`,
        },
        {
          name: `Evil eye ${tag}`,
          page: `/en/${evilEye.slug}`,
          path: `/en/${slug}`,
          viewAll: `See all: Evil eye ${tag}`,
        },
      ]) {
        await shopper.goto(path);
        const row = rowNamed(shopper, name);
        // Its articles in its order: the draft out, the sold-out one marked.
        await expect(row.getByRole("article")).toHaveText([
          new RegExp(`^Cadena ojo ${tag}`, "u"),
          new RegExp(`^Anillo ojo ${tag}`, "u"),
        ]);
        await expect(row.getByRole("link", { name: viewAll })).toHaveAttribute(
          "href",
          listPage
        );
        // Placed above the category's row, the draft's row nowhere.
        await expect(shopper.getByTestId("store-page-section")).toHaveCount(2);
        await expect(
          shopper.getByTestId("store-page-section").first()
        ).toHaveAttribute("data-kind", "collection");
        await expect(shopper.getByText(`Verano ${tag}`)).toHaveCount(0);
      }

      // The list deleted from its screen, its row leaves the page.
      const lists = new AdminListsPage(page);
      await lists.open();
      await lists.askToDelete(`Ojo turco ${tag}`);
      await lists.confirmDelete(evilEye.id);
      await shopper.goto(`/${slug}`);
      await expect(shopper.getByTestId("store-page-section")).toHaveCount(1);
      await expect(rowNamed(shopper, `Ojo turco ${tag}`)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("the home takes a list's row too, from its own editor", async ({
    baseURL,
    browser,
    db,
    homeEdit: _putsTheHomeBack,
    page,
  }) => {
    const { evilEye, tag } = await setup({ db });
    const pages = new AdminPagesPage(page);
    const home = new AdminHomePage(page);
    await home.open();
    const name = `Lista: Ojo turco ${tag}`;

    // Offered beside "how to buy", where the home's rows are the store's own.
    await expect(pages.offeredBlocks().filter({ hasText: name })).toHaveCount(
      1
    );
    await pages.addBlock(name);
    await home.saveOrder();

    const { context, shopper } = await visit(browser, baseURL);

    try {
      await shopper.goto("/");
      const row = rowNamed(shopper, `Ojo turco ${tag}`);
      await expect(
        row.getByRole("link", { name: `Ver todo: Ojo turco ${tag}` })
      ).toHaveAttribute("href", `/${evilEye.slug}`);
      await expect(
        row.getByRole("link", { name: new RegExp(`Anillo ojo ${tag}`, "u") })
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
