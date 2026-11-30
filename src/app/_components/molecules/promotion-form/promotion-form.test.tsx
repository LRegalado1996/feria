import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import {
  PromotionForm,
  type PromotionFormOutcome,
  type PromotionFormPromotion,
} from "./promotion-form";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

// The upload runs for real but for its two edges: the browser's canvas and
// the Blob store are doubles (`use-image-upload.test.tsx` has the rest).
const blob = vi.hoisted(() => ({
  prepareImage: vi.fn(),
  put: vi.fn(),
}));

vi.mock("@vercel/blob/client", () => ({ put: blob.put }));
vi.mock("@/lib/upload/prepare-image", () => ({
  prepareImage: blob.prepareImage,
  UnreadableImageError: class extends Error {},
}));

const UPLOADED =
  "https://store9.public.blob.vercel-storage.com/local/cover/0f8e2b9c-1d2a-4b3c-8d4e-5f6a7b8c9d0e.webp";
const STORED = {
  computer: { height: 800, url: "/seed/ring-2.jpg", width: 1200 },
  phone: { height: 1200, url: "/seed/ring-1.jpg", width: 1200 },
};

function makePromotion(
  overrides: Partial<PromotionFormPromotion> = {}
): PromotionFormPromotion {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    cover: { computer: null, phone: null },
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    endsOn: null,
    id: 4,
    isActive: false,
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    nameEn: null,
    nameEs: "Armá tu combo",
    slug: "combo",
    startsOn: null,
    termsEn: null,
    termsEs: null,
    ...overrides,
  };
}

/** What a save sends for `makePromotion()` left as it is. */
const UNCHANGED = {
  bundlePriceAmount: 60_000,
  bundleQuantity: 3,
  cover: undefined,
  coverAltEn: null,
  coverAltEs: null,
  coverPhone: undefined,
  descriptionEn: null,
  descriptionEs: null,
  endsOn: null,
  id: 4,
  isActive: false,
  markColor: "#c8f31d",
  markTextColor: "#15160f",
  nameEn: null,
  nameEs: "Armá tu combo",
  slug: "combo",
  startsOn: null,
  termsEn: null,
  termsEs: null,
};

function setup({
  holdsUpload = false,
  locale = "en",
  promotion = makePromotion(),
  saves = "saved",
}: {
  /** The store keeps each upload open until `finishUpload()`. */
  holdsUpload?: boolean;
  locale?: Locale;
  promotion?: PromotionFormPromotion;
  saves?: PromotionFormOutcome | "throws";
} = {}) {
  const onSave = vi.fn(async (_values: unknown) => {
    if (saves === "throws") {
      throw new Error("network down");
    }

    return await Promise.resolve(saves);
  });
  server.use(
    createOrpcHandler("upload.createToken", () => ({
      pathname: "local/cover/0f8e2b9c-1d2a-4b3c-8d4e-5f6a7b8c9d0e.webp",
      token: "vercel_blob_client_Store9_signed",
    }))
  );
  blob.prepareImage.mockResolvedValue({
    blob: new Blob(["webp"], { type: "image/webp" }),
    contentType: "image/webp",
    height: 800,
    width: 2400,
  });
  const held: (() => void)[] = [];
  blob.put.mockImplementation(
    async () =>
      await new Promise((resolve) => {
        const finish = () => {
          resolve({ url: UPLOADED });
        };

        if (holdsUpload) {
          held.push(finish);
        } else {
          finish();
        }
      })
  );
  const wrapper = createQueryWrapper();
  const form = (shown: PromotionFormPromotion) => (
    <PromotionForm currency="UYU" onSave={onSave} promotion={shown} />
  );
  const { rerender } = renderWithI18n(form(promotion), { locale, wrapper });
  const user = userEvent.setup();
  const photo = (name: string) => screen.getByRole("group", { name });
  const field = (name: string) => screen.getByRole("textbox", { name });
  const choose = async (name: string) => {
    await user.upload(
      within(photo(name)).getByTestId("image-uploader-input"),
      new File(["photo"], "IMG_0001.jpg", { type: "image/jpeg" })
    );
  };

  return {
    field,
    finishUpload: async () => {
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      act(() => {
        held.shift()?.();
      });
    },
    onSave,
    photo,
    reread: (shown: PromotionFormPromotion) => {
      rerender(form(shown));
    },
    save: async () => {
      await user.click(screen.getByTestId("promotion-form-submit"));
    },
    /** Chooses a file in the photo field `name`, without waiting for it. */
    choose: async (name: string) => {
      await choose(name);
    },
    /** Chooses a file in the photo field `name` and waits for its upload. */
    upload: async (name: string) => {
      await choose(name);
      await waitFor(() => {
        expect(within(photo(name)).getByRole("status")).toHaveTextContent(
          "Photo uploaded."
        );
      });
    },
    user,
  };
}

describe("PromotionForm", () => {
  test("opens on the promotion, the price in whole units, and says the rule as the store will", () => {
    const { field } = setup({
      promotion: makePromotion({ termsEs: "Válido en la feria." }),
    });

    expect(field("Name in Spanish")).toHaveValue("Armá tu combo");
    expect(field("Number of articles")).toHaveValue("3");
    expect(field("Combo price")).toHaveValue("600");
    expect(field("Address")).toHaveValue("combo");
    expect(field("Terms and conditions in Spanish")).toHaveValue(
      "Válido en la feria."
    );
    expect(screen.getByTestId("promotion-form-rule")).toHaveTextContent(
      "3 for UYU 600"
    );
    expect(
      screen.getByText("The promotion's page: /promos/combo")
    ).toBeVisible();
  });

  test("saves what is on screen, blanks as none and an untouched cover left out", async () => {
    const { onSave, save } = setup();

    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith(UNCHANGED);
    });
  });

  test("says no rule and previews no label while the number of articles is past the limit, never the label's color as its words, and both come back once it is a rule", async () => {
    const { field, user } = setup();

    await user.clear(field("Number of articles"));
    await user.type(field("Number of articles"), "11");

    expect(screen.queryByTestId("promotion-form-rule")).not.toBeInTheDocument();
    expect(screen.queryByTestId("promotion-form-mark")).not.toBeInTheDocument();
    expect(screen.queryByText("#c8f31d")).not.toBeInTheDocument();

    await user.clear(field("Number of articles"));
    await user.type(field("Number of articles"), "10");

    expect(screen.getByTestId("promotion-form-rule")).toHaveTextContent(
      "10 for UYU 600"
    );
    expect(screen.getByTestId("promotion-form-mark").textContent).toBe(
      "10 for UYU\u00A0600"
    );
  });

  test("sends the rule in minor units, the days, the switch and the texts as typed", async () => {
    const { field, onSave, save, user } = setup();

    await user.clear(field("Number of articles"));
    await user.type(field("Number of articles"), "2");
    await user.clear(field("Combo price"));
    await user.type(field("Combo price"), "450,50");
    await user.click(screen.getByRole("checkbox", { name: "Active" }));
    await user.type(screen.getByLabelText("From"), "2026-12-05");
    await user.type(screen.getByLabelText("Until"), "2027-01-05");
    await user.type(field("Name in English"), "Combo");
    await user.type(field("Terms and conditions in English"), "At the fair.");
    expect(screen.getByTestId("promotion-form-rule")).toHaveTextContent(
      "2 for UYU 450.50"
    );
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        bundlePriceAmount: 45_050,
        bundleQuantity: 2,
        endsOn: "2027-01-05",
        isActive: true,
        nameEn: "Combo",
        startsOn: "2026-12-05",
        termsEn: "At the fair.",
      });
    });
  });

  test.each([
    ["Name in Spanish", "", "Add a name."],
    ["Combo price", "", "Add what the combo costs."],
    ["Number of articles", "1", "Use a whole number from 2 to 10."],
    [
      "Address",
      "Combo Feria",
      "Use lowercase letters, numbers and hyphens between words, such as fair-combo.",
    ],
  ])(
    "refuses %s %j, under the field, without saving",
    async (name, typed, message) => {
      const { field, onSave, save, user } = setup();

      await user.clear(field(name));

      if (typed !== "") {
        await user.type(field(name), typed);
      }

      await save();

      expect(await screen.findByText(message)).toBeVisible();
      expect(field(name)).toHaveAttribute("aria-invalid", "true");
      expect(onSave).not.toHaveBeenCalled();
    }
  );

  test("refuses a last day before the first, under the last", async () => {
    const { onSave, save, user } = setup();

    await user.type(screen.getByLabelText("From"), "2026-12-05");
    await user.type(screen.getByLabelText("Until"), "2026-12-04");
    await save();

    expect(
      await screen.findByText("The last day can't come before the first.")
    ).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("an English text without the English name asks for the name", async () => {
    const { field, onSave, save, user } = setup();

    await user.type(field("Explanation in English"), "Take three.");
    await save();

    expect(
      await screen.findByText("Add the English name to use the English texts.")
    ).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("an address another promotion holds is said under it", async () => {
    const { field, save } = setup({ saves: "taken" });

    await save();

    expect(
      await screen.findByText("Another promotion uses that address.")
    ).toBeVisible();
    expect(field("Address")).toHaveAttribute("aria-invalid", "true");
  });

  test.each(["failed", "throws"] as const)(
    "a save that %s keeps what was typed and says so",
    async (saves) => {
      const { field, save, user } = setup({ saves });

      await user.clear(field("Name in Spanish"));
      await user.type(field("Name in Spanish"), "Combo nuevo");
      await save();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "We couldn't save the promotion. Try again."
      );
      expect(field("Name in Spanish")).toHaveValue("Combo nuevo");
    }
  );

  test("a save that throws is reported once", async () => {
    const { save } = setup({ saves: "throws" });

    await save();

    await waitFor(() => {
      expect(reportError).toHaveBeenCalledExactlyOnceWith(
        new Error("network down"),
        { action: "Promotions.save_promotion" }
      );
    });
  });

  test("sends a new cover once uploaded, and waits for a photo still on its way", async () => {
    const { choose, finishUpload, onSave, save } = setup({ holdsUpload: true });

    await choose("Cover for computers");
    expect(screen.getByTestId("promotion-form-submit")).toBeDisabled();
    await finishUpload();
    await waitFor(() => {
      expect(screen.getByTestId("promotion-form-submit")).toBeEnabled();
    });
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: { height: 800, url: UPLOADED, width: 2400 },
      });
    });
  });

  test("sends a phone cover uploaded beside the stored computer one", async () => {
    const { onSave, save, upload } = setup({
      promotion: makePromotion({
        cover: { computer: STORED.computer, phone: null },
      }),
    });

    await upload("Cover for phones");
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        coverPhone: { height: 800, url: UPLOADED, width: 2400 },
      });
    });
  });

  test("removing the computer cover removes the phone one with it", async () => {
    const { onSave, photo, save, user } = setup({
      promotion: makePromotion({ cover: STORED }),
    });

    await user.click(
      within(photo("Cover for computers")).getByRole("button", {
        name: "Remove photo: Cover for computers",
      })
    );
    expect(
      within(photo("Cover for phones")).getByText(
        "Upload the cover for computers first."
      )
    ).toBeVisible();
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: null,
        coverPhone: null,
      });
    });
  });

  test("removing the computer cover keeps the phone one removed when a read lands before the save", async () => {
    const { onSave, photo, reread, save, user } = setup({
      promotion: makePromotion({ cover: STORED }),
    });

    await user.click(
      within(photo("Cover for computers")).getByRole("button", {
        name: "Remove photo: Cover for computers",
      })
    );
    // The same promotion read again, as after another tab's save.
    reread(makePromotion({ cover: STORED }));
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: null,
        coverPhone: null,
      });
    });
  });

  test("after a save, removing the photo it saved sends the removal, before the promotion is read again", async () => {
    const { onSave, photo, save, upload, user } = setup();
    const uploaded = { height: 800, url: UPLOADED, width: 2400 };
    let finish: (outcome: PromotionFormOutcome) => void = () => undefined;
    onSave.mockImplementationOnce(
      async () =>
        await new Promise<PromotionFormOutcome>((resolve) => {
          finish = resolve;
        })
    );

    await upload("Cover for computers");
    await save();
    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([[{ ...UNCHANGED, cover: uploaded }]]);
    });
    act(() => {
      finish("saved");
    });
    await waitFor(() => {
      expect(screen.getByTestId("promotion-form-submit")).toBeEnabled();
    });
    await user.click(
      within(photo("Cover for computers")).getByRole("button", {
        name: "Remove photo: Cover for computers",
      })
    );
    await save();

    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([
        [{ ...UNCHANGED, cover: uploaded }],
        [{ ...UNCHANGED, cover: null }],
      ]);
    });
  });

  test("a phone photo that lands after the computer one was removed is dropped", async () => {
    const { choose, finishUpload, onSave, photo, save, user } = setup({
      holdsUpload: true,
      promotion: makePromotion({
        cover: { computer: STORED.computer, phone: null },
      }),
    });

    await choose("Cover for phones");
    await user.click(
      within(photo("Cover for computers")).getByRole("button", {
        name: "Remove photo: Cover for computers",
      })
    );
    await finishUpload();
    await waitFor(() => {
      expect(screen.getByTestId("promotion-form-submit")).toBeEnabled();
    });
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: null,
        coverPhone: undefined,
      });
    });
  });

  test("after a save starts from what was saved, before the promotion is read again, so a second save sends it again", async () => {
    const { field, onSave, save, user } = setup();
    const sent = { ...UNCHANGED, nameEs: "Mío" };
    let finish: (outcome: PromotionFormOutcome) => void = () => undefined;
    onSave.mockImplementationOnce(
      async () =>
        await new Promise<PromotionFormOutcome>((resolve) => {
          finish = resolve;
        })
    );

    await user.clear(field("Name in Spanish"));
    await user.type(field("Name in Spanish"), "Mío");
    await save();
    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([[sent]]);
    });
    act(() => {
      finish("saved");
    });
    await waitFor(() => {
      expect(screen.getByTestId("promotion-form-submit")).toBeEnabled();
    });

    // No read came back: the form stays on what was saved, never on the
    // promotion as it was before the save.
    expect(field("Name in Spanish")).toHaveValue("Mío");

    await save();

    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([[sent], [sent]]);
    });
  });

  test("picks the label's background and its words' color on its preview, sends both, and puts both back to the lime and the ink", async () => {
    const { onSave, save, user } = setup();
    const group = screen.getByRole("group", { name: "Label color" });
    const background = within(group).getByLabelText("Background color");
    const text = within(group).getByLabelText("Text color");
    const back = within(group).getByRole("button", { name: "Back to lime" });
    const mark = within(group).getByTestId("promotion-form-mark");

    expect(background).toHaveValue("#c8f31d");
    expect(text).toHaveValue("#15160f");
    expect(back).toBeDisabled();
    fireEvent.change(background, { target: { value: "#1e3a8a" } });
    // One color off its default is enough to go back.
    expect(back).toBeEnabled();
    fireEvent.change(text, { target: { value: "#ffffff" } });

    // The rule's sign and figure never break apart: a no-break space.
    expect(mark.textContent).toBe("3 for UYU\u00A0600");
    expect(mark.style.getPropertyValue("--store-mark")).toBe("#1e3a8a");
    expect(mark.style.getPropertyValue("--store-mark-ink")).toBe("#ffffff");
    await save();
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        markColor: "#1e3a8a",
        markTextColor: "#ffffff",
      });
    });

    await user.click(back);
    expect(background).toHaveValue("#c8f31d");
    expect(text).toHaveValue("#15160f");
    expect(mark.style.getPropertyValue("--store-mark")).toBe("#c8f31d");
    expect(mark.style.getPropertyValue("--store-mark-ink")).toBe("#15160f");
    expect(back).toBeDisabled();
  });

  test("a read without the label's colors, from a build without them, starts from the lime and the ink, and saves them", async () => {
    const { onSave, save } = setup({
      promotion: makePromotion({
        markColor: undefined,
        markTextColor: undefined,
      }),
    });

    expect(screen.getByLabelText("Background color")).toHaveValue("#c8f31d");
    expect(screen.getByLabelText("Text color")).toHaveValue("#15160f");
    await save();
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith(UNCHANGED);
    });
  });

  test("goes back to the lime and the ink from the words' color alone", async () => {
    const { user } = setup();
    const text = screen.getByLabelText("Text color");
    const back = screen.getByRole("button", { name: "Back to lime" });

    fireEvent.change(text, { target: { value: "#ffffff" } });
    expect(back).toBeEnabled();
    await user.click(back);

    expect(text).toHaveValue("#15160f");
    expect(back).toBeDisabled();
  });

  test("follows a newer read, keeping what this admin is typing", async () => {
    const { field, reread, user } = setup();

    await user.clear(field("Name in Spanish"));
    await user.type(field("Name in Spanish"), "Mío");
    reread(makePromotion({ nameEs: "De otra pestaña", slug: "otra" }));

    await waitFor(() => {
      expect(field("Address")).toHaveValue("otra");
    });
    expect(field("Name in Spanish")).toHaveValue("Mío");
  });

  test("in Spanish, the fields and the rule are the Spanish ones", () => {
    setup({ locale: "es" });

    expect(
      screen.getByRole("textbox", { name: "Nombre en español" })
    ).toHaveValue("Armá tu combo");
    expect(screen.getByTestId("promotion-form-rule")).toHaveTextContent(
      "3 x $ 600"
    );
    expect(screen.getByRole("button", { name: "Guardar" })).toBeVisible();
  });
});
