import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";

import { NewCollectionForm } from "./new-collection-form";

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
  renderWithI18n(<NewCollectionForm onCancel={onCancel} onSave={onSave} />, {
    locale,
  });
  const user = userEvent.setup();
  const field = (name: string) => screen.getByRole("textbox", { name });

  return {
    field,
    onCancel,
    onSave,
    submit: async () => {
      await user.click(screen.getByTestId("new-collection-submit"));
    },
    user,
  };
}

describe("NewCollectionForm", () => {
  test("creates it with the names trimmed, each field in its language", async () => {
    const { field, onSave, submit, user } = setup();

    expect(field("Name in Spanish")).toHaveAttribute("lang", "es");
    expect(field("Name in English")).toHaveAttribute("lang", "en");
    await user.type(field("Name in Spanish"), " Ojo turco ");
    await user.type(field("Name in English"), " Evil eye ");
    await submit();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        nameEn: "Evil eye",
        nameEs: "Ojo turco",
      });
    });
  });

  test("an English name left blank is none", async () => {
    const { field, onSave, submit, user } = setup();

    await user.type(field("Name in Spanish"), "Verano");
    await submit();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        nameEn: null,
        nameEs: "Verano",
      });
    });
  });

  test.each([
    ["   ", "Enter a name."],
    ["a".repeat(61), "Use up to 60 characters."],
  ])(
    "refuses the Spanish name %j under the field, without saving",
    async (typed, message) => {
      const { field, onSave, submit, user } = setup();

      await user.type(field("Name in Spanish"), typed);
      await submit();

      expect(await screen.findByText(message)).toBeVisible();
      expect(onSave).not.toHaveBeenCalled();
    }
  );

  test("while it creates, says so and takes no typing", async () => {
    const { field, submit, user } = setup({ saves: "hang" });

    await user.type(field("Name in Spanish"), "Verano");
    await submit();

    expect(
      await screen.findByTestId("new-collection-submit")
    ).toHaveTextContent("Creating…");
    expect(field("Name in Spanish")).toBeDisabled();
  });

  test.each(["failed", "throws"] as const)(
    "a creation that %s keeps what was typed and says so",
    async (saves) => {
      const { field, submit, user } = setup({ saves });

      await user.type(field("Name in Spanish"), "Verano");
      await submit();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "We couldn't create the list. Try again."
      );
      expect(field("Name in Spanish")).toHaveValue("Verano");
      expect(field("Name in Spanish")).toBeEnabled();
    }
  );

  test("a creation that throws is reported once", async () => {
    const { field, submit, user } = setup({ saves: "throws" });

    await user.type(field("Name in Spanish"), "Verano");
    await submit();

    await waitFor(() => {
      expect(reportError).toHaveBeenCalledExactlyOnceWith(
        new Error("network down"),
        { action: "Lists.create_list" }
      );
    });
  });

  test("a creation that saved clears the failure it said before", async () => {
    const { field, onSave, submit, user } = setup({ saves: "failed" });

    await user.type(field("Name in Spanish"), "Verano");
    await submit();
    expect(await screen.findByRole("alert")).toBeVisible();

    onSave.mockResolvedValueOnce("saved");
    await submit();

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    expect(onSave.mock.calls).toEqual([
      [{ nameEn: null, nameEs: "Verano" }],
      [{ nameEn: null, nameEs: "Verano" }],
    ]);
  });

  test("Cancel asks the screen to close it", async () => {
    const { onCancel, onSave, user } = setup();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledExactlyOnceWith();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("in Spanish, the fields and the button are the Spanish ones", () => {
    setup({ locale: "es" });

    expect(
      screen.getByRole("textbox", { name: "Nombre en español" })
    ).toBeRequired();
    expect(
      screen.getByRole("textbox", { name: "Nombre en inglés" })
    ).not.toBeRequired();
    expect(screen.getByRole("button", { name: "Crear lista" })).toBeVisible();
  });
});
