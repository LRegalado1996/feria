import { dehydrate, HydrationBoundary, noop } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminShellSkeleton } from "@/app/_components/molecules/admin-shell-skeleton";
import { AdminShell } from "@/app/_components/organisms/admin-shell";
import { CollectionEditor } from "@/app/_components/organisms/collection-editor";
import { getDictionary } from "@/content";
import { requireAdmin } from "@/lib/admin/access";
import { readRowId } from "@/lib/admin/paths";
import { localizePath } from "@/lib/i18n/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { getQueryClient, orpc } from "@/lib/orpc/server";

interface ListEditorPageProps {
  params: Promise<{ id: string; locale: string }>;
}

/**
 * `/admin/lists/<id>`: a list's screen (FER-095), behind the admin's
 * per-page check (a session). The list, with the store's articles it can
 * hold, is fetched on the server so the screen opens with its form filled;
 * an id that is not one is a 404.
 */
export default function ListEditorPage({ params }: ListEditorPageProps) {
  // The session is a request-time read: the params are read inside the
  // boundary, never above it.
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <ListEditorResolver params={params} />
    </Suspense>
  );
}

async function ListEditorResolver({ params }: ListEditorPageProps) {
  const locale = await readLocale(params);
  const { id } = await params;
  const collectionId = readRowId(id);

  if (collectionId === null) {
    notFound();
  }

  const { admin } = getDictionary(locale);
  const login = await requireAdmin(
    localizePath(`/admin/lists/${String(collectionId)}`, locale),
    locale
  );
  const queryClient = getQueryClient();

  // A failed prefetch is not fatal: the screen fetches again and shows its
  // own error state (a list another tab deleted among them).
  await queryClient
    .query(orpc.collection.get.queryOptions({ input: { id: collectionId } }))
    .catch(noop);

  return (
    <AdminShell
      dictionary={admin}
      locale={locale}
      login={login}
      section="lists"
    >
      <HydrationBoundary state={dehydrate(queryClient)}>
        <CollectionEditor collectionId={collectionId} />
      </HydrationBoundary>
    </AdminShell>
  );
}
