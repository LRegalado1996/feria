import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import {
  type CollectionFormCollection,
  CollectionForm,
  type CollectionFormOutcome,
} from "./collection-form";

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

function makeCollection(
  overrides: Partial<CollectionFormCollection> = {}
): CollectionFormCollection {
  return {
    catalog: [
      {
        image: null,
        isAvailable: true,
        productId: 1,
        status: "published",
        titleEn: null,
        titleEs: "Anillo",
      },
      {
        image: null,
        isAvailable: true,
        productId: 2,
        status: "published",
        titleEn: null,
        titleEs: "Cadena",
      },
    ],
    cover: { computer: null, phone: null },
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    id: 4,
    isPublished: false,
    nameEn: null,
    nameEs: "Ojo turco",
    productIds: [2, 1],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: null,
    slug: "ojo-turco",
    ...overrides,
  };
}

/** What a save sends for `makeCollection()` left as it is. */
const UNCHANGED = {
  cover: undefined,
  coverAltEn: null,
  coverAltEs: null,
  coverPhone: undefined,
  descriptionEn: null,
  descriptionEs: null,
  id: 4,
  isPublished: false,
  nameEn: null,
  nameEs: "Ojo turco",
  productIds: [2, 1],
  seoDescriptionEn: null,
  seoDescriptionEs: null,
  seoTitleEn: null,
  seoTitleEs: null,
  slug: "ojo-turco",
};

function setup({
  collection = makeCollection(),
  holdsUpload = false,
  locale = "en",
  saves = "saved",
}: {
  collection?: CollectionFormCollection;
  /** The store keeps each upload open until `finishUpload()`. */
  holdsUpload?: boolean;
  locale?: Locale;
  saves?: CollectionFormOutcome | "hang" | "throws";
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
  const onBusyChange = vi.fn<(busy: boolean) => void>();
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
  // The screen's save button lives in its top bar, outside the form.
  const form = (shown: CollectionFormCollection) => (
    <>
      <CollectionForm
        collection={shown}
        id="list"
        onBusyChange={onBusyChange}
        onSave={onSave}
      />
      <button form="list" type="submit">
        Save
      </button>
    </>
  );
  const { rerender } = renderWithI18n(form(collection), { locale, wrapper });
  const user = userEvent.setup();
  const photo = (name: string) => screen.getByRole("group", { name });
  const field = (name: string) => screen.getByRole("textbox", { name });
  const choose = async (name: string) => {
    await user.upload(
      within(photo(name)).getByTestId("image-uploader-input"),
      new File(["photo"], "IMG_0001.jpg", { type: "image/jpeg" })
    );
  };
  const removePhoto = async (name: string) => {
    await user.click(
      within(photo(name)).getByRole("button", { name: `Remove photo: ${name}` })
    );
  };

  return {
    choose,
    field,
    finishUpload: async () => {
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      act(() => {
        held.shift()?.();
      });
    },
    onBusyChange,
    onSave,
    photo,
    removePhoto,
    reread: (shown: CollectionFormCollection) => {
      rerender(form(shown));
    },
    save: async () => {
      await user.click(screen.getByRole("button", { name: "Save" }));
    },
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

describe("CollectionForm", () => {
  test("opens on the list as read, each text in its language, its address said back and its articles in order", () => {
    const { field } = setup({
      collection: makeCollection({
        descriptionEs: "Para regalar.",
        nameEn: "Evil eye",
      }),
    });

    expect(field("Name in Spanish")).toHaveValue("Ojo turco");
    expect(field("Name in Spanish")).toHaveAttribute("lang", "es");
    expect(field("Name in English")).toHaveValue("Evil eye");
    expect(field("Name in English")).toHaveAttribute("lang", "en");
    expect(field("Intro text in Spanish")).toHaveValue("Para regalar.");
    expect(field("Address")).toHaveValue("ojo-turco");
    expect(
      screen.getByText(
        "The list's page is at /ojo-turco, and in English at /en/ojo-turco. Lowercase letters, numbers and hyphens."
      )
    ).toBeVisible();
    expect(
      screen.getByRole("checkbox", { name: "Published" })
    ).not.toBeChecked();
    expect(
      screen
        .getAllByTestId("collection-article-title")
        .map((title) => title.textContent)
    ).toEqual(["Cadena", "Anillo"]);
  });

  test("saves what is on screen: blanks as none, an untouched cover left out, the articles in their order", async () => {
    const { onSave, save } = setup();

    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith(UNCHANGED);
    });
  });

  test("sends every text trimmed, the address lowercased, published, and the articles as reordered", async () => {
    const { field, onSave, save, user } = setup();

    await user.type(field("Name in English"), " Evil eye ");
    await user.type(field("Intro text in Spanish"), " Para regalar. ");
    await user.type(field("Intro text in English"), "To give.");
    await user.type(field("Title for search engines in Spanish"), "Ojo turco");
    await user.type(
      field("Description for search engines in English"),
      "Evil eyes."
    );
    await user.type(field("What the cover shows, in Spanish"), "Tres ojos");
    await user.clear(field("Address"));
    await user.type(field("Address"), " Ojos-Turcos ");
    await user.click(screen.getByRole("checkbox", { name: "Published" }));
    await user.click(screen.getByRole("button", { name: "Move down: Cadena" }));
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        coverAltEs: "Tres ojos",
        descriptionEn: "To give.",
        descriptionEs: "Para regalar.",
        isPublished: true,
        nameEn: "Evil eye",
        productIds: [1, 2],
        seoDescriptionEn: "Evil eyes.",
        seoTitleEs: "Ojo turco",
        slug: "ojos-turcos",
      });
    });
  });

  test.each([
    ["Name in Spanish", "", "Enter a name."],
    [
      "Address",
      "productos",
      "Use lowercase letters, numbers and hyphens, and an address the store doesn't use.",
    ],
    ["Intro text in Spanish", "a".repeat(1001), "Use up to 1000 characters."],
    [
      "Title for search engines in Spanish",
      "a".repeat(71),
      "Use up to 70 characters.",
    ],
  ])(
    "refuses %s %j under the field, without saving",
    async (name, typed, message) => {
      const { field, onSave, save, user } = setup();

      await user.clear(field(name));

      if (typed !== "") {
        // Pasted whole: typing a thousand keys one by one is slow.
        field(name).focus();
        await user.paste(typed);
      }

      await save();

      expect(await screen.findByText(message)).toBeVisible();
      expect(onSave).not.toHaveBeenCalled();
    }
  );

  test("an English text without the English name asks for the name", async () => {
    const { field, onSave, save, user } = setup();

    await user.type(field("Title for search engines in English"), "Evil eye");
    await save();

    expect(
      await screen.findByText(
        "Name the list in English to use the English texts."
      )
    ).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("an address another page, list or category holds is said under it, with focus there", async () => {
    const { field, save } = setup({ saves: "taken" });

    await save();

    expect(
      await screen.findByText(
        "Another page, list or category already has that address."
      )
    ).toBeVisible();
    expect(field("Address")).toHaveFocus();
    expect(field("Address")).toHaveAttribute("aria-invalid", "true");
  });

  test("the refused address stays said when the list, read again after the refusal, has changed elsewhere", async () => {
    const { reread, save } = setup({ saves: "taken" });
    await save();
    const message = "Another page, list or category already has that address.";
    expect(await screen.findByText(message)).toBeVisible();

    // An article another admin added since: the list's answer is a new one.
    reread({ ...makeCollection() });

    expect(screen.getByText(message)).toBeVisible();
  });

  test.each(["failed", "missing"] as const)(
    "a save that %s keeps everything typed, the form open again",
    async (saves) => {
      const { field, save, user } = setup({ saves });

      await user.clear(field("Name in Spanish"));
      await user.type(field("Name in Spanish"), "Mío");
      await save();

      await waitFor(() => {
        expect(field("Name in Spanish")).toBeEnabled();
      });
      expect(field("Name in Spanish")).toHaveValue("Mío");
      expect(field("Address")).not.toHaveAttribute("aria-invalid", "true");
    }
  );

  test("a save that throws is reported once, and the form opens again", async () => {
    const { field, save } = setup({ saves: "throws" });

    await save();

    await waitFor(() => {
      expect(reportError).toHaveBeenCalledExactlyOnceWith(
        new Error("network down"),
        { action: "Lists.save_list" }
      );
    });
    expect(field("Name in Spanish")).toBeEnabled();
  });

  test("while it saves, takes no typing", async () => {
    const { field, onSave, save } = setup({ saves: "hang" });

    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith(UNCHANGED);
    });
    expect(field("Name in Spanish")).toBeDisabled();
    expect(screen.getByRole("searchbox")).toBeDisabled();
  });

  test("says when a photo is on its way, sends no save meanwhile, then sends the new cover", async () => {
    const { choose, finishUpload, onBusyChange, onSave, save } = setup({
      holdsUpload: true,
    });

    await choose("Cover for computers");
    await waitFor(() => {
      expect(onBusyChange.mock.calls).toEqual([[true]]);
    });
    // A press that slips through (Enter in a field) sends nothing.
    await save();
    expect(onSave).not.toHaveBeenCalled();

    await finishUpload();
    await waitFor(() => {
      expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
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
      collection: makeCollection({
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

  test("removing the computer cover removes the phone one with it, even when a read lands before the save", async () => {
    const { onSave, photo, removePhoto, reread, save } = setup({
      collection: makeCollection({ cover: STORED }),
    });

    await removePhoto("Cover for computers");
    expect(
      within(photo("Cover for phones")).getByText(
        "Upload the cover for computers first."
      )
    ).toBeVisible();
    // The same list read again, as after another tab's save.
    reread(makeCollection({ cover: STORED }));
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: null,
        coverPhone: null,
      });
    });
  });

  test("a phone photo that lands after the computer one was removed is dropped", async () => {
    const { choose, finishUpload, onSave, removePhoto, save } = setup({
      collection: makeCollection({
        cover: { computer: STORED.computer, phone: null },
      }),
      holdsUpload: true,
    });

    await choose("Cover for phones");
    await removePhoto("Cover for computers");
    await finishUpload();
    await save();

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...UNCHANGED,
        cover: null,
        coverPhone: undefined,
      });
    });
  });

  test("after a save starts from what was saved, so removing the photo it saved is sent before the list is read again", async () => {
    const { onSave, removePhoto, save, upload } = setup();
    const uploaded = { height: 800, url: UPLOADED, width: 2400 };

    await upload("Cover for computers");
    await save();
    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([[{ ...UNCHANGED, cover: uploaded }]]);
    });
    await removePhoto("Cover for computers");
    await save();

    await waitFor(() => {
      expect(onSave.mock.calls).toEqual([
        [{ ...UNCHANGED, cover: uploaded }],
        [{ ...UNCHANGED, cover: null }],
      ]);
    });
  });

  test("follows a newer read, keeping what this admin is changing", async () => {
    const { field, reread, user } = setup();

    await user.clear(field("Name in Spanish"));
    await user.type(field("Name in Spanish"), "Mío");
    reread(
      makeCollection({
        nameEs: "De otra pestaña",
        productIds: [1],
        slug: "otra",
      })
    );

    await waitFor(() => {
      expect(field("Address")).toHaveValue("otra");
    });
    expect(field("Name in Spanish")).toHaveValue("Mío");
    expect(
      screen
        .getAllByTestId("collection-article-title")
        .map((title) => title.textContent)
    ).toEqual(["Anillo"]);
  });

  test("in Spanish, its cards and fields are the Spanish ones", () => {
    setup({ locale: "es" });

    expect(screen.getByRole("heading", { name: "La lista" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Su página" })).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "Texto de presentación en español" })
    ).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Publicada" })).toBeVisible();
    expect(
      screen.getByText(
        "La página de la lista queda en /ojo-turco, y en inglés en /en/ojo-turco. Minúsculas, números y guiones."
      )
    ).toBeVisible();
  });
});
