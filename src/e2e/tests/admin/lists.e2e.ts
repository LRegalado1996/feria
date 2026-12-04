import type { Page } from "@playwright/test";
import { eq } from "drizzle-orm";

import { collection } from "../../../server/db/schema";
import { type DbFixture, expect, test, uniqueTag } from "../../fixtures";
import { interceptBlobStore, seedPhoto } from "../../fixtures/blob-store";
import { clickUntilVisible } from "../../fixtures/click-until-visible";
import { completeRpcAction } from "../../fixtures/complete-rpc-action";
import { expectDialogRemoved } from "../../fixtures/expect-dialog-removed";
import { AdminListsPage } from "../../page-objects/admin-lists.page";

// FER-095. Each test works on lists, categories and articles of its own,
// named after its own tag: the store's lists are every spec's (FER-038), so a
// test reads only its own rows. The default page is signed in as the
// worker's login, an admin. Reordering the lists themselves names every list
// of the store, so it is `lists.serial.e2e.ts`'s.

const PHOTO = seedPhoto("ring-2.jpg");

/**
 * Deletes the list `id` behind the page's back, as another tab does, and
 * answers every read of one list the page sends from then on.
 */
async function deleteElsewhere(
  page: Page,
  db: DbFixture["db"],
  id: number
): Promise<string[]> {
  await db.drizzle.delete(collection).where(eq(collection.id, id));
  const reads: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/orpc/collection/get") {
      reads.push(request.postData() ?? "");
    }
  });

  return reads;
}

test.describe("Lists in the admin", () => {
  test("creates a list, fills it with two articles in its order, publishes it and keeps it all after a reload, in both languages", async ({
    db,
    page,
  }) => {
    test.slow();
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    for (const title of [`Anillo sello ${tag}`, `Anillo perla ${tag}`]) {
      await db.seed.createArticle({
        categoryId: rings.id,
        priceAmount: 25_000,
        title,
      });
    }
    await interceptBlobStore(page);
    const lists = new AdminListsPage(page);
    const name = `Ojo turco ${tag}`;
    const [seal, pearl] = [`Anillo sello ${tag}`, `Anillo perla ${tag}`];

    await lists.open();
    await lists.openNewList();
    await lists.sheet().getByLabel("Nombre en español").fill(name);
    const id = await lists.createList({ nameEs: name });
    await expect(lists.heading()).toHaveText(name);
    await expect(lists.editorStatus()).toHaveText("Borrador");

    const form = lists.form();
    await lists.addArticle(seal);
    await lists.addArticle(pearl);
    await expect(lists.articleTitles()).toHaveText([seal, pearl]);

    // A move down re-inserts the row in the page: focus comes back to the
    // pressed button all the same.
    const sealDown = form.getByRole("button", { name: `Bajar: ${seal}` });
    await sealDown.click();
    await expect(lists.articleTitles()).toHaveText([pearl, seal]);
    await expect(sealDown).toBeFocused();

    await form.getByLabel("Nombre en inglés").fill(`Evil eye ${tag}`);
    await form
      .getByLabel("Texto de presentación en español")
      .fill(`Para regalar ${tag}.`);
    await form
      .getByLabel("Texto de presentación en inglés")
      .fill(`To give ${tag}.`);
    await form.getByRole("checkbox", { name: "Publicada" }).check();
    const computer = form.getByRole("group", {
      name: "Portada para computadora",
    });
    await computer.getByTestId("image-uploader-input").setInputFiles(PHOTO);
    await expect(computer.getByRole("status")).toHaveText("Foto subida.");
    await lists.save({ id, isPublished: true, nameEs: name });
    await expect(lists.editorStatus()).toHaveText("Publicada");

    // Stored, not only shown: read again from the server.
    await page.reload();
    await lists.waitForForm();
    await expect(lists.articleTitles()).toHaveText([pearl, seal]);
    await expect(form.getByLabel("Nombre en inglés")).toHaveValue(
      `Evil eye ${tag}`
    );
    await expect(
      form.getByLabel("Texto de presentación en español")
    ).toHaveValue(`Para regalar ${tag}.`);
    await expect(
      form.getByRole("checkbox", { name: "Publicada" })
    ).toBeChecked();
    await expect(
      computer.getByRole("img", {
        name: "Vista previa: Portada para computadora",
      })
    ).toBeVisible();

    // In English, the same list speaks English.
    await lists.openList(id, "/en");
    await expect(lists.heading()).toHaveText(`Evil eye ${tag}`);
    await expect(form.getByLabel("Intro text in English")).toHaveValue(
      `To give ${tag}.`
    );
    await expect(lists.articleTitles()).toHaveText([pearl, seal]);

    await lists.open();
    const row = lists.row(name);
    await expect(row.getByTestId("collection-address")).toHaveText(
      `/ojo-turco-${tag}`
    );
    await expect(row.getByTestId("collection-count")).toHaveText("2 artículos");
    await expect(row.getByTestId("collection-status")).toHaveText("Publicada");
  });

  test("a list cannot take a category's address", async ({ db, page }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const list = await db.seed.createCollection({
      nameEs: `Verano ${tag}`,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.openList(list.id);
    // By its accessible name: the label's text also holds the required mark.
    const address = lists
      .form()
      .getByRole("textbox", { exact: true, name: "Dirección" });

    await address.fill(rings.slug);
    await completeRpcAction(
      page,
      "/api/orpc/collection/update",
      async () => {
        await lists.saveButton().click();
      },
      { input: { id: list.id, slug: rings.slug }, status: 409 }
    );

    await expect(
      lists
        .form()
        .getByText(
          "Ya hay una página, una lista o una categoría en esa dirección."
        )
    ).toBeVisible();
    await expect(address).toBeFocused();
    await page.reload();
    await lists.waitForForm();
    await expect(address).toHaveValue(`verano-${tag}`);
  });

  test("deletes a list from the lists, asking first", async ({ db, page }) => {
    const tag = uniqueTag();
    const name = `Verano ${tag}`;
    const list = await db.seed.createCollection({
      nameEs: name,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.open();
    const dialog = page.getByRole("dialog");

    // The first open after a load: repeated until React owns the button.
    await clickUntilVisible(
      lists.row(name).getByRole("button", { name: `Borrar: ${name}` }),
      dialog
    );
    await expect(dialog).toContainText(
      `Se borra «${name}». Sus artículos siguen en la tienda`
    );
    await completeRpcAction(
      page,
      "/api/orpc/collection/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id: list.id } }
    );
    await expectDialogRemoved(page, dialog);
    await expect(page.getByText("Lista borrada.")).toBeVisible();
    await expect(lists.row(name)).toHaveCount(0);
  });

  test("saving a list another tab deleted says it no longer exists and leads back to the lists, reading it no more", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const name = `Verano ${tag}`;
    const list = await db.seed.createCollection({
      nameEs: name,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.openList(list.id);
    const reads = await deleteElsewhere(page, db, list.id);

    await completeRpcAction(
      page,
      "/api/orpc/collection/update",
      async () => {
        await lists.saveButton().click();
      },
      { input: { id: list.id }, status: 404 }
    );

    // The toast: the list's screen, left behind, says the same.
    await expect(
      page.getByRole("listitem").filter({ hasText: "Esta lista ya no existe." })
    ).toBeVisible();
    await expect(page).toHaveURL("/admin/lists");
    await expect(lists.heading()).toHaveText("Listas");
    await expect(lists.row(name)).toHaveCount(0);
    expect(reads).toEqual([]);
  });

  test("deleting a list another tab deleted first, from its own screen, says it is deleted and leads back, reading it no more", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const name = `Verano ${tag}`;
    const list = await db.seed.createCollection({
      nameEs: name,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.openList(list.id);
    const dialog = page.getByRole("dialog");
    await lists.deleteButton().click();
    await expect(dialog).toBeVisible();
    const reads = await deleteElsewhere(page, db, list.id);

    await completeRpcAction(
      page,
      "/api/orpc/collection/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id: list.id }, status: 404 }
    );

    await expect(page.getByText("Lista borrada.")).toBeVisible();
    await expect(page).toHaveURL("/admin/lists");
    await expect(lists.heading()).toHaveText("Listas");
    await expect(lists.row(name)).toHaveCount(0);
    expect(reads).toEqual([]);
  });

  test("deleting a list another tab deleted first, from the lists, takes its row off and fails nothing", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const name = `Verano ${tag}`;
    const list = await db.seed.createCollection({
      nameEs: name,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.open();
    const dialog = page.getByRole("dialog");
    await clickUntilVisible(
      lists.row(name).getByRole("button", { name: `Borrar: ${name}` }),
      dialog
    );
    await deleteElsewhere(page, db, list.id);

    await completeRpcAction(
      page,
      "/api/orpc/collection/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id: list.id }, status: 404 }
    );

    await expectDialogRemoved(page, dialog);
    await expect(page.getByText("Lista borrada.")).toBeVisible();
    await expect(lists.row(name)).toHaveCount(0);
    await expect(
      page.getByText("No pudimos borrar la lista. Probá de nuevo.")
    ).toHaveCount(0);
  });

  test("the browser's Back after deleting a list skips its screen, and an earlier visit to it says the list no longer exists", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const name = `Verano ${tag}`;
    const list = await db.seed.createCollection({
      nameEs: name,
      slug: `verano-${tag}`,
    });
    const lists = new AdminListsPage(page);
    await lists.open();
    // Twice, so the history still holds one visit after the delete.
    await lists.openFromRow(name);
    await lists.backLink().click();
    await expect(lists.row(name)).toBeVisible();
    await lists.openFromRow(name);

    const dialog = page.getByRole("dialog");
    await lists.deleteButton().click();
    await completeRpcAction(
      page,
      "/api/orpc/collection/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id: list.id } }
    );
    await expect(page.getByText("Lista borrada.")).toBeVisible();
    await expect(page).toHaveURL("/admin/lists");

    await page.goBack();
    await expect(page).toHaveURL("/admin/lists");
    await expect(lists.heading()).toHaveText("Listas");
    await expect(lists.row(name)).toHaveCount(0);

    await page.goBack();
    await expect(page).toHaveURL(`/admin/lists/${String(list.id)}`);
    await expect(lists.editor().getByRole("alert")).toHaveText(
      "Esta lista ya no existe."
    );
    await expect(
      lists.editor().getByTestId("collection-editor-skeleton")
    ).toHaveCount(0);
    await expect(lists.saveButton()).toBeDisabled();

    await lists.backLink().click();
    await expect(page).toHaveURL("/admin/lists");
  });
});
