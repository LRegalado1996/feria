import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { useAddPromotionCategory } from "./use-add-promotion-category";
import { promotionsKey } from "./use-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = { categoryId: 5, id: 31 };

// Every promotion screen: the list, each editor and each article's list.
const REREAD = [
  [{ queryKey: promotionsKey() }],
  [{ queryKey: orpc.promotion.get.key() }],
  [{ queryKey: orpc.promotion.forArticle.key() }],
];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const write = vi.fn((_input: unknown) => ({ added: 12 }));
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.addCategory", {
          code: "NOT_FOUND",
          message: "Category not found",
          status: 404,
        })
      : createOrpcHandler("promotion.addCategory", write)
  );
  const wrapper = createQueryWrapper();
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useAddPromotionCategory(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);

  return { invalidateQueries, metas, result, write };
}

describe("useAddPromotionCategory", () => {
  test("adds the category's articles, then reads the promotion screens again", async () => {
    const { invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      added: 12,
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: true });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Category not found",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });
});
