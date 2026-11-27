import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { promotionsKey } from "./use-promotions";
import { useSetArticlePromotions } from "./use-set-article-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = { productId: 9, promotionIds: [31] };

// Every promotion screen: the list, each editor and each article's list.
const REREAD = [
  [{ queryKey: promotionsKey() }],
  [{ queryKey: orpc.promotion.get.key() }],
  [{ queryKey: orpc.promotion.forArticle.key() }],
];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const write = vi.fn((_input: unknown) => ({
    productId: 9,
    promotionIds: [31],
  }));
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.setForArticle", {
          code: "NOT_FOUND",
          message: "Promotion not found",
          status: 404,
        })
      : createOrpcHandler("promotion.setForArticle", write)
  );
  const wrapper = createQueryWrapper();
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useSetArticlePromotions(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);

  return { invalidateQueries, metas, result, write };
}

describe("useSetArticlePromotions", () => {
  test("sets the article's promotions, then reads the promotion screens again", async () => {
    const { invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      productId: 9,
      promotionIds: [31],
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: true });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });
});
