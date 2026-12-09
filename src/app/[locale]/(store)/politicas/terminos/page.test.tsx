import { expect, test, vi } from "vitest";

import TermsPage, { generateMetadata, instant } from "./page";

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

test("`/politicas/terminos` is the terms policy's page, for the language it was asked in", async () => {
  const params = makeParams();

  await expect(TermsPage({ params })).resolves.toBe("view of terms");
  expect(PolicyPageView).toHaveBeenCalledExactlyOnceWith({
    params,
    policy: "terms",
  });
});

test("its metadata is the terms policy's", async () => {
  const params = makeParams();

  await expect(generateMetadata({ params })).resolves.toEqual({
    title: "metadata of terms",
  });
  expect(policyMetadata).toHaveBeenCalledExactlyOnceWith("terms", params);
});

test("waits for the store on purpose, and says so to Next's instant-navigation check", () => {
  expect(instant).toBe(false);
});
