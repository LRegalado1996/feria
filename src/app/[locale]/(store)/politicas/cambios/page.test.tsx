import { expect, test, vi } from "vitest";

import ExchangesPolicyPage, { generateMetadata, instant } from "./page";

const { PolicyPageView, policyMetadata } = vi.hoisted(() => ({
  PolicyPageView: vi.fn<(props: { policy: string }) => Promise<string>>(
    async ({ policy }) => await Promise.resolve(`view of ${policy}`)
  ),
  policyMetadata: vi.fn<(policy: string) => Promise<{ title: string }>>(
    async (policy) => await Promise.resolve({ title: `metadata of ${policy}` })
  ),
}));

// The shared page has its own tests (`policy-page.test.tsx`); here it
// records which policy the route asked for.
vi.mock("../policy-page", () => ({ PolicyPageView, policyMetadata }));

async function makeParams() {
  return await Promise.resolve({ locale: "es" });
}

test("`/politicas/cambios` is the exchanges policy's page, for the language it was asked in", async () => {
  const params = makeParams();

  await expect(ExchangesPolicyPage({ params })).resolves.toBe(
    "view of exchanges"
  );
  expect(PolicyPageView).toHaveBeenCalledExactlyOnceWith({
    params,
    policy: "exchanges",
  });
});

test("its metadata is the exchanges policy's", async () => {
  const params = makeParams();

  await expect(generateMetadata({ params })).resolves.toEqual({
    title: "metadata of exchanges",
  });
  expect(policyMetadata).toHaveBeenCalledExactlyOnceWith("exchanges", params);
});

test("waits for the store on purpose, and says so to Next's instant-navigation check", () => {
  expect(instant).toBe(false);
});
