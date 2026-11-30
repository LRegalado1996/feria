import { expect, type Locator } from "@playwright/test";

import { clickUntilVisible } from "../fixtures/click-until-visible";
import {
  completeRpcAction,
  type RpcInput,
} from "../fixtures/complete-rpc-action";
import { AdminPage } from "./admin.page";

// The admin reads in Spanish, the language of an unprefixed URL.

/**
 * The store's promotions (`/admin/promotions`, FER-090) and, in one's
 * editor (`/admin/promotions/<id>`), its form and its articles.
 */
export class AdminPromotionsPage extends AdminPage {
  /** Opens the list and waits until it is drawn. */
  async open(): Promise<void> {
    await this.goto("/admin/promotions");
    await expect(this.heading()).toHaveText("Promociones");
    await expect(this.getByTestId("promotion-add")).toBeEnabled();
  }

  /** A promotion's row in the list, by its name (its edit link's). */
  row(name: string): Locator {
    return this.getByTestId("promotion-row").filter({
      has: this.page.getByRole("link", {
        exact: true,
        name: `Editar: ${name}`,
      }),
    });
  }

  /** The side sheet "Nueva promo" opens. */
  sheet(): Locator {
    return this.getByTestId("promotion-sheet");
  }

  /** Opens "Nueva promo", repeated until React owns the button. */
  async openNewPromotion(): Promise<void> {
    await clickUntilVisible(this.getByTestId("promotion-add"), this.sheet());
  }

  /**
   * Creates the promotion the sheet holds, waiting for `promotion.create`
   * to answer with `input`, then for its editor to open.
   */
  async createPromotion(input: RpcInput = {}): Promise<void> {
    await completeRpcAction(
      this.page,
      "/api/orpc/promotion/create",
      async () => {
        await this.sheet().getByTestId("new-promotion-submit").click();
      },
      { input }
    );
    await expect(this.page).toHaveURL(/\/admin\/promotions\/\d+$/u);
    await expect(this.form()).toBeVisible();
  }

  /** The editor's form. */
  form(): Locator {
    return this.getByTestId("promotion-form");
  }

  /**
   * Where the promotion on screen stands, beside its title: the list left
   * behind stays mounted, hidden, with its own.
   */
  editorState(): Locator {
    return this.getByTestId("promotion-editor").getByTestId("promotion-state");
  }

  /** Saves the editor's form, waiting for `promotion.update` to answer. */
  async save(input: RpcInput = {}): Promise<void> {
    await completeRpcAction(
      this.page,
      "/api/orpc/promotion/update",
      async () => {
        await this.form().getByTestId("promotion-form-submit").click();
      },
      { input }
    );
    await expect(this.page.getByText("Promo guardada.")).toBeVisible();
  }

  /** The editor's card of articles. */
  articles(): Locator {
    return this.getByTestId("promotion-articles");
  }

  /** One of the promotion's articles, by its Spanish title. */
  article(title: string): Locator {
    return this.articles()
      .getByTestId("promotion-article")
      .filter({ hasText: title });
  }

  /** Adds every article of the category `label`, as the select names it. */
  async addCategory(label: string, input: RpcInput = {}): Promise<void> {
    await this.articles()
      .getByRole("combobox", { name: "Sumar todos los de una categoría" })
      .selectOption({ label });
    await completeRpcAction(
      this.page,
      "/api/orpc/promotion/addCategory",
      async () => {
        await this.articles().getByTestId("promotion-add-category").click();
      },
      { input }
    );
  }

  /** Finds the article `title` by its name and adds it. */
  async addArticle(title: string): Promise<void> {
    await this.articles()
      .getByRole("searchbox", { name: "Buscar un artículo para sumar" })
      .fill(title);
    await completeRpcAction(
      this.page,
      "/api/orpc/promotion/addArticles",
      async () => {
        await this.articles()
          .getByRole("button", { name: `Sumar: ${title}` })
          .click();
      }
    );
    await expect(this.page.getByText(`Sumado: ${title}`)).toBeVisible();
  }

  /** Takes the article `title` out of the promotion. */
  async removeArticle(title: string): Promise<void> {
    await completeRpcAction(
      this.page,
      "/api/orpc/promotion/removeArticle",
      async () => {
        await this.articles()
          .getByRole("button", { name: `Sacar de la promo: ${title}` })
          .click();
      }
    );
    await expect(this.page.getByText(`Sacado: ${title}`)).toBeVisible();
  }
}
