import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { orpc } from "@/lib/orpc/client";
import { createOrpcErrorHandler, createOrpcHandler, server } from "@/test/msw";
import { createQueryWrapper } from "@/test/setup-helpers";

import { collectionsKey } from "./use-collections";
import { useCreateCollection } from "./use-create-collection";

vi.mock("@/lib/orpc/client", async () => {
  const { orpcClientMock } = await import("@/test/mocks/orpc-client");
  return orpcClientMock;
});

const INPUT = { nameEn: null, nameEs: "Ojo turco" };

// Every list screen: the lists and each list's editor.
const REREAD = [
  [{ queryKey: collectionsKey() }],
  [{ queryKey: orpc.collection.get.key() }],
];

function setup({ fails = false }: { fails?: boolean } = {}) {
  const write = vi.fn((_input: unknown) => ({ id: 31, slug: "ojo-turco" }));
  server.use(
    fails
      ? createOrpcErrorHandler("collection.create", {
          code: "BAD_REQUEST",
          message: "Input validation failed",
          status: 400,
        })
      : createOrpcHandler("collection.create", write)
  );
  const wrapper = createQueryWrapper();
  const invalidateQueries = vi.spyOn(wrapper.queryClient, "invalidateQueries");
  const { result } = renderHook(() => useCreateCollection(), { wrapper });
  const metas = () =>
    wrapper.queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.meta);

  return { invalidateQueries, metas, result, write };
}

describe("useCreateCollection", () => {
  test("creates the list, then reads the list screens again", async () => {
    const { invalidateQueries, result, write } = setup();

    await expect(result.current.mutateAsync(INPUT)).resolves.toEqual({
      id: 31,
      slug: "ojo-turco",
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(INPUT);
    expect(invalidateQueries.mock.calls).toEqual(REREAD);
  });

  test("a refusal reads nothing again, and leaves the report to the screen", async () => {
    const { invalidateQueries, metas, result } = setup({ fails: true });

    await expect(result.current.mutateAsync(INPUT)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Input validation failed",
    });

    expect(invalidateQueries).not.toHaveBeenCalled();
    expect(metas()).toEqual([{ suppressGlobalErrorReport: true }]);
  });
});
