import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { Toaster } from "@/app/_components/molecules/sonner";
import { reportError } from "@/lib/errors/client";
import type { ArticlePromotion } from "@/lib/hooks/promotion";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";

import { ArticlePromotions } from "./article-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

function makeRow(overrides: Partial<ArticlePromotion> = {}): ArticlePromotion {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    endsOn: null,
    id: 8,
    included: true,
    isActive: true,
    kind: "bundle_price",
    nameEn: "Build your combo",
    nameEs: "Armá tu combo",
    startsOn: null,
    state: "running",
    ...overrides,
  };
}

const ROWS = [
  makeRow(),
  makeRow({
    bundlePriceAmount: 45_000,
    bundleQuantity: 2,
    id: 6,
    included: false,
    isActive: false,
    nameEn: null,
    nameEs: "Aros",
    state: "paused",
  }),
];

function setup({
  locale = "en",
  read = ROWS,
  write = "ok",
}: {
  locale?: Locale;
  read?: ArticlePromotion[] | "fail";
  write?: "fail" | "ok";
} = {}) {
  const spies = {
    read: vi.fn((_input: unknown) => ({
      currencyCode: "UYU",
      promotions: Array.isArray(read) ? read : [],
    })),
    write: vi.fn((input: unknown) => input),
  };
  server.use(
    read === "fail"
      ? createOrpcErrorHandler("promotion.forArticle", {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
          status: 500,
        })
      : createOrpcHandler("promotion.forArticle", spies.read),
    write === "fail"
      ? createOrpcErrorHandler("promotion.setForArticle", {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
          status: 500,
        })
      : createOrpcHandler("promotion.setForArticle", spies.write)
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

  renderWithI18n(<ArticlePromotions productId={9} />, {
    locale,
    wrapper: Providers,
  });

  return { spies, user: userEvent.setup() };
}

describe("ArticlePromotions", () => {
  test("offers every promotion with its rule and state, ticked when it holds the article", async () => {
    const { spies } = setup();

    const combo = await screen.findByRole("checkbox", {
      name: "Build your combo · 3 for UYU\u00A0600",
    });
    expect(combo).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Aros · 2 for UYU\u00A0450" })
    ).not.toBeChecked();
    expect(
      screen.getAllByTestId("promotion-state").map((chip) => chip.textContent)
    ).toEqual(["Active", "Paused"]);
    expect(spies.read).toHaveBeenCalledExactlyOnceWith({ productId: 9 });
  });

  test("a long name wraps instead of being cut, so the rule at its end shows", async () => {
    setup();

    const combo = await screen.findByRole("checkbox", {
      name: "Build your combo · 3 for UYU\u00A0600",
    });
    const words = document.querySelector(`label[for="${combo.id}"] span`);
    expect(words).toHaveClass("wrap-anywhere");
    expect(words).not.toHaveClass("truncate");
  });

  test("a tap saves the article's whole set at once and says so", async () => {
    const { spies, user } = setup();

    await user.click(
      await screen.findByRole("checkbox", { name: "Aros · 2 for UYU\u00A0450" })
    );

    expect(
      await screen.findByText("The article's promotions were saved.")
    ).toBeVisible();
    expect(spies.write).toHaveBeenCalledExactlyOnceWith({
      productId: 9,
      promotionIds: [8, 6],
    });
  });

  test("taking it out of the last promotion saves an empty set", async () => {
    const { spies, user } = setup({ read: [makeRow()] });

    await user.click(
      await screen.findByRole("checkbox", {
        name: "Build your combo · 3 for UYU\u00A0600",
      })
    );

    await waitFor(() => {
      expect(spies.write).toHaveBeenCalledExactlyOnceWith({
        productId: 9,
        promotionIds: [],
      });
    });
  });

  test("a failed save puts the box back, says so and reports it", async () => {
    const { user } = setup({ write: "fail" });
    const aros = await screen.findByRole("checkbox", {
      name: "Aros · 2 for UYU\u00A0450",
    });

    await user.click(aros);

    expect(
      await screen.findByText(
        "We couldn't save the article's promotions. Try again."
      )
    ).toBeVisible();
    expect(aros).not.toBeChecked();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Promotions.set_article_promotions" }
    );
  });

  test("a store with no promotion says where to create one", async () => {
    setup({ read: [] });

    expect(
      await screen.findByText("No promotions yet. Create one in Promotions.")
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Go to Promotions" })
    ).toHaveAttribute("href", "/en/admin/promotions");
  });

  test("a failed read says so and asks again on demand", async () => {
    const { spies, user } = setup({ read: "fail" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load the promotions."
    );
    server.use(
      createOrpcHandler("promotion.forArticle", () => ({
        currencyCode: "UYU",
        promotions: ROWS,
      }))
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("checkbox", {
        name: "Build your combo · 3 for UYU\u00A0600",
      })
    ).toBeChecked();
    expect(spies.write).not.toHaveBeenCalled();
  });

  test("waits on a skeleton while it reads", () => {
    setup();

    expect(screen.getByTestId("article-promotions-skeleton")).toHaveAttribute(
      "aria-busy",
      "true"
    );
  });

  test("in Spanish, the names and rules are the Spanish ones", async () => {
    setup({ locale: "es" });

    expect(
      await screen.findByRole("checkbox", {
        name: "Armá tu combo · 3 x $\u00A0600",
      })
    ).toBeChecked();
    expect(screen.getByRole("heading", { name: "Promociones" })).toBeVisible();
  });
});
