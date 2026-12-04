import { dehydrate, HydrationBoundary, noop } from "@tanstack/react-query";
import { Suspense } from "react";

import { AdminShellSkeleton } from "@/app/_components/molecules/admin-shell-skeleton";
import { AdminShell } from "@/app/_components/organisms/admin-shell";
import { CollectionManager } from "@/app/_components/organisms/collection-manager";
import { getDictionary } from "@/content";
import { requireAdmin } from "@/lib/admin/access";
import { adminSectionPath } from "@/lib/admin/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { getQueryClient, orpc } from "@/lib/orpc/server";

interface ListsPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * The store's lists of articles (FER-095), behind the admin's per-page
 * check: a session. The lists are fetched on the server so the screen
 * opens with them.
 */
export default function ListsPage({ params }: ListsPageProps) {
  // The session is a request-time read: the params are read inside the
  // boundary, never above it.
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <ListsResolver params={params} />
    </Suspense>
  );
}

async function ListsResolver({ params }: ListsPageProps) {
  const locale = await readLocale(params);
  const { admin } = getDictionary(locale);
  const login = await requireAdmin(adminSectionPath("lists", locale), locale);
  const queryClient = getQueryClient();

  // A failed prefetch is not fatal: the screen fetches again and shows its
  // own error state.
  await queryClient.query(orpc.collection.list.queryOptions()).catch(noop);

  return (
    <AdminShell
      dictionary={admin}
      locale={locale}
      login={login}
      section="lists"
    >
      <HydrationBoundary state={dehydrate(queryClient)}>
        <CollectionManager />
      </HydrationBoundary>
    </AdminShell>
  );
}
