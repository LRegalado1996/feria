import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import type { CartNudge, PromotionSuggestion } from "@/lib/hooks/cart";
import type { Locale } from "@/lib/i18n/config";
import { CART_ITEMS_MAX } from "@/lib/schemas/cart";
import { renderWithI18n } from "@/test/i18n";
import { createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { StorePromotionSuggestions } from "./store-promotion-suggestions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const KEY = "feria:cart";
const MARK = "⁠";
// Intl separates a currency from its amount with a no-break space.
const NBSP = "\u00A0";

function makePromotion(id: number): CartNudge["promotion"] {
  return {
    bundlePriceAmount: 60_000,
    bundleQuantity: 3,
    id,
    name: "Armá tu combo",
    slug: "combo",
  };
}

function makeArticle(
  id: number,
  overrides: Partial<PromotionSuggestion["articles"][number]> = {}
): PromotionSuggestion["articles"][number] {
  return {
    categorySlug: "anillos",
    cover: {
      alt: `Foto ${String(id)}`,
      height: 600,
      url: `/a-${String(id)}.jpg`,
      width: 600,
    },
    currencyCode: "UYU",
    id,
    isAvailable: true,
    lang: "es",
    priceAmount: 25_000,
    promotion: null,
    slug: `articulo-${String(id)}`,
    title: `Artículo ${String(id)}`,
    ...overrides,
  };
}

/** A cart already holding its `CART_ITEMS_MAX` different articles. */
function makeFullCart() {
  return Array.from({ length: CART_ITEMS_MAX }, (_, index) => ({
    productId: 100 + index,
    quantity: 1,
  }));
}

function setup({
  answer = [{ articles: [makeArticle(21), makeArticle(22)], promotionId: 8 }],
  cart = [{ productId: 4, quantity: 2 }],
  locale = "en",
  nudges = [{ bundles: 1, promotion: makePromotion(8) }],
  stored = cart,
}: {
  answer?: PromotionSuggestion[];
  cart?: { productId: number; quantity: number }[];
  locale?: Locale;
  nudges?: CartNudge[];
  /** What the browser holds, when another tab wrote since the panel read. */
  stored?: { productId: number; quantity: number }[];
} = {}) {
  localStorage.setItem(KEY, JSON.stringify(stored));
  const cartSuggestions = vi.fn(
    async (_input: unknown) => await Promise.resolve(answer)
  );
  server.use(createOrpcHandler("catalog.cartSuggestions", cartSuggestions));
  const user = userEvent.setup();
  const wrapper = createQueryWrapper();
  const view = (shown: { cartIds: number[]; nudges: CartNudge[] }) => (
    <StorePromotionSuggestions
      cartIds={shown.cartIds}
      className="custom"
      currency="UYU"
      nudges={shown.nudges}
    />
  );
  const { rerender } = renderWithI18n(
    view({ cartIds: cart.map((item) => item.productId), nudges }),
    { locale, wrapper }
  );

  return {
    cartSuggestions,
    /** Waits until no read is on its way: one asked for would have gone. */
    settled: async () => {
      await waitFor(() => {
        expect(wrapper.queryClient.isFetching()).toBe(0);
      });
    },
    /** Shows the component for another cart, as the panel would. */
    reread: (shown: { cartIds: number[]; nudges: CartNudge[] }) => {
      rerender(view(shown));
    },
    /** The rows' articles, by name, once they arrive. */
    names: async () => {
      await screen.findAllByTestId("store-promotion-suggestion");

      return screen
        .getAllByTestId("store-promotion-suggestion-name")
        .map((name) => name.textContent);
    },
    /** What the polite line under the rows says, without its mark. */
    said: () =>
      screen
        .getByTestId("store-promotion-suggestions-status")
        .textContent?.replaceAll(MARK, ""),
    stored: (): unknown => JSON.parse(localStorage.getItem(KEY) ?? "null"),
    user,
  };
}

describe("StorePromotionSuggestions", () => {
  test("asks for what completes the promotions the cart is short of, beside the cart", async () => {
    const { cartSuggestions, names } = setup();

    await expect(names()).resolves.toEqual(["Artículo 21", "Artículo 22"]);
    expect(cartSuggestions).toHaveBeenCalledExactlyOnceWith({
      cartIds: [4],
      locale: "en",
      promotionIds: [8],
    });
  });

  test.each([
    ["en", `Complete the 3 for UYU${NBSP}600 deal with one of these:`],
    ["es", `Completá la promo 3 x $${NBSP}600 con uno de estos:`],
  ] as const)(
    "in %s, heads a promotion's row with its rule: %j",
    async (locale, heading) => {
      setup({ locale });

      const row = await screen.findByTestId("store-promotion-suggestions");
      expect(within(row).getByRole("heading", { level: 3 }).textContent).toBe(
        heading
      );
      expect(row).toHaveAccessibleName(heading);
    }
  );

  test("shows each article with its photo, its name in its language and its price, as the shop answered", async () => {
    setup();

    const [first, second] = await screen.findAllByTestId(
      "store-promotion-suggestion"
    );
    expect(first).toContainElement(
      screen.getByRole("img", { name: "Foto 21" })
    );
    expect(first).toContainElement(screen.getByText("Artículo 21"));
    expect(screen.getByText("Artículo 21")).toHaveAttribute("lang", "es");
    // Found by its words, whose no-break space the query reads as a space.
    expect(
      screen.getAllByText("UYU 250").map((price) => first?.contains(price))
    ).toEqual([true, false]);
    expect(second).toContainElement(screen.getByText("Artículo 22"));
  });

  test("holds two lines for every name, so a row's prices and buttons line up", async () => {
    const { names } = setup();

    await names();

    for (const name of screen.getAllByTestId(
      "store-promotion-suggestion-name"
    )) {
      expect(name).toHaveClass("line-clamp-2", "min-h-[2lh]");
    }
  });

  test("an article with no photo shows the tile's placeholder", async () => {
    setup({
      answer: [
        { articles: [makeArticle(21, { cover: null })], promotionId: 8 },
      ],
    });

    await screen.findAllByTestId("store-promotion-suggestion");
    expect(screen.queryByRole("img")).toBeNull();
  });

  test("adds one unit at the price shown, says so, and keeps focus there as the row leaves", async () => {
    const { reread, said, stored, user } = setup();

    await user.click(
      await screen.findByRole("button", { name: "Add: Artículo 21" })
    );

    expect(stored()).toEqual([
      { productId: 4, quantity: 2 },
      { productId: 21, quantity: 1, seenPriceAmount: 25_000 },
    ]);
    expect(said()).toBe("You added Artículo 21 to your cart.");
    const status = screen.getByTestId("store-promotion-suggestions-status");
    expect(status).toHaveFocus();
    // Focus that lands here shows where it is.
    expect(status).toHaveClass(
      "focus-visible:outline-3",
      "focus-visible:outline-store-foreground"
    );

    // The combo is complete: the cart is short of nothing, and the row goes.
    reread({ cartIds: [4, 21], nudges: [] });

    expect(screen.queryByTestId("store-promotion-suggestions")).toBeNull();
    expect(status).toHaveFocus();
    expect(said()).toBe("You added Artículo 21 to your cart.");
  });

  test("says why adding could not happen, and leaves focus on the button", async () => {
    // Another tab filled the cart since the panel read it.
    const full = makeFullCart();
    const { said, stored, user } = setup({ stored: full });

    const button = await screen.findByRole("button", {
      name: "Add: Artículo 21",
    });
    await user.click(button);

    expect(stored()).toEqual(full);
    expect(said()).toBe(
      "The cart already holds 20 different articles, the most it takes."
    );
    expect(button).toHaveFocus();
  });

  test("never offers an article the cart already holds, even in an answer about an older cart", async () => {
    const { names } = setup({
      answer: [{ articles: [makeArticle(4), makeArticle(21)], promotionId: 8 }],
    });

    await expect(names()).resolves.toEqual(["Artículo 21"]);
  });

  test("shows a row per promotion it is asked for, and none for one with nothing to offer or one it did not ask for", async () => {
    setup({
      answer: [
        { articles: [makeArticle(21)], promotionId: 8 },
        { articles: [], promotionId: 9 },
        { articles: [makeArticle(30)], promotionId: 10 },
      ],
      nudges: [
        { bundles: 1, promotion: makePromotion(8) },
        // Another rule, so its row would read apart from 8's.
        {
          bundles: 1,
          promotion: {
            ...makePromotion(9),
            bundlePriceAmount: 45_000,
            bundleQuantity: 2,
          },
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getAllByTestId("store-promotion-suggestions")).toHaveLength(
        1
      );
    });
    const [row] = screen.getAllByTestId("store-promotion-suggestions");
    // The one row is promotion 8's, with its article.
    expect(
      within(row ?? document.body).getByRole("heading", { level: 3 })
        .textContent
    ).toBe(`Complete the 3 for UYU${NBSP}600 deal with one of these:`);
    expect(row).toContainElement(screen.getByText("Artículo 21"));
    expect(screen.queryByText("Artículo 30")).toBeNull();
  });

  test("a cart already at the most different articles it takes offers no row, and asks nothing", async () => {
    const { cartSuggestions, settled } = setup({ cart: makeFullCart() });

    await settled();

    expect(screen.queryByTestId("store-promotion-suggestions")).toBeNull();
    expect(cartSuggestions).not.toHaveBeenCalled();
  });

  test("with no promotion short, asks nothing and shows only its empty polite line", async () => {
    const { cartSuggestions, settled } = setup({ nudges: [] });

    await settled();

    expect(screen.queryByTestId("store-promotion-suggestions")).toBeNull();
    expect(cartSuggestions).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("store-promotion-suggestions-status")
    ).toHaveAttribute("aria-live", "polite");
  });
});
