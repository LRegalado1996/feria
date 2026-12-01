import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { useCollection } from "./use-collection";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const ANSWER = { catalog: [], id: 31, nameEs: "Ojo turco", productIds: [] };

function setup({ fails = false }: { fails?: boolean } = {}) {
  const read = vi.fn((_input: unknown) => ANSWER);
  server.use(
    fails
      ? createOrpcErrorHandler("collection.get", {
          code: "NOT_FOUND",
          message: "List not found",
          status: 404,
        })
      : createOrpcHandler("collection.get", read)
  );
  const wrapper = createQueryWrapper();
  const { result } = renderHook(() => useCollection(31), { wrapper });

  return { queryClient: wrapper.queryClient, read, result };
}

describe("useCollection", () => {
  test("reads the list by its id, cached under the key its writes drop", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith({ id: 31 });
    expect(
      queryClient
        .getQueriesData({
          queryKey: orpc.collection.get.key({ input: { id: 31 } }),
        })
        .map(([, data]) => data)
    ).toEqual([ANSWER]);
  });

  test("fails with the server's code, never an empty answer", async () => {
    const { result } = setup({ fails: true });

    await waitFor(() => {
      expect(result.current.error).toMatchObject({
        code: "NOT_FOUND",
        message: "List not found",
      });
    });
    expect(result.current.data).toBeUndefined();
  });
});
