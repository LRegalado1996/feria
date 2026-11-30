import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { CART_ITEMS_MAX } from "@/lib/schemas/cart";
import { createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import {
  type PromotionSuggestion,
  usePromotionSuggestions,
} from "./use-promotion-suggestions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

function makeSuggestion(promotionId: number): PromotionSuggestion {
  return {
    articles: [
      {
        categorySlug: null,
        cover: null,
        currencyCode: "UYU",
        id: 21,
        isAvailable: true,
        lang: "es",
        priceAmount: 25_000,
        promotion: null,
        slug: "anillo-perla",
        title: "Anillo perla",
      },
    ],
    promotionId,
  };
}

/** A cart of `count` different articles. */
function cartOf(count: number) {
  return Array.from({ length: count }, (_, index) => 100 + index);
}

function setup({
  cartIds = [4, 5],
  promotionIds = [8],
}: { cartIds?: number[]; promotionIds?: number[] } = {}) {
  const cartSuggestions = vi.fn(async (input: unknown) => {
    const asked =
      typeof input === "object" && input !== null && "promotionIds" in input
        ? input.promotionIds
        : [];

    return await Promise.resolve(
      Array.isArray(asked)
        ? asked.map((id: unknown) => makeSuggestion(Number(id)))
        : []
    );
  });
  server.use(createOrpcHandler("catalog.cartSuggestions", cartSuggestions));
  const view = renderHook(
    (asked: { cartIds: number[]; promotionIds: number[] }) =>
      usePromotionSuggestions({ ...asked, locale: "es" }),
    {
      initialProps: { cartIds, promotionIds },
      wrapper: createQueryWrapper(),
    }
  );

  return {
    /** The same hook asked again, as the cart changed under it. */
    ask: (asked: { cartIds: number[]; promotionIds: number[] }) => {
      view.rerender(asked);
    },
    cartSuggestions,
    result: view.result,
  };
}

describe("usePromotionSuggestions", () => {
  test("asks for what completes the promotions the cart is short of, beside the cart, in the page's language", async () => {
    const { cartSuggestions, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual([makeSuggestion(8)]);
    });
    expect(cartSuggestions).toHaveBeenCalledExactlyOnceWith({
      cartIds: [4, 5],
      locale: "es",
      promotionIds: [8],
    });
  });

  test("asks for the first five promotions at most, the most one ask takes", async () => {
    const { cartSuggestions, result } = setup({
      promotionIds: [3, 4, 5, 6, 7, 8],
    });

    await waitFor(() => {
      expect(result.current.data).toEqual(
        [3, 4, 5, 6, 7].map((id) => makeSuggestion(id))
      );
    });
    expect(cartSuggestions).toHaveBeenCalledExactlyOnceWith({
      cartIds: [4, 5],
      locale: "es",
      promotionIds: [3, 4, 5, 6, 7],
    });
  });

  test("keeps the last answer while the next cart's is read, then shows the new one", async () => {
    const { ask, cartSuggestions, result } = setup();
    await waitFor(() => {
      expect(result.current.data).toEqual([makeSuggestion(8)]);
    });

    ask({ cartIds: [4, 5, 21], promotionIds: [9] });

    // The rows stay under the shopper's finger meanwhile.
    expect(result.current.data).toEqual([makeSuggestion(8)]);
    expect(result.current.isPlaceholderData).toBe(true);
    await waitFor(() => {
      expect(result.current.data).toEqual([makeSuggestion(9)]);
    });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(cartSuggestions).toHaveBeenLastCalledWith({
      cartIds: [4, 5, 21],
      locale: "es",
      promotionIds: [9],
    });
  });

  test.each([
    [CART_ITEMS_MAX - 1, [makeSuggestion(8)], 1],
    [CART_ITEMS_MAX, undefined, 0],
  ])(
    "a cart of %i different articles shows %j, after %i asks: a full one takes no new article",
    async (count, shown, asks) => {
      const { cartSuggestions, result } = setup({ cartIds: cartOf(count) });

      await waitFor(() => {
        expect(result.current.fetchStatus).toBe("idle");
      });
      expect(result.current.data).toEqual(shown);
      expect(cartSuggestions).toHaveBeenCalledTimes(asks);
    }
  );

  test("once the cart is full, keeps no row from before", async () => {
    const { ask, result } = setup({ cartIds: cartOf(CART_ITEMS_MAX - 1) });
    await waitFor(() => {
      expect(result.current.data).toEqual([makeSuggestion(8)]);
    });

    ask({ cartIds: cartOf(CART_ITEMS_MAX), promotionIds: [8] });

    expect(result.current.data).toBeUndefined();
  });

  test.each([
    ["no promotion is short", { promotionIds: [] }],
    ["the cart is empty", { cartIds: [] }],
  ])("asks nothing while %s", async (_case, options) => {
    const { cartSuggestions, result } = setup(options);

    // The hook settles idle: a disabled query never fetches.
    await waitFor(() => {
      expect(result.current.fetchStatus).toBe("idle");
    });
    expect(result.current.data).toBeUndefined();
    expect(cartSuggestions).not.toHaveBeenCalled();
  });
});
