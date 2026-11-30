import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { usePromotion } from "./use-promotion";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const ANSWER = { articles: [], id: 31, nameEs: "Combo" };

function setup({ fails = false }: { fails?: boolean } = {}) {
  const read = vi.fn((_input: unknown) => ANSWER);
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.get", {
          code: "UNAUTHORIZED",
          message: "Unauthorized",
          status: 401,
        })
      : createOrpcHandler("promotion.get", read)
  );
  const wrapper = createQueryWrapper();
  const { result } = renderHook(() => usePromotion(31), { wrapper });

  return { queryClient: wrapper.queryClient, read, result };
}

describe("usePromotion", () => {
  test("reads the promotion by its id, cached under the key its writes drop", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith({ id: 31 });
    expect(
      queryClient
        .getQueriesData({
          queryKey: orpc.promotion.get.key({ input: { id: 31 } }),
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
