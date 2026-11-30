import { expect, test, uniqueTag } from "../../fixtures";
import { clickUntilVisible } from "../../fixtures/click-until-visible";
import { completeRpcAction } from "../../fixtures/complete-rpc-action";
import { expectDialogRemoved } from "../../fixtures/expect-dialog-removed";
import { AdminProductWizardPage } from "../../page-objects/admin-product-wizard.page";
import { AdminPromotionsPage } from "../../page-objects/admin-promotions.page";

// FER-090. Each test works on promotions, categories and articles of its
// own, named after its own tag: the store's promotions are every spec's
// (FER-038), so a test reads only its own rows. The default page is signed
// in as the worker's login, an admin.

test.describe("Promotions in the admin", () => {
  test("creates a promotion, fills it from a category and a search, takes one out and saves it active", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const chains = await db.seed.createCategory({
      nameEs: `Cadenas ${tag}`,
      slug: `cadenas-${tag}`,
    });
    await db.seed.createArticle({
      categoryId: rings.id,
      priceAmount: 25_000,
      title: `Anillo sello ${tag}`,
    });
    await db.seed.createArticle({
      categoryId: rings.id,
      priceAmount: 25_000,
      title: `Anillo perla ${tag}`,
    });
    await db.seed.createArticle({
      categoryId: chains.id,
      priceAmount: 25_000,
      title: `Cadena tortuga ${tag}`,
    });
    const promotions = new AdminPromotionsPage(page);
    const name = `Combo ${tag}`;

    await promotions.open();
    await promotions.openNewPromotion();
    const sheet = promotions.sheet();
    await sheet.getByLabel("Nombre en español").fill(name);
    await sheet.getByLabel("Precio del combo").fill("600");
    await expect(sheet.getByTestId("new-promotion-rule")).toHaveText(
      "3 x $ 600"
    );
    await promotions.createPromotion({
      bundlePriceAmount: 60_000,
      bundleQuantity: 3,
      nameEs: name,
    });
    await expect(promotions.heading()).toHaveText(name);
    await expect(promotions.editorState()).toHaveText("Pausada");

    // The shortcut adds what the category holds now.
    await promotions.addCategory(`Anillos ${tag}`, { categoryId: rings.id });
    await expect(page.getByText("Se sumaron 2 artículos.")).toBeVisible();
    await expect(promotions.article(`Anillo sello ${tag}`)).toBeVisible();
    await expect(promotions.article(`Anillo perla ${tag}`)).toBeVisible();

    await promotions.addArticle(`Cadena tortuga ${tag}`);
    await expect(promotions.article(`Cadena tortuga ${tag}`)).toBeVisible();

    await promotions.removeArticle(`Anillo perla ${tag}`);
    await expect(promotions.article(`Anillo perla ${tag}`)).toHaveCount(0);
    await expect(page.getByTestId("promotion-articles-count")).toHaveText("2");

    const form = promotions.form();
    await form.getByRole("checkbox", { name: "Activa" }).check();
    await form
      .getByLabel("Bases y condiciones en español")
      .fill(`Válido en la feria ${tag}.`);
    await promotions.save({
      isActive: true,
      termsEs: `Válido en la feria ${tag}.`,
    });
    await expect(promotions.editorState()).toHaveText("Activa");

    await promotions.open();
    const row = promotions.row(name);
    await expect(row.getByTestId("promotion-rule")).toHaveText("3 x $ 600");
    await expect(row.getByTestId("promotion-state")).toHaveText("Activa");
    await expect(row.getByTestId("promotion-count")).toHaveText("2 artículos");
  });

  test("an article's screen puts it in a promotion and takes it out", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const ring = await db.seed.createArticle({
      categoryId: rings.id,
      priceAmount: 25_000,
      title: `Anillo ${tag}`,
    });
    const combo = await db.seed.createPromotion({
      isActive: true,
      nameEs: `Combo ${tag}`,
      slug: `combo-${tag}`,
    });
    const wizard = new AdminProductWizardPage(page);
    await wizard.gotoArticle(ring.id);
    const card = page.getByTestId("article-promotions");
    const box = card.getByRole("checkbox", {
      name: `Combo ${tag} · 3 x $ 600`,
    });
    await expect(box).not.toBeChecked();

    await completeRpcAction(
      page,
      "/api/orpc/promotion/setForArticle",
      async () => {
        await box.check();
      },
      { input: { productId: ring.id } }
    );
    await expect(
      page.getByText("Promos del artículo guardadas.")
    ).toBeVisible();
    await expect(box).toBeChecked();

    const promotions = new AdminPromotionsPage(page);
    await promotions.goto(`/admin/promotions/${String(combo.id)}`);
    await expect(promotions.article(`Anillo ${tag}`)).toBeVisible();

    await wizard.gotoArticle(ring.id);
    await completeRpcAction(
      page,
      "/api/orpc/promotion/setForArticle",
      async () => {
        await box.uncheck();
      },
      { input: { productId: ring.id } }
    );
    await expect(box).not.toBeChecked();

    // Stored, not only shown: the promotion's editor, read again, holds none.
    await promotions.goto(`/admin/promotions/${String(combo.id)}`);
    await expect(
      promotions.articles().getByTestId("promotion-articles-count")
    ).toHaveText("0");
    await expect(promotions.article(`Anillo ${tag}`)).toHaveCount(0);
  });

  test("deletes a promotion from the list, asking first", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const name = `Combo ${tag}`;
    const combo = await db.seed.createPromotion({
      nameEs: name,
      slug: `combo-${tag}`,
    });
    const promotions = new AdminPromotionsPage(page);
    await promotions.open();
    const dialog = page.getByRole("dialog");

    // The first open after a load: repeated until React owns the button.
    await clickUntilVisible(
      promotions.row(name).getByRole("button", { name: `Borrar: ${name}` }),
      dialog
    );
    await expect(dialog).toContainText(
      `«${name}» deja de aplicarse en el carrito`
    );
    await completeRpcAction(
      page,
      "/api/orpc/promotion/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id: combo.id } }
    );
    await expectDialogRemoved(page, dialog);
    await expect(page.getByText("Promo borrada.")).toBeVisible();
    await expect(promotions.row(name)).toHaveCount(0);
  });
});
