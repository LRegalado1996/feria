import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";

import { NewPromotionForm } from "./new-promotion-form";

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

function setup({
  locale = "en",
  saves = "saved",
}: {
  locale?: Locale;
  saves?: "failed" | "hang" | "saved" | "throws";
} = {}) {
  const onSave = vi.fn(async (_values: unknown) => {
    if (saves === "throws") {
      throw new Error("network down");
    }

    if (saves === "hang") {
      return await new Promise<never>(() => {});
    }

    return await Promise.resolve(saves);
  });
  const onCancel = vi.fn<() => void>();
  renderWithI18n(
    <NewPromotionForm currency="UYU" onCancel={onCancel} onSave={onSave} />,
    { locale }
  );
  const user = userEvent.setup();
  const field = (name: string) => screen.getByRole("textbox", { name });

  return {
    field,
    onCancel,
    onSave,
    submit: async () => {
      await user.click(screen.getByTestId("new-promotion-submit"));
    },
    user,
  };
}

describe("NewPromotionForm", () => {
  test("opens on three articles and no price, saying no rule yet", () => {
    const { field } = setup();

    expect(field("Number of articles")).toHaveValue("3");
    expect(field("Combo price")).toHaveValue("");
    expect(screen.queryByTestId("new-promotion-rule")).not.toBeInTheDocument();
  });

  test("says no rule while the number of articles is not one it takes", async () => {
    const { field, user } = setup();

    await user.type(field("Combo price"), "600");
    await user.clear(field("Number of articles"));
    await user.type(field("Number of articles"), "1");

    expect(screen.queryByTestId("new-promotion-rule")).not.toBeInTheDocument();

    await user.clear(field("Number of articles"));
    await user.type(field("Number of articles"), "2");

    expect(screen.getByTestId("new-promotion-rule")).toHaveTextContent(
      "2 for UYU 600"
    );
  });

  test("creates it with the names trimmed and the price in minor units, saying the rule first", async () => {
    const { field, onSave, submit, user } = setup();

    await user.type(field("Name in Spanish"), " Armá tu combo ");
    await user.type(field("Name in English"), "Build your combo");
    await user.type(field("Combo price"), "600");
    expect(screen.getByTestId("new-promotion-rule")).toHaveTextContent(
      "3 for UYU 600"
    );
    await submit();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        bundlePriceAmount: 60_000,
        bundleQuantity: 3,
        nameEn: "Build your combo",
        nameEs: "Armá tu combo",
      });
    });
  });

  test.each([
    ["Name in Spanish", "", "Add a name."],
    ["Combo price", "", "Add what the combo costs."],
    ["Number of articles", "11", "Use a whole number from 2 to 10."],
  ])(
    "refuses %s %j under the field, without saving",
    async (name, typed, message) => {
      const { field, onSave, submit, user } = setup();

      await user.type(field("Name in Spanish"), "Combo");
      await user.type(field("Combo price"), "600");
      await user.clear(field(name));

      if (typed !== "") {
        await user.type(field(name), typed);
      }

      await submit();

      expect(await screen.findByText(message)).toBeVisible();
      expect(onSave).not.toHaveBeenCalled();
    }
  );

  test("while it creates, says so and takes no typing", async () => {
    const { field, submit, user } = setup({ saves: "hang" });

    await user.type(field("Name in Spanish"), "Combo");
    await user.type(field("Combo price"), "600");
    await submit();

    expect(await screen.findByTestId("new-promotion-submit")).toHaveTextContent(
      "Creating…"
    );
    expect(field("Name in Spanish")).toBeDisabled();
  });

  test.each(["failed", "throws"] as const)(
    "a creation that %s keeps what was typed and says so",
    async (saves) => {
      const { field, submit, user } = setup({ saves });

      await user.type(field("Name in Spanish"), "Combo");
      await user.type(field("Combo price"), "600");
      await submit();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "We couldn't create the promotion. Try again."
      );
      expect(field("Name in Spanish")).toHaveValue("Combo");
    }
  );

  test("a creation that throws is reported once", async () => {
    const { field, submit, user } = setup({ saves: "throws" });

    await user.type(field("Name in Spanish"), "Combo");
    await user.type(field("Combo price"), "600");
    await submit();

    await waitFor(() => {
      expect(reportError).toHaveBeenCalledExactlyOnceWith(
        new Error("network down"),
        { action: "Promotions.create_promotion" }
      );
    });
  });

  test("Cancel asks the screen to close it", async () => {
    const { onCancel, onSave, user } = setup();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledExactlyOnceWith();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("in Spanish, the fields and the rule are the Spanish ones", async () => {
    const { user } = setup({ locale: "es" });

    await user.type(
      screen.getByRole("textbox", { name: "Precio del combo" }),
      "600"
    );

    expect(screen.getByTestId("new-promotion-rule")).toHaveTextContent(
      "3 x $ 600"
    );
    expect(screen.getByRole("button", { name: "Crear promo" })).toBeVisible();
  });
});
