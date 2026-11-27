import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { redirect } from "next/navigation";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import type { AdminShellProps } from "@/app/_components/organisms/admin-shell";
import type { requireAdmin as RequireAdmin } from "@/lib/admin/access";
import { DICTIONARIES, renderWithI18n } from "@/test/i18n";

import PromotionEditorPage from "./page";

interface PromotionEditorParams {
  params: Promise<{ id: string; locale: string }>;
}

const PROMOTION_KEY = ["promotion", "get", 3] as const;
const CATEGORIES_KEY = ["category", "list"] as const;

const { categories, get, getOptions, listOptions, requireAdmin, shellProps } =
  vi.hoisted(() => {
    const getMock = vi.fn(async (): Promise<unknown> => null);
    const categoriesMock = vi.fn(async (): Promise<unknown> => null);

    return {
      categories: categoriesMock,
      get: getMock,
      getOptions: vi.fn((options: { input: { id: number } }) => ({
        queryFn: async () => await getMock(),
        queryKey: ["promotion", "get", options.input.id],
      })),
      listOptions: vi.fn(() => ({
        queryFn: async () => await categoriesMock(),
        queryKey: ["category", "list"],
      })),
      requireAdmin: vi.fn<typeof RequireAdmin>(),
      shellProps: vi.fn<(props: Omit<AdminShellProps, "children">) => void>(),
    };
  });

// `server-only` throws on import outside a React Server Components build.
vi.mock("server-only", () => ({}));

// The session check has its own tests; here it answers with the login, or
// sends the visitor to the sign-in page the way the real one does.
vi.mock("@/lib/admin/access", () => ({ requireAdmin }));

vi.mock("@/lib/orpc/server", async () => {
  const { QueryClient: Client } = await import("@tanstack/react-query");
  return {
    getQueryClient: () => new Client(),
    orpc: {
      category: { list: { queryOptions: listOptions } },
      promotion: { get: { queryOptions: getOptions } },
    },
  };
});

// The shell has its own tests; here it records what the page handed it.
vi.mock("@/app/_components/organisms/admin-shell", () => ({
  AdminShell: ({ children, ...props }: AdminShellProps) => {
    shellProps(props);
    return <div data-testid="admin-shell">{children}</div>;
  },
}));

// The screen has its own tests; here it shows what it found in the cache
// the page hydrated.
vi.mock("@/app/_components/organisms/promotion-editor", () => ({
  PromotionEditor: ({ promotionId }: { promotionId: number }) => {
    const queryClient = useQueryClient();
    return (
      <div data-promotion-id={promotionId} data-testid="promotion-editor">
        {JSON.stringify([
          queryClient.getQueryData([...PROMOTION_KEY]) ?? null,
          queryClient.getQueryData([...CATEGORIES_KEY]) ?? null,
        ])}
      </div>
    );
  },
}));

type Boundary<P> = ReactElement<{
  children: ReactElement<P, (props: P) => Promise<ReactNode>>;
  fallback: ReactNode;
}>;

async function makeParams(locale: string, id: string) {
  return await Promise.resolve({ id, locale });
}

/**
 * The page's boundary for `/admin/promotions/<id>`: its fallback, and what
 * it streams once resolved, with a session or without one.
 */
function setup({
  id = "3",
  locale = "en",
  prefetchFails = false,
  signedIn = true,
}: {
  id?: string;
  locale?: string;
  prefetchFails?: boolean;
  signedIn?: boolean;
} = {}) {
  requireAdmin.mockImplementation(async (returnTo) => {
    if (!signedIn) {
      redirect(`/admin/sign-in?next=${encodeURIComponent(returnTo)}`);
    }

    return await Promise.resolve({
      email: "ada@example.com",
      name: "Ada Admin",
    });
  });
  get.mockImplementation(async () => {
    if (prefetchFails) {
      throw new Error("database unavailable");
    }

    return await Promise.resolve({ id: 3, nameEs: "Combo" });
  });
  categories.mockResolvedValue([{ id: 5, nameEs: "Anillos" }]);
  const page: Boundary<PromotionEditorParams> = PromotionEditorPage({
    params: makeParams(locale, id),
  });
  const inner = page.props.children;

  return {
    fallback: page.props.fallback,
    resolve: async () => await inner.type(inner.props),
    show: async () => {
      render(await inner.type(inner.props), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={new QueryClient()}>
            {children}
          </QueryClientProvider>
        ),
      });
    },
  };
}

describe("PromotionEditorPage", () => {
  test("waits behind the shell's skeleton, without reading the params", () => {
    const { fallback } = setup();

    renderWithI18n(<div>{fallback}</div>);

    expect(screen.getByTestId("admin-shell-skeleton")).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(requireAdmin).not.toHaveBeenCalled();
  });

  test("answers 404 for a language the product does not speak, before any check", async () => {
    const { resolve } = setup({ locale: "fr" });

    await expect(resolve()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(requireAdmin).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  test.each(["abc", "0", "03", "2147483648"])(
    "answers 404 for an id that cannot be one (%s), before any check",
    async (id) => {
      const { resolve } = setup({ id });

      await expect(resolve()).rejects.toMatchObject({
        digest: "NEXT_HTTP_ERROR_FALLBACK;404",
      });
      expect(requireAdmin).not.toHaveBeenCalled();
    }
  );

  test.each([
    ["en", "/en/admin/promotions/3"],
    ["es", "/admin/promotions/3"],
  ] as const)(
    "in %s, checks the session coming back to this promotion, before fetching anything",
    async (locale, returnTo) => {
      const { show } = setup({ locale });

      await show();

      expect(requireAdmin).toHaveBeenCalledExactlyOnceWith(returnTo, locale);
      expect(requireAdmin.mock.invocationCallOrder[0]).toBeLessThan(
        get.mock.invocationCallOrder[0] ?? 0
      );
    }
  );

  test("sends a visitor without a session to the sign-in, fetching nothing", async () => {
    const { resolve } = setup({ locale: "es", signedIn: false });

    await expect(resolve()).rejects.toMatchObject({
      digest:
        "NEXT_REDIRECT;replace;/admin/sign-in?next=%2Fadmin%2Fpromotions%2F3;307;",
    });
    expect(get).not.toHaveBeenCalled();
    expect(shellProps).not.toHaveBeenCalled();
  });

  test.each(["en", "es"] as const)(
    "in %s, opens the promotions section with the promotion and the categories already fetched",
    async (locale) => {
      const { show } = setup({ locale });

      await show();

      expect(shellProps).toHaveBeenCalledExactlyOnceWith({
        dictionary: DICTIONARIES[locale].admin,
        locale,
        login: { email: "ada@example.com", name: "Ada Admin" },
        section: "promotions",
      });
      expect(getOptions).toHaveBeenCalledExactlyOnceWith({ input: { id: 3 } });
      const shown = within(screen.getByTestId("admin-shell")).getByTestId(
        "promotion-editor"
      );
      expect(shown).toHaveTextContent(
        '[{"id":3,"nameEs":"Combo"},[{"id":5,"nameEs":"Anillos"}]]'
      );
      expect(shown).toHaveAttribute("data-promotion-id", "3");
    }
  );

  test("still opens the screen when the prefetch fails, leaving the fetch to it", async () => {
    const { show } = setup({ prefetchFails: true });

    await show();

    expect(get).toHaveBeenCalledExactlyOnceWith();
    expect(screen.getByTestId("promotion-editor")).toHaveTextContent(
      '[null,[{"id":5,"nameEs":"Anillos"}]]'
    );
  });
});
