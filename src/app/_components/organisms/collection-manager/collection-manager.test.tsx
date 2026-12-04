import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { Toaster } from "@/app/_components/molecules/sonner";
import { reportError } from "@/lib/errors/client";
import type { CollectionRow } from "@/lib/hooks/collection";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";

import { CollectionManager } from "./collection-manager";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const { push } = vi.hoisted(() => ({ push: vi.fn<(href: string) => void>() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

function makeRow(overrides: Partial<CollectionRow> = {}): CollectionRow {
  return {
    id: 8,
    isPublished: true,
    nameEn: "Evil eye",
    nameEs: "Ojo turco",
    position: 0,
    productCount: 12,
    slug: "ojo-turco",
    ...overrides,
  };
}

const ROWS: CollectionRow[] = [
  makeRow(),
  makeRow({
    id: 6,
    isPublished: false,
    nameEn: null,
    nameEs: "Verano",
    position: 1,
    productCount: 1,
    slug: "verano",
  }),
  makeRow({
    id: 5,
    isPublished: false,
    nameEn: null,
    nameEs: "Iniciales",
    position: 2,
    productCount: 0,
    slug: "iniciales",
  }),
];

/** How a procedure answers: as asked, never, failing, or the list gone. */
type Outcome = "fail" | "gone" | "hang" | "ok";

/** A procedure that records its input, then answers, refuses or hangs. */
function answer(
  path: string,
  spy: (input: unknown) => unknown,
  outcome: Outcome
): RequestHandler {
  if (outcome === "fail") {
    return createOrpcErrorHandler(path, {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
      status: 500,
    });
  }

  if (outcome === "gone") {
    return createOrpcErrorHandler(path, {
      code: "NOT_FOUND",
      message: "List not found",
      status: 404,
    });
  }

  return createOrpcHandler(path, async (input) => {
    const output = spy(input);
    return outcome === "hang" ? await new Promise<never>(() => {}) : output;
  });
}

function setup({
  list = ROWS,
  locale = "en",
  writes = {},
}: {
  list?: CollectionRow[] | "fail" | "hang";
  locale?: Locale;
  writes?: Partial<Record<"create" | "delete" | "reorder", Outcome>>;
} = {}) {
  const spies = {
    create: vi.fn((_input: unknown) => ({ id: 31, slug: "regalos" })),
    delete: vi.fn((_input: unknown) => ({ id: 8 })),
    list: vi.fn((_input: unknown) => (Array.isArray(list) ? list : ROWS)),
    reorder: vi.fn((input: unknown) => input),
  };
  server.use(
    Array.isArray(list)
      ? createOrpcHandler("collection.list", spies.list)
      : answer(
          "collection.list",
          spies.list,
          list === "fail" ? "fail" : "hang"
        ),
    ...(["create", "delete", "reorder"] as const).map((name) =>
      answer(`collection.${name}`, spies[name], writes[name] ?? "ok")
    )
  );
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });

  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    );
  }

  const user = userEvent.setup();
  renderWithI18n(<CollectionManager />, { locale, wrapper: Providers });
  const openSheet = async () => {
    const add = await screen.findByTestId("collection-add");
    await user.click(add);

    return { add, sheet: await screen.findByTestId("collection-sheet") };
  };

  return {
    names: () =>
      screen.getAllByTestId("collection-name").map((name) => name.textContent),
    openSheet,
    rows: async () => await screen.findAllByTestId("collection-row"),
    spies,
    status: () => screen.getByRole("status"),
    user,
  };
}

describe("CollectionManager: the lists", () => {
  test("lists each list in the store's order with its name, address, state and articles", async () => {
    const { rows } = setup();

    const drawn = await rows();
    expect(
      drawn.map((row) => [
        within(row).getByTestId("collection-name").textContent,
        within(row).getByTestId("collection-address").textContent,
        within(row).getByTestId("collection-status").textContent,
        within(row).getByTestId("collection-count").textContent,
      ])
    ).toEqual([
      ["Evil eye", "/ojo-turco", "Published", "12 articles"],
      ["Verano", "/verano", "Draft", "1 article"],
      ["Iniciales", "/iniciales", "Draft", "No articles"],
    ]);
    expect(
      screen.getByRole("list", { name: "The store's lists" })
    ).toBeVisible();
  });

  test("links each list to its screen, named with it", async () => {
    setup();

    expect(
      await screen.findByRole("link", { name: "Edit: Evil eye" })
    ).toHaveAttribute("href", "/en/admin/lists/8");
  });

  test("in Spanish, names, counts and links are the Spanish ones", async () => {
    const { rows } = setup({ locale: "es" });

    const [first] = await rows();
    expect(first).toHaveTextContent("Ojo turco");
    expect(first).toHaveTextContent("12 artículos");
    expect(first).toHaveTextContent("Publicada");
    expect(
      screen.getByRole("link", { name: "Editar: Ojo turco" })
    ).toHaveAttribute("href", "/admin/lists/8");
    expect(screen.getByRole("heading", { name: "Listas" })).toBeVisible();
  });

  test("a store without lists says how to begin", async () => {
    setup({ list: [] });

    expect(
      await screen.findByText(
        "No lists yet. Create the first one with “New list”."
      )
    ).toBeVisible();
  });

  test("waits on a skeleton", () => {
    setup({ list: "hang" });

    expect(screen.getByTestId("collection-manager-skeleton")).toHaveAttribute(
      "aria-busy",
      "true"
    );
  });

  test("a failed read says so and asks again on demand", async () => {
    const { spies, user } = setup({ list: "fail" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load the lists."
    );
    server.use(createOrpcHandler("collection.list", spies.list));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findAllByTestId("collection-row")).toHaveLength(3);
  });
});

describe("CollectionManager: the order", () => {
  test("moves a list down then up at once, saving the whole order each time, focus kept, the place said", async () => {
    const { names, rows, spies, status, user } = setup();
    await rows();

    await user.click(
      screen.getByRole("button", { name: "Move down: Evil eye" })
    );

    await waitFor(() => {
      expect(names()).toEqual(["Verano", "Evil eye", "Iniciales"]);
    });
    expect(
      screen.getByRole("button", { name: "Move down: Evil eye" })
    ).toHaveFocus();
    expect(status()).toHaveTextContent("“Evil eye” is now in place 2 of 3.");
    await waitFor(() => {
      expect(spies.reorder).toHaveBeenCalledExactlyOnceWith({ ids: [6, 8, 5] });
    });

    await user.click(
      screen.getByRole("button", { name: "Move up: Iniciales" })
    );

    await waitFor(() => {
      expect(names()).toEqual(["Verano", "Iniciales", "Evil eye"]);
    });
    expect(
      screen.getByRole("button", { name: "Move up: Iniciales" })
    ).toHaveFocus();
    await waitFor(() => {
      expect(spies.reorder.mock.calls).toEqual([
        [{ ids: [6, 8, 5] }],
        [{ ids: [6, 5, 8] }],
      ]);
    });
  });

  test("the first can't go up nor the last down: those say so and a press there sends nothing", async () => {
    const { names, rows, spies, status, user } = setup();
    await rows();
    const up = screen.getByRole("button", { name: "Move up: Evil eye" });
    const down = screen.getByRole("button", { name: "Move down: Iniciales" });

    expect(up).toHaveAttribute("aria-disabled", "true");
    expect(down).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("button", { name: "Move down: Evil eye" })
    ).not.toHaveAttribute("aria-disabled");

    await user.click(up);
    await user.click(down);

    expect(names()).toEqual(["Evil eye", "Verano", "Iniciales"]);
    expect(spies.reorder).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent(/^$/u);
  });

  test("a refused move puts the order back, says so and reports it", async () => {
    const { names, rows, status, user } = setup({
      writes: { reorder: "fail" },
    });
    await rows();

    await user.click(screen.getByRole("button", { name: "Move down: Verano" }));

    expect(
      await screen.findByText("We couldn't change the order. Try again.", {
        selector: "[data-title]",
      })
    ).toBeVisible();
    await waitFor(() => {
      expect(names()).toEqual(["Evil eye", "Verano", "Iniciales"]);
    });
    expect(status()).toHaveTextContent(
      "We couldn't change the order. Try again."
    );
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Lists.reorder_lists" }
    );
  });
});

describe("CollectionManager: creating", () => {
  test("creates the list from its names in the sheet, says so and opens its screen", async () => {
    const { openSheet, spies, user } = setup();
    const { sheet } = await openSheet();

    await user.type(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" }),
      " Regalos "
    );
    await user.click(within(sheet).getByTestId("new-collection-submit"));

    await waitFor(() => {
      expect(push).toHaveBeenCalledExactlyOnceWith("/en/admin/lists/31");
    });
    expect(spies.create).toHaveBeenCalledExactlyOnceWith({
      nameEn: null,
      nameEs: "Regalos",
    });
    expect(
      await screen.findByText("List created. Now add its articles.")
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByTestId("collection-sheet")).not.toBeInTheDocument();
    });
  });

  test("a failed creation keeps what was typed, says so and reports it", async () => {
    const { openSheet, user } = setup({ writes: { create: "fail" } });
    const { sheet } = await openSheet();

    await user.type(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" }),
      "Regalos"
    );
    await user.click(within(sheet).getByTestId("new-collection-submit"));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      "We couldn't create the list. Try again."
    );
    expect(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" })
    ).toHaveValue("Regalos");
    expect(push).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Lists.create_list" }
    );
  });

  test("a creation that ends after its sheet was closed leaves the screen where it is", async () => {
    const { openSheet, spies, user } = setup({ writes: { create: "hang" } });
    const { add, sheet } = await openSheet();

    await user.type(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" }),
      "Regalos"
    );
    await user.click(within(sheet).getByTestId("new-collection-submit"));
    await waitFor(() => {
      expect(spies.create).toHaveBeenCalledExactlyOnceWith({
        nameEn: null,
        nameEs: "Regalos",
      });
    });
    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByTestId("collection-sheet")).not.toBeInTheDocument();
    });
    expect(add).toHaveFocus();
    expect(push).not.toHaveBeenCalled();
  });

  test("Cancel closes the sheet and gives focus back to the button", async () => {
    const { openSheet, spies, user } = setup();
    const { add, sheet } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByTestId("collection-sheet")).not.toBeInTheDocument();
    });
    expect(add).toHaveFocus();
    expect(spies.create).not.toHaveBeenCalled();
  });
});

describe("CollectionManager: deleting", () => {
  test("a delete called off deletes nothing and gives focus back to its button", async () => {
    const { spies, user } = setup();
    const button = await screen.findByRole("button", {
      name: "Delete: Evil eye",
    });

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

  test("asks first, deletes the list it names, says so, and gives focus to the new-list button once its row is gone", async () => {
    const { spies, user } = setup();
    await user.click(
      await screen.findByRole("button", { name: "Delete: Evil eye" })
    );
    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveTextContent(
      "“Evil eye” is deleted, with its page and its rows on other pages. Its articles stay in the store and in their categories."
    );
    // The list read after the deletion no longer holds it.
    server.use(createOrpcHandler("collection.list", () => ROWS.slice(1)));
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("List deleted.")).toBeVisible();
    expect(spies.delete).toHaveBeenCalledExactlyOnceWith({ id: 8 });
    await waitFor(() => {
      expect(screen.getByTestId("collection-add")).toHaveFocus();
    });
  });

  test("a list another tab deleted first is said deleted and its row goes, without a report", async () => {
    const { user } = setup({ writes: { delete: "gone" } });
    await user.click(
      await screen.findByRole("button", { name: "Delete: Evil eye" })
    );
    const dialog = await screen.findByRole("dialog");
    // The lists read after the refusal no longer hold it.
    server.use(createOrpcHandler("collection.list", () => ROWS.slice(1)));

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("List deleted.")).toBeVisible();
    await waitFor(() => {
      expect(
        screen.queryByRole("link", { name: "Edit: Evil eye" })
      ).not.toBeInTheDocument();
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  test("a failed delete says so and reports it", async () => {
    const { user } = setup({ writes: { delete: "fail" } });
    await user.click(
      await screen.findByRole("button", { name: "Delete: Verano" })
    );
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText("We couldn't delete the list. Try again.")
    ).toBeVisible();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Lists.delete_list" }
    );
  });
});
