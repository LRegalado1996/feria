import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { useArticlePromotions } from "./use-article-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const ANSWER = [{ id: 31, included: true, nameEs: "Combo" }];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const read = vi.fn((_input: unknown) => ANSWER);
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.forArticle", {
          code: "UNAUTHORIZED",
          message: "Unauthorized",
          status: 401,
        })
      : createOrpcHandler("promotion.forArticle", read)
  );
  const wrapper = createQueryWrapper();
  const { result } = renderHook(() => useArticlePromotions(9), { wrapper });

  return { queryClient: wrapper.queryClient, read, result };
}

describe("useArticlePromotions", () => {
  test("reads the article's promotions by its id, cached under the key the promotion writes drop", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith({ productId: 9 });
    expect(
      queryClient
        .getQueriesData({
          queryKey: orpc.promotion.forArticle.key({ input: { productId: 9 } }),
        })
        .map(([, data]) => data)
    ).toEqual([ANSWER]);
  });

  test("fails with the server's code, never an empty answer", async () => {
    const { result } = setup({ fails: true });

    await waitFor(() => {
      expect(result.current.error).toMatchObject({
        code: "UNAUTHORIZED",
        message: "Unauthorized",
      });
    });
    expect(result.current.data).toBeUndefined();
  });
});
