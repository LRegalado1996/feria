import { expect, type Locator } from "@playwright/test";

import { clickUntilVisible } from "../fixtures/click-until-visible";
import {
  completeRpcAction,
  type RpcInput,
} from "../fixtures/complete-rpc-action";
import { expectDialogRemoved } from "../fixtures/expect-dialog-removed";
import { AdminPage } from "./admin.page";

// The admin reads in Spanish, the language of an unprefixed URL.

/**
 * The store's lists of articles (`/admin/lists`, FER-095) and, in one's
 * screen (`/admin/lists/<id>`), its form and its articles.
 */
export class AdminListsPage extends AdminPage {
  /** Opens the lists and waits until they are drawn. */
  async open(): Promise<void> {
    await this.goto("/admin/lists");
    await expect(this.heading()).toHaveText("Listas");
    await expect(this.getByTestId("collection-add")).toBeVisible();
  }

  /** A list's row, by its name (its edit link's). */
  row(name: string): Locator {
    return this.getByTestId("collection-row").filter({
      has: this.page.getByRole("link", {
        exact: true,
        name: `Editar: ${name}`,
      }),
    });
  }

  /** The names of the lists whose name holds `tag`, in the order shown. */
  ownNames(tag: string): Locator {
    return this.getByTestId("collection-name").filter({ hasText: tag });
  }

  /**
   * Asks to delete the list `name` from its row; answers the question.
   * Repeated until React owns the button.
   */
  async askToDelete(name: string): Promise<Locator> {
    const dialog = this.page.getByRole("dialog");
    await clickUntilVisible(
      this.row(name).getByRole("button", { name: `Borrar: ${name}` }),
      dialog
    );

    return dialog;
  }

  /**
   * Answers yes to it, waiting for `collection.delete` to answer for `id`:
   * a 404 when another tab deleted it first, which the screen says the same.
   */
  async confirmDelete(id: number, status = 200): Promise<void> {
    const dialog = this.page.getByRole("dialog");
    await completeRpcAction(
      this.page,
      "/api/orpc/collection/delete",
      async () => {
        await dialog.getByRole("button", { name: "Borrar" }).click();
      },
      { input: { id }, status }
    );
    await expectDialogRemoved(this.page, dialog);
    await expect(this.page.getByText("Lista borrada.")).toBeVisible();
  }

  /** The side sheet "Nueva lista" opens. */
  sheet(): Locator {
    return this.getByTestId("collection-sheet");
  }

  /** Opens "Nueva lista", repeated until React owns the button. */
  async openNewList(): Promise<void> {
    await clickUntilVisible(this.getByTestId("collection-add"), this.sheet());
  }

  /**
   * Creates the list the sheet holds, waiting for `collection.create` to
   * answer with `input`, then for its screen to open; answers its id.
   */
  async createList(input: RpcInput = {}): Promise<number> {
    await completeRpcAction(
      this.page,
      "/api/orpc/collection/create",
      async () => {
        await this.sheet().getByTestId("new-collection-submit").click();
      },
      { input }
    );
    await expect(this.page).toHaveURL(/\/admin\/lists\/\d+$/u);
    await this.waitForForm();

    return Number(/\/admin\/lists\/(\d+)$/u.exec(this.page.url())?.[1]);
  }

  /** Opens the list `id`'s screen and waits until React owns its form. */
  async openList(id: number, prefix = ""): Promise<void> {
    await this.goto(`${prefix}/admin/lists/${String(id)}`);
    await this.waitForForm();
  }

  /** Its "Guardar" is shut until React owns the form: then it is ready. */
  async waitForForm(): Promise<void> {
    await expect(this.form()).toBeVisible();
    await expect(this.saveButton()).toBeEnabled();
  }

  /** The list's form. */
  form(): Locator {
    return this.getByTestId("collection-form");
  }

  /** The screen's "Guardar", in the top bar. */
  saveButton(): Locator {
    return this.getByTestId("collection-save");
  }

  /** Opens a list's screen from its row, by its edit link. */
  async openFromRow(name: string): Promise<void> {
    await this.row(name)
      .getByRole("link", { exact: true, name: `Editar: ${name}` })
      .click();
    await this.waitForForm();
  }

  /** The list's screen on show: one left behind stays mounted, hidden. */
  editor(): Locator {
    return this.getByTestId("collection-editor").filter({ visible: true });
  }

  /** The list's screen's way back to the lists. */
  backLink(): Locator {
    return this.editor().getByRole("link", { exact: true, name: "Listas" });
  }

  /** The screen's "Borrar la lista", under the form. */
  deleteButton(): Locator {
    return this.getByTestId("collection-delete");
  }

  /** Whether the list on screen is published, beside its title. */
  editorStatus(): Locator {
    return this.getByTestId("collection-editor").getByTestId(
      "collection-status"
    );
  }

  /** The titles of the list's articles, in its order. */
  articleTitles(): Locator {
    return this.form().getByTestId("collection-article-title");
  }

  /** Finds the article `title` by its name and adds it to the list. */
  async addArticle(title: string): Promise<void> {
    await this.form()
      .getByRole("searchbox", { name: "Buscar un artículo para sumar" })
      .fill(title);
    await this.form()
      .getByRole("button", { name: `Sumar: ${title}` })
      .click();
    await expect(this.articleTitles().filter({ hasText: title })).toHaveCount(
      1
    );
  }

  /** Saves the form, waiting for `collection.update` to answer. */
  async save(input: RpcInput = {}): Promise<void> {
    await completeRpcAction(
      this.page,
      "/api/orpc/collection/update",
      async () => {
        await this.saveButton().click();
      },
      { input }
    );
    await expect(this.page.getByText("Lista guardada.")).toBeVisible();
  }
}
