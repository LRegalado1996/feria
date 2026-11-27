import { dehydrate, HydrationBoundary, noop } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminShellSkeleton } from "@/app/_components/molecules/admin-shell-skeleton";
import { AdminShell } from "@/app/_components/organisms/admin-shell";
import { PromotionEditor } from "@/app/_components/organisms/promotion-editor";
import { getDictionary } from "@/content";
import { requireAdmin } from "@/lib/admin/access";
import { readRowId } from "@/lib/admin/paths";
import { localizePath } from "@/lib/i18n/paths";
import { readLocale } from "@/lib/i18n/read-locale";
import { getQueryClient, orpc } from "@/lib/orpc/server";

interface PromotionEditorPageProps {
  params: Promise<{ id: string; locale: string }>;
}

/**
 * `/admin/promotions/<id>`: a promotion's editor (FER-090), behind the
 * admin's per-page check (a session). The promotion and the store's
 * categories (the shortcut's choices) are fetched on the server so the
 * screen opens with its form filled; an id that is not one is a 404.
 */
export default function PromotionEditorPage({
  params,
}: PromotionEditorPageProps) {
  // The session is a request-time read: the params are read inside the
  // boundary, never above it.
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <PromotionEditorResolver params={params} />
    </Suspense>
  );
}

async function PromotionEditorResolver({ params }: PromotionEditorPageProps) {
  const locale = await readLocale(params);
  const { id } = await params;
  const promotionId = readRowId(id);

  if (promotionId === null) {
    notFound();
  }

  const { admin } = getDictionary(locale);
  const login = await requireAdmin(
    localizePath(`/admin/promotions/${String(promotionId)}`, locale),
    locale
  );
  const queryClient = getQueryClient();

  // A failed prefetch is not fatal: the screen fetches again and shows its
  // own error state (a promotion another tab deleted among them).
  await Promise.all([
    queryClient
      .query(orpc.promotion.get.queryOptions({ input: { id: promotionId } }))
      .catch(noop),
    queryClient.query(orpc.category.list.queryOptions()).catch(noop),
  ]);

  return (
    <AdminShell
      dictionary={admin}
      locale={locale}
      login={login}
      section="promotions"
    >
      <HydrationBoundary state={dehydrate(queryClient)}>
        <PromotionEditor promotionId={promotionId} />
      </HydrationBoundary>
    </AdminShell>
  );
}
