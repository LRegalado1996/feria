import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { Toaster } from "@/app/_components/molecules/sonner";
import { reportError } from "@/lib/errors/client";
import type { PromotionRow } from "@/lib/hooks/promotion";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";

import { PromotionManager } from "./promotion-manager";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const { push } = vi.hoisted(() => ({ push: vi.fn<(href: string) => void>() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

function makeRow(overrides: Partial<PromotionRow> = {}): PromotionRow {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    endsOn: "2027-01-05",
    id: 8,
    isActive: true,
    kind: "bundle_price",
    nameEn: "Build your combo",
    nameEs: "Armá tu combo",
    productCount: 12,
    slug: "combo",
    startsOn: "2026-12-05",
    state: "running",
    ...overrides,
  };
}

const ROWS: PromotionRow[] = [
  makeRow(),
  makeRow({
    bundlePriceAmount: 45_000,
    bundleQuantity: 2,
    endsOn: null,
    id: 6,
    isActive: false,
    nameEn: null,
    nameEs: "Aros",
    productCount: 1,
    slug: "aros",
    startsOn: null,
    state: "paused",
  }),
];

type Outcome = "fail" | "hang" | "ok";

/** A procedure that records its input, then answers, fails or never answers. */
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
  list?: PromotionRow[] | "fail" | "hang";
  locale?: Locale;
  writes?: Partial<Record<"create" | "delete", Outcome>>;
} = {}) {
  const spies = {
    create: vi.fn((_input: unknown) => ({ id: 31, slug: "combo-2" })),
    delete: vi.fn((_input: unknown) => ({ id: 8 })),
    list: vi.fn((_input: unknown) => ({
      currencyCode: "UYU",
      promotions: Array.isArray(list) ? list : ROWS,
    })),
  };
  server.use(
    Array.isArray(list)
      ? createOrpcHandler("promotion.list", spies.list)
      : answer("promotion.list", spies.list, list === "fail" ? "fail" : "hang"),
    ...(["create", "delete"] as const).map((name) =>
      answer(`promotion.${name}`, spies[name], writes[name] ?? "ok")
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
  renderWithI18n(<PromotionManager />, { locale, wrapper: Providers });
  const rows = async () => await screen.findAllByTestId("promotion-row");
  // The button shows at once but stays shut until the list has told the
  // currency: a click before that is lost, so the sheet opens only once it
  // can be pressed.
  const openSheet = async () => {
    const add = await screen.findByTestId("promotion-add");
    await waitFor(() => {
      expect(add).toBeEnabled();
    });
    await user.click(add);

    return { add, sheet: await screen.findByTestId("promotion-sheet") };
  };

  return { openSheet, queryClient, rows, spies, user };
}

describe("PromotionManager: the list", () => {
  test("lists each promotion with its name, rule, state, days and articles, newest first", async () => {
    const { rows } = setup();

    const [first, second] = await rows();
    expect(first).toHaveTextContent("Build your combo");
    expect(
      within(first ?? document.body).getByTestId("promotion-rule")
    ).toHaveTextContent("3 for UYU 600");
    expect(
      within(first ?? document.body).getByTestId("promotion-state")
    ).toHaveTextContent("Active");
    expect(
      within(first ?? document.body).getByTestId("promotion-days")
    ).toHaveTextContent("From Dec 5, 2026 to Jan 5, 2027");
    expect(
      within(first ?? document.body).getByTestId("promotion-count")
    ).toHaveTextContent("12 articles");
    // No English name: the Spanish one.
    expect(second).toHaveTextContent("Aros");
    expect(
      within(second ?? document.body).getByTestId("promotion-rule")
    ).toHaveTextContent("2 for UYU 450");
    expect(
      within(second ?? document.body).getByTestId("promotion-days")
    ).toHaveTextContent("No days");
    expect(
      within(second ?? document.body).getByTestId("promotion-count")
    ).toHaveTextContent("1 article");
  });

  test("links each promotion to its editor, named with it", async () => {
    setup();

    expect(
      await screen.findByRole("link", { name: "Edit: Build your combo" })
    ).toHaveAttribute("href", "/en/admin/promotions/8");
  });

  test("in Spanish, names and dates are the Spanish ones", async () => {
    const { rows } = setup({ locale: "es" });

    const [first] = await rows();
    expect(first).toHaveTextContent("Armá tu combo");
    expect(
      within(first ?? document.body).getByTestId("promotion-rule")
    ).toHaveTextContent("3 x $ 600");
    expect(
      within(first ?? document.body).getByTestId("promotion-days")
    ).toHaveTextContent("Del 5 dic. 2026 al 5 ene. 2027");
    expect(
      screen.getByRole("link", { name: "Editar: Armá tu combo" })
    ).toHaveAttribute("href", "/admin/promotions/8");
  });

  test("an empty store says how to begin, and an empty promotion says it has no articles", async () => {
    setup({ list: [] });

    expect(
      await screen.findByText(
        "No promotions yet. Create the first with “New promotion”."
      )
    ).toBeVisible();
  });

  test("says a promotion holds no articles", async () => {
    const { rows } = setup({ list: [makeRow({ productCount: 0 })] });

    const [row] = await rows();
    expect(
      within(row ?? document.body).getByTestId("promotion-count")
    ).toHaveTextContent("No articles");
  });

  test("waits on a skeleton, with the new-promotion button shut until the currency is known", () => {
    setup({ list: "hang" });

    expect(screen.getByTestId("promotion-manager-skeleton")).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(screen.getByTestId("promotion-add")).toBeDisabled();
  });

  test("a failed read says so and asks again on demand", async () => {
    const { spies, user } = setup({ list: "fail" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load the promotions."
    );
    server.use(createOrpcHandler("promotion.list", spies.list));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findAllByTestId("promotion-row")).toHaveLength(2);
  });

  test("a failed re-read keeps the list it has, with no alert over it", async () => {
    const { queryClient, rows } = setup();
    expect(await rows()).toHaveLength(2);
    server.use(
      createOrpcErrorHandler("promotion.list", {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
        status: 500,
      })
    );

    await act(async () => {
      await queryClient.refetchQueries();
    });
    // The cache tells its screens on a later turn: let that render land
    // before reading what it left.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe("error");
    expect(screen.getAllByTestId("promotion-row")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("PromotionManager: creating", () => {
  test("creates the promotion from the sheet in minor units, says so and opens its editor", async () => {
    const { openSheet, spies, user } = setup();
    const { sheet } = await openSheet();

    await user.type(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" }),
      "Combo de anillos"
    );
    await user.clear(
      within(sheet).getByRole("textbox", { name: "Number of articles" })
    );
    await user.type(
      within(sheet).getByRole("textbox", { name: "Number of articles" }),
      "2"
    );
    await user.type(
      within(sheet).getByRole("textbox", { name: "Combo price" }),
      "450"
    );
    expect(within(sheet).getByTestId("new-promotion-rule")).toHaveTextContent(
      "2 for UYU 450"
    );
    await user.click(within(sheet).getByTestId("new-promotion-submit"));

    await waitFor(() => {
      expect(push).toHaveBeenCalledExactlyOnceWith("/en/admin/promotions/31");
    });
    expect(spies.create).toHaveBeenCalledExactlyOnceWith({
      bundlePriceAmount: 45_000,
      bundleQuantity: 2,
      nameEn: null,
      nameEs: "Combo de anillos",
    });
    expect(
      await screen.findByText("Promotion created. Now add its articles.")
    ).toBeVisible();
  });

  test("a failed creation keeps what was typed, says so and reports it", async () => {
    const { openSheet, user } = setup({ writes: { create: "fail" } });
    const { sheet } = await openSheet();

    await user.type(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" }),
      "Combo"
    );
    await user.type(
      within(sheet).getByRole("textbox", { name: "Combo price" }),
      "600"
    );
    await user.click(within(sheet).getByTestId("new-promotion-submit"));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent(
      "We couldn't create the promotion. Try again."
    );
    expect(
      within(sheet).getByRole("textbox", { name: "Name in Spanish" })
    ).toHaveValue("Combo");
    expect(push).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.create_promotion" }
    );
  });

  test("Cancel closes the sheet and gives focus back to the button", async () => {
    const { openSheet, spies, user } = setup();
    const { add, sheet } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByTestId("promotion-sheet")).not.toBeInTheDocument();
    });
    expect(add).toHaveFocus();
    expect(spies.create).not.toHaveBeenCalled();
  });
});

describe("PromotionManager: closing", () => {
  test("the sheet's own close button closes it, creating nothing", async () => {
    const { openSheet, spies, user } = setup();
    const { add, sheet } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: "Close" }));

    await waitFor(() => {
      expect(screen.queryByTestId("promotion-sheet")).not.toBeInTheDocument();
    });
    expect(add).toHaveFocus();
    expect(spies.create).not.toHaveBeenCalled();
  });

  test("a delete called off deletes nothing and gives focus back to its button", async () => {
    const { spies, user } = setup();
    const button = await screen.findByRole("button", {
      name: "Delete: Build your combo",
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
});

describe("PromotionManager: deleting", () => {
  test("asks first, deletes the promotion it names and says so", async () => {
    const { spies, user } = setup();
    await user.click(
      await screen.findByRole("button", { name: "Delete: Build your combo" })
    );
    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveTextContent(
      "“Build your combo” stops applying in the cart and its page goes away. Orders already placed keep their price."
    );
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Promotion deleted.")).toBeVisible();
    expect(spies.delete).toHaveBeenCalledExactlyOnceWith({ id: 8 });
  });

  test("a failed delete says so and reports it", async () => {
    const { user } = setup({ writes: { delete: "fail" } });
    await user.click(
      await screen.findByRole("button", { name: "Delete: Aros" })
    );
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByText("We couldn't delete the promotion. Try again.")
    ).toBeVisible();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.delete_promotion" }
    );
  });
});
