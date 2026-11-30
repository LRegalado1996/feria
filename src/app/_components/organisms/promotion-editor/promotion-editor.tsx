"use client";

import { ORPCError } from "@orpc/client";
import { ArrowLeft, ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/_components/atoms/button";
import { Skeleton } from "@/app/_components/atoms/skeleton";
import { AdminPage } from "@/app/_components/molecules/admin-page";
import { ConfirmDialog } from "@/app/_components/molecules/confirm-dialog";
import {
  PromotionArticles,
  type PromotionArticlesCandidate,
  type PromotionArticlesItem,
} from "@/app/_components/molecules/promotion-articles";
import {
  PromotionForm,
  type PromotionFormOutcome,
} from "@/app/_components/molecules/promotion-form";
import { PromotionStateChip } from "@/app/_components/molecules/promotion-state-chip";
import { promotionPath } from "@/lib/catalog/paths";
import { reportError } from "@/lib/errors/client";
import { useStoreCategories } from "@/lib/hooks/category/use-store-categories";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import {
  useAddPromotionArticles,
  useAddPromotionCategory,
  useDeletePromotion,
  usePromotion,
  useRemovePromotionArticle,
  useUpdatePromotion,
} from "@/lib/hooks/promotion";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { localizePath } from "@/lib/i18n/paths";
import type { UpdatePromotionValues } from "@/lib/schemas/promotion";
import { formatInteger } from "@/lib/utils/format";

export interface PromotionEditorProps {
  promotionId: number;
}

/** A text in `locale`, else its Spanish one. */
function inLocale(es: string, en: string | null, locale: Locale): string {
  return locale === "en" && en !== null ? en : es;
}

const CARD = "rounded-lg border bg-card p-4 text-card-foreground md:p-6";

/**
 * A promotion's editor (FER-090), `/admin/promotions/<id>`: its form (rule,
 * address, switch, days, page texts and cover), its articles (the category
 * shortcut, a search that adds one, the list that takes one out) and, last,
 * deleting it, which asks first and leads back to the list. Each change
 * says how it ended in a toast; the form says its own failures under it.
 */
function PromotionEditor({ promotionId }: PromotionEditorProps) {
  const { common, promotions: copy, storefront } = useDictionary();
  const locale = useLocale();
  const router = useRouter();
  const promotion = usePromotion(promotionId);
  const categories = useStoreCategories();
  const update = useUpdatePromotion();
  const addArticles = useAddPromotionArticles();
  const addCategory = useAddPromotionCategory();
  const removeArticle = useRemovePromotionArticle();
  const deletePromotion = useDeletePromotion();
  const [deleting, setDeleting] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const listPath = localizePath("/admin/promotions", locale);
  const data = promotion.data;

  const save = async (
    values: UpdatePromotionValues
  ): Promise<PromotionFormOutcome> => {
    try {
      await update.mutateAsync(values);
      toast.success(copy.form.saved);

      return "saved";
    } catch (error) {
      if (error instanceof ORPCError && error.code === "CONFLICT") {
        return "taken";
      }

      reportError(error, { action: "Promotions.save_promotion" });

      return "failed";
    }
  };

  const add = async (article: PromotionArticlesCandidate) => {
    const title = inLocale(article.titleEs, article.titleEn, locale);

    try {
      await addArticles.mutateAsync({
        id: promotionId,
        productIds: [article.productId],
      });
      toast.success(interpolate(copy.articles.added, { title }));
    } catch (error) {
      reportError(error, { action: "Promotions.add_article" });
      toast.error(copy.articles.errors.add);
    }
  };

  const addAll = async (categoryId: number) => {
    try {
      const { added } = await addCategory.mutateAsync({
        categoryId,
        id: promotionId,
      });
      let message = copy.articles.categoryAddedNone;

      if (added === 1) {
        message = copy.articles.categoryAddedOne;
      } else if (added > 1) {
        message = interpolate(copy.articles.categoryAdded, {
          count: formatInteger(added, locale),
        });
      }

      toast.success(message);

      return true;
    } catch (error) {
      reportError(error, { action: "Promotions.add_category" });
      toast.error(copy.articles.errors.category);

      return false;
    }
  };

  const remove = async (article: PromotionArticlesItem) => {
    const title = inLocale(article.titleEs, article.titleEn, locale);

    try {
      await removeArticle.mutateAsync({
        id: promotionId,
        productId: article.productId,
      });
      toast.success(interpolate(copy.articles.removed, { title }));
    } catch (error) {
      reportError(error, { action: "Promotions.remove_article" });
      toast.error(copy.articles.errors.remove);
    }
  };

  const confirmDelete = async () => {
    try {
      await deletePromotion.mutateAsync({ id: promotionId });
      toast.success(copy.deleted);
      router.push(listPath);
    } catch (error) {
      reportError(error, { action: "Promotions.delete_promotion" });
      toast.error(copy.errors.delete);
      setDeleting(false);
    }
  };

  const name = data ? inLocale(data.nameEs, data.nameEn, locale) : copy.title;
  // The shortcut's choices: each category by its name in the page's
  // language, a group named as one.
  const categoryChoices = (categories.data ?? []).map((category) => ({
    id: category.id,
    isGroup: (categories.data ?? []).some(
      (other) => other.parentId === category.id
    ),
    name: inLocale(category.nameEs, category.nameEn, locale),
  }));

  return (
    <section data-slot="promotion-editor" data-testid="promotion-editor">
      <AdminPage
        actions={
          data ? (
            <>
              <PromotionStateChip state={data.state} />
              {/* Its page is there only while it runs (FER-093). */}
              {data.state === "running" ? (
                <Button asChild size="sm" variant="outline">
                  <a
                    data-testid="promotion-page-link"
                    href={localizePath(promotionPath(data.slug), locale)}
                    rel="noopener"
                    target="_blank"
                  >
                    <ExternalLink aria-hidden="true" />
                    {copy.editor.page}
                    {/* Its name says the tab it opens, as the storefront's do. */}
                    <span className="sr-only"> {storefront.shell.newTab}</span>
                  </a>
                </Button>
              ) : null}
            </>
          ) : null
        }
        title={name}
      >
        <Button asChild className="w-fit" size="sm" variant="ghost">
          <Link href={listPath}>
            <ArrowLeft aria-hidden="true" />
            {copy.editor.back}
          </Link>
        </Button>
        {data ? (
          <div className="grid min-w-0 gap-5">
            <div className={CARD}>
              <PromotionForm
                currency={data.currencyCode}
                onSave={save}
                promotion={data}
              />
            </div>
            <div className={CARD}>
              <PromotionArticles
                articles={data.articles}
                candidates={data.candidates}
                categories={categoryChoices}
                currency={data.currencyCode}
                onAdd={add}
                onAddCategory={addAll}
                onRemove={remove}
              />
            </div>
            <div className={CARD}>
              <h2 className="text-base font-semibold">
                {copy.editor.danger.heading}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {copy.editor.danger.description}
              </p>
              <Button
                className="mt-4"
                data-testid="promotion-delete"
                onClick={() => {
                  setDeleting(true);
                }}
                ref={deleteButton}
                type="button"
                variant="destructive"
              >
                <Trash2 aria-hidden="true" />
                {copy.editor.danger.button}
              </Button>
            </div>
          </div>
        ) : null}
        {promotion.isError && !data ? (
          <div className={`space-y-3 ${CARD}`} role="alert">
            <p className="text-sm">{copy.editor.errors.load}</p>
            <Button
              onClick={() => {
                void promotion.refetch();
              }}
              size="sm"
              variant="outline"
            >
              {common.tryAgain}
            </Button>
          </div>
        ) : null}
        {promotion.isPending ? (
          <div aria-busy="true" data-testid="promotion-editor-skeleton">
            <span className="sr-only">{common.loading}</span>
            <Skeleton className="h-96 w-full rounded-lg" />
          </div>
        ) : null}
      </AdminPage>
      <ConfirmDialog
        confirmLabel={copy.deleteConfirm}
        description={interpolate(copy.deleteDescription, { name })}
        isPending={deletePromotion.isPending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          deleteButton.current?.focus();
        }}
        onConfirm={() => {
          void confirmDelete();
        }}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(false);
          }
        }}
        open={deleting}
        pendingLabel={copy.deletePending}
        title={copy.deleteTitle}
      />
    </section>
  );
}

export { PromotionEditor };
