"use client";

import { ORPCError } from "@orpc/client";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/_components/atoms/button";
import { Skeleton } from "@/app/_components/atoms/skeleton";
import { AdminPage } from "@/app/_components/molecules/admin-page";
import { CollectionStatusChip } from "@/app/_components/molecules/collection-status-chip";
import { ConfirmDialog } from "@/app/_components/molecules/confirm-dialog";
import { NewCollectionForm } from "@/app/_components/molecules/new-collection-form";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/app/_components/molecules/sheet";
import { reportError } from "@/lib/errors/client";
import {
  type CollectionRow,
  useCollections,
  useCreateCollection,
  useDeleteCollection,
  useReorderCollections,
} from "@/lib/hooks/collection";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { useFocusAfterChange } from "@/lib/hooks/ui/use-focus-after-change";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { localizePath } from "@/lib/i18n/paths";
import {
  COLLECTION_NOT_FOUND,
  type CreateCollectionValues,
} from "@/lib/schemas/collection";
import { formatInteger } from "@/lib/utils/format";

/** A list's name in `locale`, else its Spanish one. */
function nameOf(
  collection: Pick<CollectionRow, "nameEn" | "nameEs">,
  locale: Locale
): string {
  return locale === "en" && collection.nameEn !== null
    ? collection.nameEn
    : collection.nameEs;
}

/** How many articles a list holds, as the language says it. */
function countLabel(
  count: number,
  locale: Locale,
  copy: {
    articleCount: string;
    articleCountNone: string;
    articleCountOne: string;
  }
) {
  if (count === 0) {
    return copy.articleCountNone;
  }

  return count === 1
    ? copy.articleCountOne
    : interpolate(copy.articleCount, { count: formatInteger(count, locale) });
}

/**
 * One list of the store's: its name, its address, whether it is published
 * and how many articles it holds, then its buttons, each named with it:
 * up and down in the lists' order (`aria-disabled` at either end, a press
 * there ignored, so the button that moved it to an end keeps focus), edit
 * and delete.
 */
function CollectionItem({
  collection,
  first,
  focusRef,
  last,
  locale,
  onDelete,
  onMove,
}: {
  collection: CollectionRow;
  first: boolean;
  /** The ref each of its buttons passes, to take focus back after a move. */
  focusRef: (key: string) => (node: HTMLElement | null) => void;
  last: boolean;
  locale: Locale;
  onDelete: (opener: HTMLButtonElement) => void;
  onMove: (offset: -1 | 1) => void;
}) {
  const { lists: copy } = useDictionary();
  const name = nameOf(collection, locale);
  const id = String(collection.id);

  return (
    <li
      className="flex min-w-0 flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center"
      data-testid="collection-row"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p
          className="truncate text-sm font-medium"
          data-testid="collection-name"
        >
          {name}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono" data-testid="collection-address">
            /{collection.slug}
          </span>
          <CollectionStatusChip isPublished={collection.isPublished} />
          <span data-testid="collection-count">
            {countLabel(collection.productCount, locale, copy)}
          </span>
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <Button
          aria-disabled={first || undefined}
          aria-label={interpolate(copy.up, { name })}
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (!first) {
              onMove(-1);
            }
          }}
          ref={focusRef(`up:${id}`)}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button
          aria-disabled={last || undefined}
          aria-label={interpolate(copy.down, { name })}
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (!last) {
              onMove(1);
            }
          }}
          ref={focusRef(`down:${id}`)}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <ArrowDown aria-hidden="true" />
        </Button>
        <Button asChild size="icon-sm" variant="ghost">
          <Link
            aria-label={interpolate(copy.edit, { name })}
            href={localizePath(`/admin/lists/${id}`, locale)}
          >
            <Pencil aria-hidden="true" />
          </Link>
        </Button>
        <Button
          aria-label={interpolate(copy.delete, { name })}
          onClick={(event) => {
            onDelete(event.currentTarget);
          }}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

/**
 * The store's lists of articles (FER-095) in the admin's shell and cards,
 * in the admin's order, which the up and down buttons change at once on
 * screen and then on the server, said in a polite region. "Nueva lista"
 * opens its name in a side sheet and, once created, its screen; deleting
 * asks first. Each change says how it ended in a toast and focus goes back
 * to what opened it, or to "Nueva lista" once its row is gone.
 */
function CollectionManager() {
  const { common, lists: copy } = useDictionary();
  const locale = useLocale();
  const router = useRouter();
  const collections = useCollections();
  const createCollection = useCreateCollection();
  const deleteCollection = useDeleteCollection();
  const reorder = useReorderCollections();
  const focus = useFocusAfterChange();
  const [announcement, setAnnouncement] = useState("");
  const [creating, setCreating] = useState(false);
  // The sheet open now, by identity: a creation that ends after its sheet
  // was closed, or another one opened, leaves the open one alone.
  const openSheet = useRef<object | null>(null);
  // Each opening of the question is its own object, as the sheet's: a
  // request that ends after its question was closed leaves a newer one open.
  const [deleting, setDeleting] = useState<{
    collection: CollectionRow;
  } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const rows = collections.data;

  const closeSheet = () => {
    openSheet.current = null;
    setCreating(false);
  };

  const create = async (
    values: CreateCollectionValues
  ): Promise<"failed" | "saved"> => {
    const sheet = openSheet.current;

    try {
      const created = await createCollection.mutateAsync(values);
      toast.success(copy.create.created);

      if (openSheet.current === sheet) {
        closeSheet();
        router.push(localizePath(`/admin/lists/${String(created.id)}`, locale));
      }

      return "saved";
    } catch (error) {
      reportError(error, { action: "Lists.create_list" });

      return "failed";
    }
  };

  // Called by a row's own buttons, which ignore a press past either end.
  const move = (
    all: readonly CollectionRow[],
    moved: CollectionRow,
    from: number,
    to: number
  ) => {
    const ids = all.map((row) => row.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    focus.expect(`${to < from ? "up" : "down"}:${String(moved.id)}`, ids);
    // Awaited, not a per-call callback: those run only for the latest call
    // and only while mounted, so a failed first move of two would go unsaid.
    void (async () => {
      try {
        await reorder.mutateAsync({ ids });
      } catch (error) {
        reportError(error, { action: "Lists.reorder_lists" });
        toast.error(copy.errors.reorder);
        // The lists went back to their order: say so where the move was.
        setAnnouncement(copy.errors.reorder);
      }
    })();
    setAnnouncement(
      interpolate(copy.moved, {
        name: nameOf(moved, locale),
        position: formatInteger(to + 1, locale),
        total: formatInteger(all.length, locale),
      })
    );
  };

  const remove = async (asked: { collection: CollectionRow }) => {
    try {
      await deleteCollection.mutateAsync({ id: asked.collection.id });
      toast.success(copy.deleted);
    } catch (error) {
      // Deleted in another tab first: gone all the same, its row with it
      // once the lists are read again, and nothing to report.
      if (
        error instanceof ORPCError &&
        error.code === "NOT_FOUND" &&
        error.message === COLLECTION_NOT_FOUND
      ) {
        toast.success(copy.deleted);
      } else {
        reportError(error, { action: "Lists.delete_list" });
        toast.error(copy.errors.delete);
      }
    }

    setDeleting((open) => (open === asked ? null : open));
  };

  const focusBack = (event: Event) => {
    event.preventDefault();
    const target = opener.current?.isConnected
      ? opener.current
      : addButton.current;
    target?.focus();
  };

  return (
    <section data-slot="collection-manager" data-testid="collection-manager">
      <AdminPage
        primaryAction={
          <Button
            className="w-full md:w-auto"
            data-testid="collection-add"
            onClick={(event) => {
              opener.current = event.currentTarget;
              openSheet.current = {};
              setCreating(true);
            }}
            ref={addButton}
            type="button"
          >
            <Plus aria-hidden="true" />
            {copy.add}
          </Button>
        }
        title={copy.title}
      >
        <p className="text-sm text-muted-foreground">{copy.description}</p>
        {rows ? (
          <div className="rounded-lg border bg-card p-4 text-card-foreground md:p-5">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{copy.empty}</p>
            ) : (
              <ul
                aria-label={copy.list}
                className="divide-y"
                data-testid="collection-list"
              >
                {rows.map((collection, index) => (
                  <CollectionItem
                    collection={collection}
                    first={index === 0}
                    focusRef={(key) =>
                      focus.target(
                        key,
                        rows.map((row) => row.id)
                      )
                    }
                    key={collection.id}
                    last={index === rows.length - 1}
                    locale={locale}
                    onDelete={(button) => {
                      opener.current = button;
                      setDeleting({ collection });
                    }}
                    onMove={(offset) => {
                      move(rows, collection, index, index + offset);
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <output aria-live="polite" className="sr-only">
          {announcement}
        </output>
        {/* A failed re-read keeps the lists it has: no alert over them. */}
        {collections.isError && !rows ? (
          <div
            className="space-y-3 rounded-lg border bg-card p-4 text-card-foreground"
            role="alert"
          >
            <p className="text-sm">{copy.errors.load}</p>
            <Button
              onClick={() => {
                void collections.refetch();
              }}
              size="sm"
              variant="outline"
            >
              {common.tryAgain}
            </Button>
          </div>
        ) : null}
        {collections.isPending ? (
          <div aria-busy="true" data-testid="collection-manager-skeleton">
            <span className="sr-only">{common.loading}</span>
            <Skeleton className="h-48 w-full rounded-lg" />
          </div>
        ) : null}
      </AdminPage>
      <Sheet
        onOpenChange={(open) => {
          if (!open) {
            closeSheet();
          }
        }}
        open={creating}
      >
        <SheetContent
          data-testid="collection-sheet"
          onCloseAutoFocus={focusBack}
        >
          <SheetHeader closeLabel={copy.create.close}>
            <SheetTitle>{copy.create.title}</SheetTitle>
            <SheetDescription>{copy.create.description}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {creating ? (
              <NewCollectionForm onCancel={closeSheet} onSave={create} />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        confirmLabel={copy.deleteConfirm}
        description={interpolate(copy.deleteDescription, {
          name: deleting ? nameOf(deleting.collection, locale) : "",
        })}
        isPending={deleteCollection.isPending}
        onCloseAutoFocus={focusBack}
        onConfirm={() => {
          if (deleting) {
            void remove(deleting);
          }
        }}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null);
          }
        }}
        open={deleting !== null}
        pendingLabel={copy.deletePending}
        title={copy.deleteTitle}
      />
    </section>
  );
}

export { CollectionManager };
