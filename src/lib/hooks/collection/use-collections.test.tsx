import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import {
  collectionsKey,
  invalidateCollections,
  markCollectionGone,
  useCollections,
} from "./use-collections";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const ANSWER = [
  {
    id: 31,
    isPublished: true,
    nameEn: "Evil eye",
    nameEs: "Ojo turco",
    position: 0,
    productCount: 3,
    slug: "ojo-turco",
  },
];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const read = vi.fn((_input: unknown) => ANSWER);
  server.use(
    fails
      ? createOrpcErrorHandler("collection.list", {
          code: "UNAUTHORIZED",
          message: "Unauthorized",
          status: 401,
        })
      : createOrpcHandler("collection.list", read)
  );
  const wrapper = createQueryWrapper();
  const { result } = renderHook(() => useCollections(), { wrapper });

  return { queryClient: wrapper.queryClient, read, result };
}

describe("useCollections", () => {
  test("reads the store's lists, cached under the key the list writes drop", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(queryClient.getQueryData(collectionsKey())).toEqual(ANSWER);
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

describe("invalidateCollections", () => {
  test("reads every list screen again: the lists and each list's editor", async () => {
    const wrapper = createQueryWrapper();
    const invalidateQueries = vi.spyOn(
      wrapper.queryClient,
      "invalidateQueries"
    );

    await invalidateCollections(wrapper.queryClient);

    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: collectionsKey() }],
      [{ queryKey: orpc.collection.get.key() }],
    ]);
  });
});

describe("markCollectionGone", () => {
  function setupEditors() {
    const { queryClient } = createQueryWrapper();
    const stateOf = (id: number) =>
      queryClient.getQueryState(
        orpc.collection.get.queryKey({ input: { id } })
      );
    for (const id of [31, 32]) {
      queryClient
        .getQueryCache()
        .build(queryClient, {
          queryKey: orpc.collection.get.queryKey({ input: { id } }),
        })
        .setState({ data: { id }, status: "success" });
    }

    return { queryClient, stateOf };
  }

  test("ends the list's own read refused, keeping what it last held, and leaves another's", () => {
    const { queryClient, stateOf } = setupEditors();

    markCollectionGone(queryClient, 31);

    expect(stateOf(31)).toMatchObject({
      data: { id: 31 },
      error: { code: "NOT_FOUND", message: "List not found" },
      status: "error",
    });
    expect(stateOf(32)).toMatchObject({
      data: { id: 32 },
      error: null,
      status: "success",
    });
  });

  test("a list whose screen was never opened has no read to end", () => {
    const { queryClient, stateOf } = setupEditors();

    markCollectionGone(queryClient, 33);

    expect(stateOf(33)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(2);
  });
});
