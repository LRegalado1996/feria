import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { reportError } from "@/lib/errors/client";
import { orpc } from "@/lib/orpc/client";
import { createQueryClient } from "@/lib/orpc/query-client";
import { isCollectionGone } from "@/lib/schemas/collection";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { useCollection } from "./use-collection";
import { collectionsKey } from "./use-collections";
import { useUpdateCollection } from "./use-update-collection";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

vi.mock("@/lib/errors/client", () => ({ reportError: vi.fn() }));

const INPUT = {
  coverAltEn: null,
  coverAltEs: null,
  descriptionEn: null,
  descriptionEs: "Para regalar.",
  id: 31,
  isPublished: true,
  nameEn: null,
  nameEs: "Ojo turco",
  productIds: [9, 4],
  seoDescriptionEn: null,
  seoDescriptionEs: null,
  seoTitleEn: null,
  seoTitleEs: null,
  slug: "ojo-turco",
};

// Every list screen: the lists and each list's editor.
const REREAD = [
  [{ queryKey: collectionsKey() }],
  [{ queryKey: orpc.collection.get.key() }],
];

/** An editor's read of list `id`, as the cache keeps it. */
function editorKey(id: number) {
  return orpc.collection.get.queryKey({ input: { id } });
}

const REFUSALS = {
  ARTICLE_GONE: {
    code: "NOT_FOUND",
    message: "Article not found",
    status: 404,
  },
  CONFLICT: {
    code: "CONFLICT",
    message: "Another page, list or category already has that address",
    status: 409,
  },
  LIST_GONE: { code: "NOT_FOUND", message: "List not found", status: 404 },
} as const;

function setup({ fails }: { fails?: keyof typeof REFUSALS } = {}) {
  const write = vi.fn((_input: unknown) => ({ id: 31, slug: "ojo-turco" }));
  server.use(
    fails
      ? createOrpcErrorHandler("collection.update", REFUSALS[fails])
      : createOrpcHandler("collection.update", write)
  );
  const wrapper = createQueryWrapper();
  // The saved list's editor and another's, both in the cache.
  for (const id of [31, 32]) {
    wrapper.queryClient
      .getQueryCache()
      .build(wrapper.queryClient, { queryKey: editorKey(id) });
  }
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useUpdateCollection(), { wrapper });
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

describe("useUpdateCollection", () => {
  test("saves the edit, then reads the list screens again", async () => {
    const { gone, invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      id: 31,
      slug: "ojo-turco",
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(gone()).toEqual([]);
  });

  test("after a refusal reads them again too, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: "CONFLICT" });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Another page, list or category already has that address",
    });

    expect(invalidateQueries.mock.calls).toEqual(REREAD);
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });

  test.each([
    ["the list another tab deleted is told to its screen", "LIST_GONE", [31]],
    [
      "an article another admin deleted says nothing of the list",
      "ARTICLE_GONE",
      [],
    ],
    ["nor does an address another holds", "CONFLICT", []],
  ] as const)("a save refused: %s", async (_case, fails, told) => {
    const { gone, result } = setup({ fails });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: REFUSALS[fails].code,
      message: REFUSALS[fails].message,
    });

    expect(gone()).toEqual(told);
  });
});

describe("useUpdateCollection under the app's own query client (retries on)", () => {
  /**
   * The list's screen as it stands: its read of the list and its save, on
   * the client the app runs (`createQueryClient`, with its retries and its
   * report of a failed read). Once the list is read, another tab deletes
   * it: every later read of it answers NOT_FOUND, each one recorded.
   */
  async function setupGone() {
    const queryClient = createQueryClient();
    const goneReads: unknown[] = [];
    server.use(
      createOrpcHandler("collection.get", () => ({
        id: 31,
        slug: "ojo-turco",
      })),
      createOrpcHandler("collection.list", () => []),
      createOrpcErrorHandler("collection.update", {
        code: "NOT_FOUND",
        message: "List not found",
        status: 404,
      })
    );
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }
    const { result } = renderHook(
      () => ({ read: useCollection(31), save: useUpdateCollection() }),
      { wrapper: Wrapper }
    );
    await waitFor(() => {
      expect(result.current.read.data).toEqual({ id: 31, slug: "ojo-turco" });
    });
    server.use(
      http.post("*/api/orpc/collection/get", async ({ request }) => {
        goneReads.push(await request.json());

        return HttpResponse.json(
          {
            code: "NOT_FOUND",
            defined: true,
            message: "List not found",
            status: 404,
          },
          { status: 404 }
        );
      })
    );

    return { goneReads, result };
  }

  test("a save of a list deleted elsewhere is refused at once: its screen keeps what it held and reads it no more, reported nowhere", async () => {
    const { goneReads, result } = await setupGone();

    // Read again before it answers, the refusal would wait out the read's
    // three retries (1 + 2 + 4 s), past this test's own time limit.
    await expect(result.current.save.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "List not found",
    });
    // Whatever renders the refusal brings, let them land.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    expect(result.current.read.data).toEqual({ id: 31, slug: "ojo-turco" });
    expect(isCollectionGone(result.current.read.error)).toBe(true);
    expect(goneReads).toEqual([]);
    expect(reportError).not.toHaveBeenCalled();
  });
});
