import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RequestHandler } from "msw";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { Toaster } from "@/app/_components/molecules/sonner";
import { reportError } from "@/lib/errors/client";
import type { PromotionDetail } from "@/lib/hooks/promotion";
import type { Locale } from "@/lib/i18n/config";
import { makeStoreCategory } from "@/test/factories/store-category";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";

import { PromotionEditor } from "./promotion-editor";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const { push } = vi.hoisted(() => ({ push: vi.fn<(href: string) => void>() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));

function makePromotion(
  overrides: Partial<PromotionDetail> = {}
): PromotionDetail {
  return {
    articles: [
      {
        categoryId: 5,
        image: null,
        isAvailable: true,
        priceAmount: 25_000,
        productId: 20,
        status: "published",
        titleEn: "Turtle chain",
        titleEs: "Cadena tortuga",
      },
    ],
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    candidates: [
      {
        productId: 22,
        status: "published",
        titleEn: null,
        titleEs: "Aros perla",
      },
    ],
    cover: { computer: null, phone: null },
    coverAltEn: null,
    coverAltEs: null,
    currencyCode: "UYU",
    descriptionEn: null,
    descriptionEs: null,
    endsOn: null,
    id: 4,
    isActive: true,
    markColor: "#c8f31d",
    markTextColor: "#15160f",
    kind: "bundle_price",
    nameEn: "Build your combo",
    nameEs: "Armá tu combo",
    slug: "combo",
    startsOn: null,
    state: "running",
    termsEn: null,
    termsEs: null,
    ...overrides,
  };
}

type Outcome = "conflict" | "fail" | "ok";

/** A procedure that records its input, then answers or fails. */
function answer(
  path: string,
  spy: (input: unknown) => unknown,
  outcome: Outcome
): RequestHandler {
  if (outcome === "ok") {
    return createOrpcHandler(path, spy);
  }

  return createOrpcErrorHandler(
    path,
    outcome === "fail"
      ? {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
          status: 500,
        }
      : {
          code: "CONFLICT",
          message: "Another promotion has that address",
          status: 409,
        }
  );
}

type Write =
  | "addArticles"
  | "addCategory"
  | "delete"
  | "removeArticle"
  | "update";

function setup({
  added = 2,
  get = "ok",
  locale = "en",
  writes = {},
}: {
  added?: number;
  get?: "fail" | "ok";
  locale?: Locale;
  writes?: Partial<Record<Write, Outcome>>;
} = {}) {
  const spies = {
    addArticles: vi.fn((_input: unknown) => ({ added: 1 })),
    addCategory: vi.fn((_input: unknown) => ({ added })),
    delete: vi.fn((_input: unknown) => ({ id: 4 })),
    get: vi.fn((_input: unknown) => makePromotion()),
    removeArticle: vi.fn((_input: unknown) => ({ id: 4, productId: 20 })),
    update: vi.fn((_input: unknown) => ({ id: 4, slug: "combo" })),
  };
  server.use(
    answer("promotion.get", spies.get, get),
    createOrpcHandler("category.list", () => [
      makeStoreCategory({ id: 3, nameEn: null, nameEs: "Bijouterie" }),
      makeStoreCategory({
        id: 5,
        nameEn: "Chains",
        nameEs: "Cadenas",
        parentId: 3,
      }),
    ]),
    ...(
      [
        "addArticles",
        "addCategory",
        "delete",
        "removeArticle",
        "update",
      ] as const
    ).map((name) =>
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
  renderWithI18n(<PromotionEditor promotionId={4} />, {
    locale,
    wrapper: Providers,
  });
  const form = async () => await screen.findByTestId("promotion-form");
  const articles = async () => await screen.findByTestId("promotion-articles");

  return { articles, form, spies, user };
}

describe("PromotionEditor", () => {
  test("opens on the promotion: its name as the title, its state, the way back, its form and its articles", async () => {
    const { form } = setup();

    expect(await form()).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: "Build your combo" })
    ).toBeVisible();
    expect(screen.getByTestId("promotion-state")).toHaveTextContent("Active");
    expect(screen.getByRole("link", { name: "Promotions" })).toHaveAttribute(
      "href",
      "/en/admin/promotions"
    );
    expect(screen.getAllByTestId("promotion-article")).toHaveLength(1);
  });

  test("while it runs, leads to its page in the store, in a new tab", async () => {
    const { form } = setup();
    await form();

    expect(screen.getByTestId("promotion-page-link")).toHaveAttribute(
      "href",
      "/en/promos/combo"
    );
    expect(screen.getByTestId("promotion-page-link")).toHaveAttribute(
      "target",
      "_blank"
    );
  });

  test("paused, it has no page to lead to", async () => {
    const { form, spies } = setup();
    spies.get.mockReturnValue(
      makePromotion({ isActive: false, state: "paused" })
    );
    await form();

    await waitFor(() => {
      expect(screen.getByTestId("promotion-state")).toHaveTextContent("Paused");
    });
    expect(screen.queryByTestId("promotion-page-link")).not.toBeInTheDocument();
  });

  test("in Spanish, the Spanish name and the way back", async () => {
    const { form } = setup({ locale: "es" });

    await form();
    expect(
      screen.getByRole("heading", { level: 1, name: "Armá tu combo" })
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Promociones" })).toHaveAttribute(
      "href",
      "/admin/promotions"
    );
  });

  test("saves the edit by the promotion's id and says so", async () => {
    const { form, spies, user } = setup();
    const shown = await form();

    await user.clear(within(shown).getByRole("textbox", { name: "Address" }));
    await user.type(
      within(shown).getByRole("textbox", { name: "Address" }),
      "combo-feria"
    );
    await user.click(within(shown).getByTestId("promotion-form-submit"));

    expect(await screen.findByText("Promotion saved.")).toBeVisible();
    expect(spies.update).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 4, slug: "combo-feria" })
    );
  });

  test("an address another promotion holds is said under it, without a report", async () => {
    const { form, user } = setup({ writes: { update: "conflict" } });
    const shown = await form();

    await user.click(within(shown).getByTestId("promotion-form-submit"));

    expect(
      await within(shown).findByText("Another promotion uses that address.")
    ).toBeVisible();
    expect(reportError).not.toHaveBeenCalled();
  });

  test("any other failed save is said under the form and reported", async () => {
    const { form, user } = setup({ writes: { update: "fail" } });
    const shown = await form();

    await user.click(within(shown).getByTestId("promotion-form-submit"));

    expect(await within(shown).findByRole("alert")).toHaveTextContent(
      "We couldn't save the promotion. Try again."
    );
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.save_promotion" }
    );
  });

  test("adds an article found by its name and says which", async () => {
    const { articles, spies, user } = setup();
    const card = await articles();

    await user.type(
      within(card).getByRole("searchbox", { name: "Find an article to add" }),
      "perla"
    );
    await user.click(
      within(card).getByRole("button", { name: "Add: Aros perla" })
    );

    expect(await screen.findByText("Added: Aros perla")).toBeVisible();
    expect(spies.addArticles).toHaveBeenCalledExactlyOnceWith({
      id: 4,
      productIds: [22],
    });
  });

  test("a failed add says so and reports it", async () => {
    const { articles, user } = setup({ writes: { addArticles: "fail" } });
    const card = await articles();

    await user.type(
      within(card).getByRole("searchbox", { name: "Find an article to add" }),
      "aros"
    );
    await user.click(
      within(card).getByRole("button", { name: "Add: Aros perla" })
    );

    expect(
      await screen.findByText("We couldn't add it. Try again.")
    ).toBeVisible();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.add_article" }
    );
  });

  test.each([
    [0, "They were all in the promotion already."],
    [1, "1 article was added."],
    [12, "12 articles were added."],
  ])(
    "adds a category's articles and says how many were new (%i)",
    async (added, message) => {
      const { articles, spies, user } = setup({ added });
      const card = await articles();
      const select = within(card).getByRole("combobox", {
        name: "Add every article of a category",
      });

      // The group is named as one; a category by its name in the page's
      // language.
      expect(
        within(select)
          .getAllByRole("option")
          .map((option) => option.textContent)
      ).toEqual(["Choose a category", "Bijouterie (group)", "Chains"]);
      await user.selectOptions(select, "3");
      await user.click(within(card).getByTestId("promotion-add-category"));

      expect(await screen.findByText(message)).toBeVisible();
      expect(spies.addCategory).toHaveBeenCalledExactlyOnceWith({
        categoryId: 3,
        id: 4,
      });
      // Added: the choice is cleared for the next one.
      await waitFor(() => {
        expect(select).toHaveValue("");
      });
    }
  );

  test("a failed category add says so, reports it and keeps the category chosen", async () => {
    const { articles, user } = setup({ writes: { addCategory: "fail" } });
    const card = await articles();
    const select = within(card).getByRole("combobox", {
      name: "Add every article of a category",
    });

    await user.selectOptions(select, "5");
    await user.click(within(card).getByTestId("promotion-add-category"));

    expect(
      await screen.findByText("We couldn't add the category. Try again.")
    ).toBeVisible();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.add_category" }
    );
    // Kept, to send again as it is.
    await waitFor(() => {
      expect(within(card).getByTestId("promotion-add-category")).toBeEnabled();
    });
    expect(select).toHaveValue("5");
  });

  test("takes an article out and says which", async () => {
    const { articles, spies, user } = setup();
    const card = await articles();

    await user.click(
      within(card).getByRole("button", {
        name: "Take out of the promotion: Turtle chain",
      })
    );

    expect(await screen.findByText("Taken out: Turtle chain")).toBeVisible();
    expect(spies.removeArticle).toHaveBeenCalledExactlyOnceWith({
      id: 4,
      productId: 20,
    });
  });

  test("a failed take-out says so and reports it", async () => {
    const { articles, user } = setup({ writes: { removeArticle: "fail" } });
    const card = await articles();

    await user.click(
      within(card).getByRole("button", {
        name: "Take out of the promotion: Turtle chain",
      })
    );

    expect(
      await screen.findByText("We couldn't take it out. Try again.")
    ).toBeVisible();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.remove_article" }
    );
  });

  test("deleting asks first, then leads back to the list", async () => {
    const { form, spies, user } = setup();
    await form();

    await user.click(screen.getByTestId("promotion-delete"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Delete the promotion?");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledExactlyOnceWith("/en/admin/promotions");
    });
    expect(spies.delete).toHaveBeenCalledExactlyOnceWith({ id: 4 });
  });

  test("a delete called off deletes nothing and gives focus back to its button", async () => {
    const { form, spies, user } = setup();
    await form();
    const button = screen.getByTestId("promotion-delete");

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

  test("a failed delete stays on the promotion, says so and reports it", async () => {
    const { form, user } = setup({ writes: { delete: "fail" } });
    await form();

    await user.click(screen.getByTestId("promotion-delete"));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Delete",
      })
    );

    expect(
      await screen.findByText("We couldn't delete the promotion. Try again.")
    ).toBeVisible();
    expect(push).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.delete_promotion" }
    );
  });

  test("a failed read says so, with the title the section's, and asks again on demand", async () => {
    const { spies, user } = setup({ get: "fail" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load the promotion."
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Promotions" })
    ).toBeVisible();
    server.use(createOrpcHandler("promotion.get", spies.get));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByTestId("promotion-form")).toBeVisible();
  });
});
