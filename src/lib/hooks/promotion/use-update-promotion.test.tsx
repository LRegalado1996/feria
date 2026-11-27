import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { promotionsKey } from "./use-promotions";
import { useUpdatePromotion } from "./use-update-promotion";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = {
  bundlePriceAmount: 60_000,
  bundleQuantity: 3,
  coverAltEn: null,
  coverAltEs: null,
  descriptionEn: null,
  descriptionEs: null,
  endsOn: null,
  id: 31,
  isActive: true,
  nameEn: null,
  nameEs: "Combo",
  slug: "combo",
  startsOn: null,
  termsEn: null,
  termsEs: null,
};

// Every promotion screen: the list, each editor and each article's list.
const REREAD = [
  [{ queryKey: promotionsKey() }],
  [{ queryKey: orpc.promotion.get.key() }],
  [{ queryKey: orpc.promotion.forArticle.key() }],
];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const write = vi.fn((_input: unknown) => ({ id: 31, slug: "combo" }));
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.update", {
          code: "CONFLICT",
          message: "Another promotion has that address",
          status: 409,
        })
      : createOrpcHandler("promotion.update", write)
  );
  const wrapper = createQueryWrapper();
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useUpdatePromotion(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);

  return { invalidateQueries, metas, result, write };
}

describe("useUpdatePromotion", () => {
  test("saves the edit, then reads the promotion screens again", async () => {
    const { invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      id: 31,
      slug: "combo",
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: true });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Another promotion has that address",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });
});
