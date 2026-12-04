import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http, type RequestHandler } from "msw";
import { Activity, type ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { Toaster } from "@/app/_components/molecules/sonner";
import { reportError } from "@/lib/errors/client";
import type { CollectionDetail } from "@/lib/hooks/collection";
import type { Locale } from "@/lib/i18n/config";
import { createQueryClient } from "@/lib/orpc/query-client";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";

import { CollectionEditor } from "./collection-editor";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const { replace } = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
}));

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

function makeCollection(
  overrides: Partial<CollectionDetail> = {}
): CollectionDetail {
  return {
    catalog: [
      {
        image: null,
        isAvailable: true,
        productId: 20,
        status: "published",
        titleEn: null,
        titleEs: "Cadena tortuga",
      },
    ],
    cover: { computer: null, phone: null },
    coverAltEn: null,
    coverAltEs: null,
    descriptionEn: null,
    descriptionEs: null,
    id: 4,
    isPublished: false,
    nameEn: "Evil eye",
    nameEs: "Ojo turco",
    productIds: [20],
    seoDescriptionEn: null,
    seoDescriptionEs: null,
    seoTitleEn: null,
    seoTitleEs: null,
    slug: "ojo-turco",
    ...overrides,
  };
}

/** How a procedure answers: as asked, never, or with one of the refusals. */
type Outcome = "articleGone" | "conflict" | "fail" | "hang" | "listGone" | "ok";

const REFUSALS = {
  articleGone: { code: "NOT_FOUND", message: "Article not found", status: 404 },
  conflict: {
    code: "CONFLICT",
    message: "Another page, list or category already has that address",
    status: 409,
  },
  fail: {
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
    status: 500,
  },
  listGone: { code: "NOT_FOUND", message: "List not found", status: 404 },
} as const;

/** A procedure that records its input, then answers, refuses or hangs. */
function answer(
  path: string,
  spy: (input: unknown) => unknown,
  outcome: Outcome
): RequestHandler {
  if (outcome !== "ok" && outcome !== "hang") {
    return createOrpcErrorHandler(path, REFUSALS[outcome]);
  }

  return createOrpcHandler(path, async (input) => {
    const output = spy(input);
    return outcome === "hang" ? await new Promise<never>(() => {}) : output;
  });
}

function setup({
  appClient = false,
  get = "ok",
  holdsUpload = false,
  locale = "en",
  writes = {},
}: {
  /**
   * The client the app runs (`createQueryClient`: reads retried, a failed
   * read reported) instead of the one that fails at once.
   */
  appClient?: boolean;
  get?: "fail" | "hang" | "listGone" | "ok";
  /** The store keeps each upload open until `finishUpload()`. */
  holdsUpload?: boolean;
  locale?: Locale;
  writes?: Partial<Record<"delete" | "update", Outcome>>;
} = {}) {
  const spies = {
    delete: vi.fn((_input: unknown) => ({ id: 4 })),
    get: vi.fn((_input: unknown) => makeCollection()),
    update: vi.fn((_input: unknown) => ({ id: 4, slug: "ojo-turco" })),
  };
  server.use(
    answer("collection.get", spies.get, get),
    answer("collection.update", spies.update, writes.update ?? "ok"),
    answer("collection.delete", spies.delete, writes.delete ?? "ok"),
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
          resolve({
            url: "https://store9.public.blob.vercel-storage.com/local/cover/0f8e2b9c-1d2a-4b3c-8d4e-5f6a7b8c9d0e.webp",
          });
        };

        if (holdsUpload) {
          held.push(finish);
        } else {
          finish();
        }
      })
  );
  const queryClient = appClient
    ? createQueryClient()
    : new QueryClient({
        defaultOptions: {
          mutations: { retry: false },
          // The list's read retries by itself: no wait between its tries.
          queries: { retryDelay: 0 },
        },
      });
  const goneReads: unknown[] = [];

  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    );
  }

  const user = userEvent.setup();
  // Next hides a page it leaves in an `<Activity>`, its state kept, and shows
  // it again on the browser's Back.
  const page = (mode: "hidden" | "visible") => (
    <Activity mode={mode}>
      <CollectionEditor collectionId={4} />
    </Activity>
  );
  const { rerender } = renderWithI18n(page("visible"), {
    locale,
    wrapper: Providers,
  });
  const form = async () => await screen.findByTestId("collection-form");
  const saveButton = () => screen.getByTestId("collection-save");

  return {
    /** Left, then shown again by the browser's Back. */
    comeBack: () => {
      rerender(page("hidden"));
      rerender(page("visible"));
    },
    /**
     * Another tab deletes the list: from now on each read of it is
     * recorded in `goneReads`, and refused.
     */
    deleteElsewhere: () => {
      server.use(
        http.post("*/api/orpc/collection/get", async ({ request }) => {
          goneReads.push(await request.json());

          return HttpResponse.json(
            { defined: true, ...REFUSALS.listGone },
            { status: REFUSALS.listGone.status }
          );
        })
      );
    },
    finishUpload: async () => {
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      act(() => {
        held.shift()?.();
      });
    },
    form,
    goneReads,
    /** Deletes the list: its button, then the dialog's. */
    remove: async () => {
      await form();
      await user.click(screen.getByTestId("collection-delete"));
      await user.click(
        within(await screen.findByRole("dialog")).getByRole("button", {
          name: "Delete",
        })
      );
    },
    save: async () => {
      await form();
      await user.click(saveButton());
    },
    saveButton,
    spies,
    /** A toast's words, apart from the same words under a field. */
    toast: async (text: string) =>
      await screen.findByText(text, { selector: "[data-title]" }),
    user,
  };
}

describe("CollectionEditor", () => {
  test("opens on the list: its name as the title, its state, the way back, its form and its save", async () => {
    const { form, saveButton, spies } = setup();

    expect(await form()).toBeVisible();
    expect(spies.get).toHaveBeenCalledExactlyOnceWith({ id: 4 });
    expect(
      screen.getByRole("heading", { level: 1, name: "Evil eye" })
    ).toBeVisible();
    expect(screen.getByTestId("collection-status")).toHaveTextContent("Draft");
    expect(screen.getByRole("link", { name: "Lists" })).toHaveAttribute(
      "href",
      "/en/admin/lists"
    );
    expect(saveButton()).toHaveTextContent("Save");
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveAttribute(
      "form",
      screen.getByTestId("collection-form").id
    );
  });

  test("in Spanish, the Spanish name, state, way back and save", async () => {
    const { form, saveButton } = setup({ locale: "es" });

    await form();
    expect(
      screen.getByRole("heading", { level: 1, name: "Ojo turco" })
    ).toBeVisible();
    expect(screen.getByTestId("collection-status")).toHaveTextContent(
      "Borrador"
    );
    expect(screen.getByRole("link", { name: "Listas" })).toHaveAttribute(
      "href",
      "/admin/lists"
    );
    expect(saveButton()).toHaveTextContent("Guardar");
  });

  test("saves the edit by the list's id from the top bar, and says so", async () => {
    const { form, save, spies, toast, user } = setup();
    const shown = await form();

    await user.clear(within(shown).getByRole("textbox", { name: "Address" }));
    await user.type(
      within(shown).getByRole("textbox", { name: "Address" }),
      "ojos"
    );
    await save();

    expect(await toast("List saved.")).toBeVisible();
    expect(spies.update).toHaveBeenCalledExactlyOnceWith({
      coverAltEn: null,
      coverAltEs: null,
      descriptionEn: null,
      descriptionEs: null,
      id: 4,
      isPublished: false,
      nameEn: "Evil eye",
      nameEs: "Ojo turco",
      productIds: [20],
      seoDescriptionEn: null,
      seoDescriptionEs: null,
      seoTitleEn: null,
      seoTitleEs: null,
      slug: "ojos",
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  test("while it saves, the button says so and waits", async () => {
    const { save, saveButton } = setup({ writes: { update: "hang" } });

    await save();

    await waitFor(() => {
      expect(saveButton()).toHaveTextContent("Saving…");
    });
    expect(saveButton()).toBeDisabled();
  });

  test("an address another page, list or category holds is said, and under the address, without a report", async () => {
    const { form, save, toast } = setup({ writes: { update: "conflict" } });

    await save();

    expect(
      await toast("Another page, list or category already has that address.")
    ).toBeVisible();
    expect(
      within(await form()).getByText(
        "Another page, list or category already has that address."
      )
    ).toBeVisible();
    expect(reportError).not.toHaveBeenCalled();
  });

  test("an article the store no longer has is said, without a report", async () => {
    const { save, toast } = setup({ writes: { update: "articleGone" } });

    await save();

    expect(
      await toast(
        "An article of the list is no longer in the store. Take it out and save again."
      )
    ).toBeVisible();
    expect(reportError).not.toHaveBeenCalled();
  });

  test("any other failed save says so and is reported", async () => {
    const { save, toast } = setup({ writes: { update: "fail" } });

    await save();

    expect(
      await toast(
        "We couldn't save the list. What you typed is still here: try again."
      )
    ).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Lists.save_list" }
    );
  });

  test("saving a list deleted elsewhere says it no longer exists and leads back to the lists, without a report", async () => {
    const { save, toast } = setup({ writes: { update: "listGone" } });

    await save();

    expect(await toast("This list no longer exists.")).toBeVisible();
    await waitFor(() => {
      expect(replace).toHaveBeenCalledExactlyOnceWith("/en/admin/lists");
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  test("the save waits while a photo is on its way", async () => {
    const { finishUpload, form, saveButton, user } = setup({
      holdsUpload: true,
    });
    const shown = await form();

    await user.upload(
      within(
        within(shown).getByRole("group", { name: "Cover for computers" })
      ).getByTestId("image-uploader-input"),
      new File(["photo"], "IMG_0001.jpg", { type: "image/jpeg" })
    );

    await waitFor(() => {
      expect(saveButton()).toBeDisabled();
    });
    await finishUpload();
    await waitFor(() => {
      expect(saveButton()).toBeEnabled();
    });
  });

  test("deleting asks first, then leads back to the lists", async () => {
    const { form, spies, toast, user } = setup();
    await form();

    await user.click(screen.getByTestId("collection-delete"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      "“Evil eye” is deleted, with its page and its rows on other pages. Its articles stay in the store and in their categories."
    );
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledExactlyOnceWith("/en/admin/lists");
    });
    expect(spies.delete).toHaveBeenCalledExactlyOnceWith({ id: 4 });
    expect(await toast("List deleted.")).toBeVisible();
  });

  test("deleting a list another tab deleted first says it was deleted and leads back, without a report", async () => {
    const { form, toast, user } = setup({ writes: { delete: "listGone" } });
    await form();

    await user.click(screen.getByTestId("collection-delete"));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Delete",
      })
    );

    expect(await toast("List deleted.")).toBeVisible();
    await waitFor(() => {
      expect(replace).toHaveBeenCalledExactlyOnceWith("/en/admin/lists");
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  test.each([
    [
      "a save it refuses",
      { update: "listGone" },
      "This list no longer exists.",
    ],
    ["a delete", {}, "List deleted."],
    ["a delete it refuses", { delete: "listGone" }, "List deleted."],
  ] as const)(
    "on the app's own client, a list deleted elsewhere and found gone by %s is read no more: said at once, led back, reported nowhere",
    async (_case, writes, said) => {
      const { deleteElsewhere, form, goneReads, save, toast, user } = setup({
        appClient: true,
        writes,
      });
      await form();
      deleteElsewhere();

      if ("update" in writes) {
        await save();
      } else {
        await user.click(screen.getByTestId("collection-delete"));
        await user.click(
          within(await screen.findByRole("dialog")).getByRole("button", {
            name: "Delete",
          })
        );
      }

      // Read again first, the news would wait out the read's three retries
      // (1 + 2 + 4 s), past this test's own time limit.
      expect(await toast(said)).toBeVisible();
      await waitFor(() => {
        expect(replace).toHaveBeenCalledExactlyOnceWith("/en/admin/lists");
      });
      // Whatever renders the news brings, let them land.
      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
      });
      expect(goneReads).toEqual([]);
      expect(reportError).not.toHaveBeenCalled();
    }
  );

  test("a save that finds the list gone keeps what was typed on screen, every action off", async () => {
    const { form, save, user } = setup({ writes: { update: "listGone" } });
    await form();
    const name = screen.getByRole("textbox", { name: /Name in Spanish/u });
    await user.type(name, " grande");

    await save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This list no longer exists."
    );
    expect(name).toHaveValue("Ojo turco grande");
    expect(name).toBeDisabled();
    expect(screen.getByTestId("collection-save")).toBeDisabled();
    expect(screen.getByTestId("collection-delete")).toBeDisabled();
  });

  test("shown again by the browser's Back, a deleted list says it no longer exists and waits on nothing", async () => {
    const { comeBack, remove } = setup({ appClient: true });
    await remove();
    await waitFor(() => {
      expect(replace).toHaveBeenCalledExactlyOnceWith("/en/admin/lists");
    });

    comeBack();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "This list no longer exists."
    );
    expect(screen.getByRole("link", { name: "Lists" })).toHaveAttribute(
      "href",
      "/en/admin/lists"
    );
    expect(
      screen.queryByTestId("collection-editor-skeleton")
    ).not.toBeInTheDocument();
  });

  test("a list that is gone already says so, with the way back and nothing to try again", async () => {
    setup({ appClient: true, get: "listGone" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This list no longer exists."
    );
    expect(screen.getByRole("link", { name: "Lists" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Try again" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("collection-editor-skeleton")
    ).not.toBeInTheDocument();
  });

  test("the delete dialog is closed while the lists are on their way, focus on the way back", async () => {
    const { remove, spies } = setup();

    await remove();

    // `replace` leads nowhere here: the slowest connection there is.
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Lists" })).toHaveFocus();
    expect(spies.delete).toHaveBeenCalledExactlyOnceWith({ id: 4 });
  });

  test("a delete called off deletes nothing and gives focus back to its button", async () => {
    const { form, spies, user } = setup();
    await form();
    const button = screen.getByTestId("collection-delete");

    await user.click(button);
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel",
      })
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(button).toHaveFocus();
    expect(spies.delete).not.toHaveBeenCalled();
  });

  test("a failed delete stays on the list, says so and reports it", async () => {
    const { form, toast, user } = setup({ writes: { delete: "fail" } });
    await form();

    await user.click(screen.getByTestId("collection-delete"));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Delete",
      })
    );

    expect(
      await toast("We couldn't delete the list. Try again.")
    ).toBeVisible();
    expect(replace).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Lists.delete_list" }
    );
  });

  test("waits on a skeleton, with no save to press", () => {
    setup({ get: "hang" });

    expect(screen.getByTestId("collection-editor-skeleton")).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(screen.queryByTestId("collection-save")).not.toBeInTheDocument();
  });

  test("a failed read says so, with the title the section's, and asks again on demand", async () => {
    const { spies, user } = setup({ get: "fail" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load the list."
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Lists" })
    ).toBeVisible();
    server.use(createOrpcHandler("collection.get", spies.get));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByTestId("collection-form")).toBeVisible();
  });
});
