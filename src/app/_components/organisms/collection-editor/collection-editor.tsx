"use client";

import { ORPCError } from "@orpc/client";
import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/_components/atoms/button";
import { Skeleton } from "@/app/_components/atoms/skeleton";
import { AdminPage } from "@/app/_components/molecules/admin-page";
import {
  CollectionForm,
  type CollectionFormOutcome,
} from "@/app/_components/molecules/collection-form";
import { CollectionStatusChip } from "@/app/_components/molecules/collection-status-chip";
import { ConfirmDialog } from "@/app/_components/molecules/confirm-dialog";
import { reportError } from "@/lib/errors/client";
import {
  useCollection,
  useDeleteCollection,
  useUpdateCollection,
} from "@/lib/hooks/collection";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { useHydrated } from "@/lib/hooks/ui/use-hydrated";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { localizePath } from "@/lib/i18n/paths";
import {
  COLLECTION_ARTICLE_NOT_FOUND,
  isCollectionGone,
  type UpdateCollectionValues,
} from "@/lib/schemas/collection";

export interface CollectionEditorProps {
  collectionId: number;
}

const CARD = "rounded-lg border bg-card p-4 text-card-foreground md:p-6";

/** A text in `locale`, else its Spanish one. */
function inLocale(es: string, en: string | null, locale: Locale): string {
  return locale === "en" && en !== null ? en : es;
}

/**
 * A list's screen (FER-095), `/admin/lists/<id>`: its form (names,
 * address, "Publicada", its page's texts and cover, its articles in their
 * order), saved whole by "Guardar", the screen's main action, in the top
 * bar and under the thumb on a phone, enabled once React owns the page and
 * while no photo is on its way; then deleting it, which asks first and
 * leads back to the lists. A save says how it ended in a toast; a refused
 * address is said under the address too. A list that is gone, wherever it
 * was deleted, is no failure: a save or a delete that finds it so says it
 * and leads back. Until the lists render, and for whoever comes back to this
 * screen later (Next keeps it mounted, hidden), it keeps what the list held
 * with its actions off, and says it no longer exists.
 */
function CollectionEditor({ collectionId }: CollectionEditorProps) {
  const { common, lists: copy } = useDictionary();
  const locale = useLocale();
  const router = useRouter();
  const collection = useCollection(collectionId);
  const update = useUpdateCollection();
  const deleteCollection = useDeleteCollection();
  const gone = isCollectionGone(collection.error);
  // Before React owns the form, a press would submit it the browser's way,
  // its fields in the address.
  const hydrated = useHydrated();
  const formId = useId();
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const backLink = useRef<HTMLAnchorElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const listPath = localizePath("/admin/lists", locale);
  const data = collection.data;

  const save = async (
    values: UpdateCollectionValues
  ): Promise<CollectionFormOutcome> => {
    try {
      await update.mutateAsync(values);
      toast.success(copy.form.saved);

      return "saved";
    } catch (error) {
      if (error instanceof ORPCError && error.code === "CONFLICT") {
        toast.error(copy.form.slugTaken);

        return "taken";
      }

      if (
        error instanceof ORPCError &&
        error.code === "NOT_FOUND" &&
        error.message === COLLECTION_ARTICLE_NOT_FOUND
      ) {
        toast.error(copy.form.missing);

        return "missing";
      }

      // Deleted elsewhere: nothing to save it into, nor anything to report.
      // The lists take this screen's place in the history, here and after a
      // delete, so Back never returns to it.
      if (isCollectionGone(error)) {
        toast.error(copy.editor.errors.gone);
        router.replace(listPath);

        return "failed";
      }

      reportError(error, { action: "Lists.save_list" });
      toast.error(copy.form.failed);

      return "failed";
    }
  };

  const confirmDelete = async () => {
    try {
      await deleteCollection.mutateAsync({ id: collectionId });
    } catch (error) {
      // Deleted elsewhere first: gone all the same, and nothing to report.
      if (!isCollectionGone(error)) {
        reportError(error, { action: "Lists.delete_list" });
        toast.error(copy.errors.delete);
        setDeleting(false);

        return;
      }
    }

    // Closed before leaving: left open while a slow connection brings the
    // lists, its button would delete again.
    setDeleting(false);
    toast.success(copy.deleted);
    router.replace(listPath);
  };

  const name = data ? inLocale(data.nameEs, data.nameEn, locale) : copy.title;

  return (
    <section data-slot="collection-editor" data-testid="collection-editor">
      <AdminPage
        actions={
          data ? <CollectionStatusChip isPublished={data.isPublished} /> : null
        }
        primaryAction={
          data ? (
            <Button
              className="w-full md:w-auto"
              data-testid="collection-save"
              disabled={!hydrated || gone || update.isPending || uploading}
              form={formId}
              type="submit"
            >
              {update.isPending ? copy.form.pending : copy.form.submit}
            </Button>
          ) : undefined
        }
        title={name}
      >
        <Button asChild className="w-fit" size="sm" variant="ghost">
          <Link href={listPath} ref={backLink}>
            <ArrowLeft aria-hidden="true" />
            {copy.editor.back}
          </Link>
        </Button>
        {gone ? (
          <p className={`text-sm ${CARD}`} role="alert">
            {copy.editor.errors.gone}
          </p>
        ) : null}
        {data ? (
          <fieldset className="grid min-w-0 gap-5" disabled={gone}>
            <CollectionForm
              collection={data}
              id={formId}
              onBusyChange={setUploading}
              onSave={save}
            />
            <div className={CARD}>
              <h2 className="text-base font-semibold">
                {copy.editor.danger.heading}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {copy.editor.danger.description}
              </p>
              <Button
                className="mt-4"
                data-testid="collection-delete"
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
          </fieldset>
        ) : null}
        {collection.isError && !data && !gone ? (
          <div className={`space-y-3 ${CARD}`} role="alert">
            <p className="text-sm">{copy.editor.errors.load}</p>
            <Button
              onClick={() => {
                void collection.refetch();
              }}
              size="sm"
              variant="outline"
            >
              {common.tryAgain}
            </Button>
          </div>
        ) : null}
        {collection.isPending ? (
          <div aria-busy="true" data-testid="collection-editor-skeleton">
            <span className="sr-only">{common.loading}</span>
            <Skeleton className="h-96 w-full rounded-lg" />
          </div>
        ) : null}
      </AdminPage>
      <ConfirmDialog
        confirmLabel={copy.deleteConfirm}
        description={interpolate(copy.deleteDescription, { name })}
        isPending={deleteCollection.isPending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Once the list is gone its delete button is off.
          (gone ? backLink : deleteButton).current?.focus();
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

export { CollectionEditor };
