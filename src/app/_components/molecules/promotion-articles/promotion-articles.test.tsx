import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import type { Locale } from "@/lib/i18n/config";
import { renderWithI18n } from "@/test/i18n";

import {
  PromotionArticles,
  type PromotionArticlesCandidate,
  type PromotionArticlesItem,
} from "./promotion-articles";

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

function makeArticle(
  overrides: Partial<PromotionArticlesItem> = {}
): PromotionArticlesItem {
  return {
    image: { height: 400, url: "/seed/ring.jpg", width: 300 },
    isAvailable: true,
    priceAmount: 25_000,
    productId: 20,
    status: "published",
    titleEn: "Turtle chain",
    titleEs: "Cadena tortuga",
    ...overrides,
  };
}

function makeCandidate(
  overrides: Partial<PromotionArticlesCandidate> = {}
): PromotionArticlesCandidate {
  return {
    productId: 30,
    status: "published",
    titleEn: null,
    titleEs: "Aros perla",
    ...overrides,
  };
}

function setup({
  articles = [makeArticle()],
  candidates = [makeCandidate()],
  locale = "en",
}: {
  articles?: PromotionArticlesItem[];
  candidates?: PromotionArticlesCandidate[];
  locale?: Locale;
} = {}) {
  // Each request stays open until the test lets it end.
  const pending: (() => void)[] = [];
  const hold = async () => {
    await new Promise<void>((resolve) => {
      pending.push(resolve);
    });
  };
  const onAdd = vi.fn(hold);
  const onAddCategory = vi.fn(async (_categoryId: number) => {
    await hold();
    return true;
  });
  const onRemove = vi.fn(hold);
  renderWithI18n(
    <PromotionArticles
      articles={articles}
      candidates={candidates}
      categories={[
        { id: 3, isGroup: true, name: "Bijouterie" },
        { id: 5, isGroup: false, name: "Chains" },
      ]}
      currency="UYU"
      onAdd={onAdd}
      onAddCategory={onAddCategory}
      onRemove={onRemove}
    />,
    { locale }
  );
  const user = userEvent.setup();

  return {
    finish: async () => {
      await act(async () => {
        pending.shift()?.();
        await Promise.resolve();
      });
    },
    onAdd,
    onAddCategory,
    onRemove,
    search: async (text: string) => {
      await user.type(
        screen.getByRole("searchbox", { name: "Find an article to add" }),
        text
      );
    },
    user,
  };
}

describe("PromotionArticles", () => {
  test("lists each article with its price, counted in the heading", () => {
    setup({
      articles: [
        makeArticle(),
        makeArticle({ productId: 21, titleEn: null, titleEs: "Anillo sello" }),
      ],
    });

    const rows = screen.getAllByTestId("promotion-article");
    expect(rows.map((row) => row.textContent)).toEqual([
      // A price's sign and figure never break apart: a no-break space.
      "Turtle chainUYU\u00A0250",
      "Anillo selloUYU\u00A0250",
    ]);
    expect(screen.getByTestId("promotion-articles-count")).toHaveTextContent(
      "2"
    );
  });

  test("says a draft, a sold-out article and one with no price", () => {
    setup({
      articles: [
        makeArticle({ isAvailable: false, priceAmount: null, status: "draft" }),
      ],
    });

    expect(screen.getByTestId("promotion-article")).toHaveTextContent(
      "Turtle chainNo priceDraftSold out"
    );
  });

  test("points out an article whose price is not the one most have, and says the combo still costs the same", () => {
    setup({
      articles: [
        makeArticle({ productId: 20 }),
        makeArticle({ productId: 21, titleEs: "Anillo" }),
        makeArticle({ priceAmount: 30_000, productId: 22, titleEn: "Ring" }),
      ],
    });

    const marked = screen.getAllByTestId("promotion-article-other-price");
    expect(marked).toHaveLength(1);
    expect(marked[0]?.closest("li")).toHaveTextContent("Ring");
    expect(
      screen.getByText(
        "Some articles have a different price. The combo costs the same however they are mixed."
      )
    ).toBeVisible();
  });

  test("with no price more common than another, points out none", () => {
    setup({
      articles: [
        makeArticle(),
        makeArticle({ priceAmount: 30_000, productId: 21 }),
      ],
    });

    expect(
      screen.queryByTestId("promotion-article-other-price")
    ).not.toBeInTheDocument();
  });

  test("an empty promotion says so", () => {
    setup({ articles: [] });

    expect(screen.getByText("No articles yet.")).toBeVisible();
  });

  test("takes an article out by its named button, which waits while it goes", async () => {
    const { finish, onRemove, user } = setup();
    const remove = screen.getByRole("button", {
      name: "Take out of the promotion: Turtle chain",
    });

    await user.click(remove);

    expect(onRemove).toHaveBeenCalledExactlyOnceWith(makeArticle());
    expect(remove).toBeDisabled();
    await finish();
    expect(remove).toBeEnabled();
  });

  test.each([
    ["the Spanish title, whatever the case", "PERLA", ["Add: Aros perla"]],
    ["the English title alone", "pearl", ["Add: Pearl ring"]],
    ["a title's accents left out", "corazon", ["Add: Collar corazón"]],
  ])("finds the store's other articles by %s", async (_case, query, found) => {
    const { search } = setup({
      candidates: [
        makeCandidate(),
        // Its Spanish title holds no "pearl": only its English one does.
        makeCandidate({
          productId: 31,
          titleEn: "Pearl ring",
          titleEs: "Anillo",
        }),
        makeCandidate({ productId: 32, titleEs: "Collar corazón" }),
      ],
    });

    await search(query);
    expect(
      within(screen.getByTestId("promotion-search-results"))
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label"))
    ).toEqual(found);
  });

  test("adds one it found, which waits while it travels", async () => {
    const { finish, onAdd, search, user } = setup();

    await search("aros");
    const add = screen.getByRole("button", { name: "Add: Aros perla" });
    await user.click(add);

    expect(onAdd).toHaveBeenCalledExactlyOnceWith(makeCandidate());
    expect(add).toBeDisabled();
    await finish();
    expect(add).toBeEnabled();
  });

  test("says a draft among the matches, and when nothing matches", async () => {
    const { search, user } = setup({
      candidates: [makeCandidate({ status: "draft" })],
    });

    await search("aros");
    expect(screen.getByTestId("promotion-search-results")).toHaveTextContent(
      "Aros perlaDraft"
    );
    await user.clear(
      screen.getByRole("searchbox", { name: "Find an article to add" })
    );
    await search("collar");
    expect(
      screen.getByText("No article outside the promotion has that name.")
    ).toBeVisible();
  });

  test.each([
    [8, false],
    [9, true],
  ])(
    "with %i matches shows the first eight, in order, and says there are more: %s",
    async (matches, more) => {
      const { search } = setup({
        candidates: Array.from({ length: matches }, (_, index) =>
          makeCandidate({
            productId: 40 + index,
            titleEs: `Aro ${String(index)}`,
          })
        ),
      });

      await search("aro");
      expect(
        within(screen.getByTestId("promotion-search-results"))
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label"))
      ).toEqual(
        Array.from({ length: 8 }, (_, index) => `Add: Aro ${String(index)}`)
      );
      expect(screen.queryByText("Keep typing to see more.") !== null).toBe(
        more
      );
    }
  );

  test("adds every article of the category chosen, a group named as one, then clears the choice", async () => {
    const { finish, onAddCategory, user } = setup();
    const select = screen.getByRole("combobox", {
      name: "Add every article of a category",
    });
    const submit = screen.getByTestId("promotion-add-category");

    expect(submit).toBeDisabled();
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent)
    ).toEqual(["Choose a category", "Bijouterie (group)", "Chains"]);
    await user.selectOptions(select, "3");
    await user.click(submit);

    expect(onAddCategory).toHaveBeenCalledExactlyOnceWith(3);
    expect(submit).toHaveTextContent("Adding…");
    // Shut while it travels: a choice made now would be cleared unsent.
    expect(select).toBeDisabled();
    await finish();
    expect(select).toBeEnabled();
    expect(select).toHaveValue("");
    expect(submit).toHaveTextContent("Add them all");
  });

  test("a category add that failed keeps the category chosen, to send again", async () => {
    const { finish, onAddCategory, user } = setup();
    onAddCategory.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      return false;
    });
    const select = screen.getByRole("combobox", {
      name: "Add every article of a category",
    });

    await user.selectOptions(select, "5");
    await user.click(screen.getByTestId("promotion-add-category"));
    await finish();

    await waitFor(() => {
      expect(select).toBeEnabled();
    });
    expect(select).toHaveValue("5");
    expect(screen.getByTestId("promotion-add-category")).toBeEnabled();
  });

  test("a request that fails anyway is reported, and its control comes back", async () => {
    const { onRemove, user } = setup();
    onRemove.mockRejectedValueOnce(new Error("network down"));
    const remove = screen.getByRole("button", {
      name: "Take out of the promotion: Turtle chain",
    });

    await user.click(remove);

    await waitFor(() => {
      expect(remove).toBeEnabled();
    });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      new Error("network down"),
      { action: "Promotions.change_articles" }
    );
  });

  test("in Spanish, the words and prices are the Spanish ones", () => {
    setup({ locale: "es" });

    expect(screen.getByTestId("promotion-article")).toHaveTextContent(
      "Cadena tortuga$ 250"
    );
    expect(
      screen.getByRole("button", {
        name: "Sacar de la promo: Cadena tortuga",
      })
    ).toBeVisible();
  });
});
