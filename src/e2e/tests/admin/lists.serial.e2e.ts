import { expect, test, uniqueTag } from "../../fixtures";
import { clickUntilVisible } from "../../fixtures/click-until-visible";
import { completeRpcAction } from "../../fixtures/complete-rpc-action";
import { expectDialogRemoved } from "../../fixtures/expect-dialog-removed";
import { AdminListsPage } from "../../page-objects/admin-lists.page";

// FER-095. A reorder sends every list of the store, and the server refuses
// a partial one: a list another spec added or deleted between the screen's
// read and the move would fail it. So this runs alone, in the serial
// project. Its lists are added after whatever the store holds, so its moves
// stay among its own rows.

test.describe("List order", () => {
  test("moves a list down with its button, keeping focus there, and the order holds after a reload", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const [first, second] = [`Primera ${tag}`, `Segunda ${tag}`];
    await db.seed.createCollection({ nameEs: first, slug: `primera-${tag}` });
    await db.seed.createCollection({ nameEs: second, slug: `segunda-${tag}` });
    const lists = new AdminListsPage(page);
    await lists.open();
    const names = lists.ownNames(tag);
    await expect(names).toHaveText([first, second]);

    // A harmless open first, repeated until React owns the screen: a move
    // pressed before that would be lost, and pressed twice would move twice.
    await clickUntilVisible(page.getByTestId("collection-add"), lists.sheet());
    await page.keyboard.press("Escape");
    await expectDialogRemoved(page, lists.sheet());

    const down = page.getByRole("button", { name: `Bajar: ${first}` });
    await completeRpcAction(page, "/api/orpc/collection/reorder", async () => {
      await down.click();
    });
    await expect(names).toHaveText([second, first]);
    await expect(down).toBeFocused();
    await expect(
      page.getByTestId("collection-manager").getByRole("status")
    ).toContainText(`«${first}» quedó en el lugar`);

    await page.reload();
    await lists.waitForLoad();
    await expect(names).toHaveText([second, first]);
  });
});
