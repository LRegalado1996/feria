import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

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
  const { result } = renderHook(
    () => usePromotionSuggestions({ cartIds, locale: "es", promotionIds }),
    { wrapper: createQueryWrapper() }
  );

  return { cartSuggestions, result };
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
