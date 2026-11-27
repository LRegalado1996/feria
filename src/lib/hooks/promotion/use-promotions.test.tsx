import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { promotionsKey, usePromotions } from "./use-promotions";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const ANSWER = [{ id: 31, nameEs: "Combo", productCount: 3 }];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const read = vi.fn((_input: unknown) => ANSWER);
  server.use(
    fails
      ? createOrpcErrorHandler("promotion.list", {
          code: "UNAUTHORIZED",
          message: "Unauthorized",
          status: 401,
        })
      : createOrpcHandler("promotion.list", read)
  );
  const wrapper = createQueryWrapper();
  const { result } = renderHook(() => usePromotions(), { wrapper });

  return { queryClient: wrapper.queryClient, read, result };
}

describe("usePromotions", () => {
  test("reads the store's promotions, cached under the key the promotion writes drop", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(
      queryClient
        .getQueriesData({ queryKey: promotionsKey() })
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
