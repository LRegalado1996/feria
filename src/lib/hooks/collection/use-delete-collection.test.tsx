import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { isCollectionGone } from "@/lib/schemas/collection";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { collectionsKey } from "./use-collections";
import { useDeleteCollection } from "./use-delete-collection";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = { id: 31 };

// Every list screen: the lists and each list's editor.
const REREAD = [
  [{ queryKey: collectionsKey() }],
  [{ queryKey: orpc.collection.get.key() }],
];

/** An editor's read of list `id`, as the cache keeps it. */
function editorKey(id: number) {
  return orpc.collection.get.queryKey({ input: { id } });
}

const FAILURES = {
  NOT_FOUND: { code: "NOT_FOUND", message: "List not found", status: 404 },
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
      ? createOrpcErrorHandler("collection.delete", FAILURES[fails])
      : createOrpcHandler("collection.delete", write)
  );
  const wrapper = createQueryWrapper();
  // The deleted list's editor and another's, both in the cache.
  for (const id of [31, 32]) {
    wrapper.queryClient
      .getQueryCache()
      .build(wrapper.queryClient, { queryKey: editorKey(id) });
  }
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useDeleteCollection(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);
  /** The lists whose own screens were told they are gone. */
  const gone = () =>
    [31, 32].filter((id) =>
      isCollectionGone(wrapper.queryClient.getQueryState(editorKey(id))?.error)
    );

  return { gone, invalidateQueries, metas, result, write };
}

describe("useDeleteCollection", () => {
  test("deletes the list, tells its own screen and reads the list screens again", async () => {
    const { gone, invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      id: 31,
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(gone()).toEqual([31]);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: "NOT_FOUND" });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "List not found",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });

  test.each([
    ["one another tab deleted is told to its screen too", "NOT_FOUND", [31]],
    [
      "one that failed otherwise is not: it is still there",
      "INTERNAL_SERVER_ERROR",
      [],
    ],
  ] as const)("a delete refused: %s", async (_case, fails, told) => {
    const { gone, result } = setup({ fails });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: fails,
    });

    expect(gone()).toEqual(told);
  });
});
