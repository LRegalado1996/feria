import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { useDeletePromotion } from "./use-delete-promotion";
import { promotionsKey } from "./use-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = { id: 31 };

// Every promotion screen: the list, each editor and each article's list.
const REREAD = [
  [{ queryKey: promotionsKey() }],
  [{ queryKey: orpc.promotion.get.key() }],
  [{ queryKey: orpc.promotion.forArticle.key() }],
];

/** An editor's read of promotion `id`, as the cache keeps it. */
function editorKey(id: number) {
  return orpc.promotion.get.queryKey({ input: { id } });
}

const FAILURES = {
  NOT_FOUND: { code: "NOT_FOUND", message: "Promotion not found", status: 404 },
  INTERNAL_SERVER_ERROR: {
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
    status: 500,
  },
} as const;

function setup({ fails }: { fails?: keyof typeof FAILURES } = {}) {
  const write = vi.fn((_input: unknown) => ({ id: 31 }));
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.delete", FAILURES[fails])
      : createOrpcHandler("promotion.delete", write)
  );
  const wrapper = createQueryWrapper();
  // The deleted promotion's editor and another's, both in the cache.
  for (const id of [31, 32]) {
    wrapper.queryClient
      .getQueryCache()
      .build(wrapper.queryClient, { queryKey: editorKey(id) });
  }
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useDeletePromotion(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);
  const kept = () =>
    [31, 32].filter(
      (id) => wrapper.queryClient.getQueryState(editorKey(id)) !== undefined
    );

  return { invalidateQueries, kept, metas, result, write };
}

describe("useDeletePromotion", () => {
  test("deletes the promotion, drops its own read and reads the promotion screens again", async () => {
    const { invalidateQueries, kept, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      id: 31,
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    // Read again, it would only be refused while its editor waits.
    expect(kept()).toEqual([32]);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: "NOT_FOUND" });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Promotion not found",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });

  test.each([
    ["one another tab deleted drops its read too", "NOT_FOUND", [32]],
    [
      "one that failed otherwise keeps it: it is still there",
      "INTERNAL_SERVER_ERROR",
      [31, 32],
    ],
  ] as const)("a delete refused: %s", async (_case, fails, left) => {
    const { kept, result } = setup({ fails });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: fails,
    });

    expect(kept()).toEqual(left);
  });
});
