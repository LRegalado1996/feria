import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import { orpc } from "@/lib/orpc/client";
import { createQueryClient } from "@/lib/orpc/query-client";
import { createOrpcHandler, server } from "@/test/msw";

import { useCollection } from "./use-collection";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const ANSWER = { catalog: [], id: 31, nameEs: "Ojo turco", productIds: [] };

const REFUSALS = {
  FAILED: {
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
    status: 500,
  },
  GONE: { code: "NOT_FOUND", message: "List not found", status: 404 },
} as const;

/**
 * The hook on the client the app runs, with its retries and its report of a
 * failed read, but no wait between tries.
 */
function setup() {
  const queryClient = createQueryClient();
  const { queries } = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ queries: { ...queries, retryDelay: 0 } });
  const read = vi.fn((_input: unknown) => ANSWER);
  const refused = vi.fn<() => void>();
  server.use(createOrpcHandler("collection.get", read));
  const { result } = renderHook(() => useCollection(31), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return {
    queryClient,
    read,
    /** From now on the server refuses the read, each time counted. */
    refuse: (refusal: keyof typeof REFUSALS) => {
      server.use(
        http.post("*/api/orpc/collection/get", () => {
          refused();

          return HttpResponse.json(
            { defined: true, ...REFUSALS[refusal] },
            { status: REFUSALS[refusal].status }
          );
        })
      );
    },
    refused,
    result,
    /** Back in the tab a while later, what it shows grown old. */
    returnToTab: async () => {
      await queryClient.invalidateQueries({ refetchType: "none" });
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
    },
  };
}

afterEach(() => {
  focusManager.setFocused(undefined);
});

describe("useCollection", () => {
  test("reads the list by its id, cached under the key its writes look for", async () => {
    const { queryClient, read, result } = setup();

    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith({ id: 31 });
    expect(
      queryClient.getQueryData(
        orpc.collection.get.queryKey({ input: { id: 31 } })
      )
    ).toEqual(ANSWER);
  });

  test("back in a tab whose list was deleted elsewhere, asks once, keeps what it held, reports nothing and asks no more", async () => {
    const { refuse, refused, result, returnToTab } = setup();
    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    refuse("GONE");

    await returnToTab();

    await waitFor(() => {
      expect(result.current.error).toMatchObject({
        code: "NOT_FOUND",
        message: "List not found",
      });
    });
    expect(result.current.data).toEqual(ANSWER);

    await returnToTab();
    // Long enough for a second ask to have gone out, were there one.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });

    expect(refused).toHaveBeenCalledOnce();
    expect(reportError).not.toHaveBeenCalled();
  });

  test("any other failure is tried three times more, then reported", async () => {
    const { refuse, refused, result, returnToTab } = setup();
    await waitFor(() => {
      expect(result.current.data).toEqual(ANSWER);
    });
    refuse("FAILED");

    await returnToTab();

    await waitFor(() => {
      expect(result.current.error).toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
      });
    });
    expect(refused).toHaveBeenCalledTimes(4);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR" }),
      { action: "Query.failed" }
    );
  });
});
