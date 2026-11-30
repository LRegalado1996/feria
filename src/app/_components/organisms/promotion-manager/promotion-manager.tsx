"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/_components/atoms/button";
import { Skeleton } from "@/app/_components/atoms/skeleton";
import { AdminPage } from "@/app/_components/molecules/admin-page";
import { ConfirmDialog } from "@/app/_components/molecules/confirm-dialog";
import { NewPromotionForm } from "@/app/_components/molecules/new-promotion-form";
import { PromotionStateChip } from "@/app/_components/molecules/promotion-state-chip";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/app/_components/molecules/sheet";
import { reportError } from "@/lib/errors/client";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import {
  type PromotionRow,
  useCreatePromotion,
  useDeletePromotion,
  usePromotions,
} from "@/lib/hooks/promotion";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/interpolate";
import { localizePath } from "@/lib/i18n/paths";
import { bundleLabel, daysLabel } from "@/lib/promotion/labels";
import type { CreatePromotionValues } from "@/lib/schemas/promotion";
import { type Currency, formatInteger } from "@/lib/utils/format";

/** A promotion's name in `locale`, else its Spanish one. */
function nameOf(
  promotion: Pick<PromotionRow, "nameEn" | "nameEs">,
  locale: Locale
): string {
  return locale === "en" && promotion.nameEn !== null
    ? promotion.nameEn
    : promotion.nameEs;
}

/** How many articles a promotion holds, as the language says it. */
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
 * One promotion of the list: its name and rule, where it stands, its days
 * and how many articles it holds, and what can be done with it, each named
 * with the promotion.
 */
function PromotionItem({
  currency,
  locale,
  onDelete,
  promotion,
}: {
  currency: Currency;
  locale: Locale;
  onDelete: (opener: HTMLButtonElement) => void;
  promotion: PromotionRow;
}) {
  const { promotions: copy } = useDictionary();
  const name = nameOf(promotion, locale);

  return (
    <li
      className="flex min-w-0 flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center"
      data-testid="promotion-row"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span className="truncate">{name}</span>
          <span
            className="font-semibold tabular-nums"
            data-testid="promotion-rule"
          >
            {bundleLabel(promotion, {
              currency,
              locale,
              template: copy.bundle,
            })}
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <PromotionStateChip state={promotion.state} />
          <span data-testid="promotion-days">
            {daysLabel(promotion, { copy: copy.days, locale })}
          </span>
          <span data-testid="promotion-count">
            {countLabel(promotion.productCount, locale, copy)}
          </span>
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        <Button asChild size="icon-sm" variant="ghost">
          <Link
            aria-label={interpolate(copy.edit, { name })}
            href={localizePath(
              `/admin/promotions/${String(promotion.id)}`,
              locale
            )}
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
 * The store's promotions (FER-090) in the admin's shell and cards, newest
 * first. "Nueva promo" opens its name and rule in a side sheet and, once
 * created, its editor; deleting asks first. Each change says how it ended
 * in a toast and focus goes back to what opened it, or to "Nueva promo"
 * once its row is gone.
 */
function PromotionManager() {
  const { common, promotions: copy } = useDictionary();
  const locale = useLocale();
  const router = useRouter();
  const promotions = usePromotions();
  const createPromotion = useCreatePromotion();
  const deletePromotion = useDeletePromotion();
  const [creating, setCreating] = useState(false);
  // The sheet open now, by identity: a creation that ends after its sheet
  // was closed, or another one opened, leaves the open one alone.
  const openSheet = useRef<object | null>(null);
  // Each opening of the question is its own object, as the sheet's: a
  // request that ends after its question was closed leaves a newer one open.
  const [deleting, setDeleting] = useState<{ promotion: PromotionRow } | null>(
    null
  );
  const opener = useRef<HTMLButtonElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const currency = promotions.data?.currencyCode;

  const closeSheet = () => {
    openSheet.current = null;
    setCreating(false);
  };

  const create = async (
    values: CreatePromotionValues
  ): Promise<"failed" | "saved"> => {
    const sheet = openSheet.current;

    try {
      const created = await createPromotion.mutateAsync(values);
      toast.success(copy.create.created);

      if (openSheet.current === sheet) {
        closeSheet();
        router.push(
          localizePath(`/admin/promotions/${String(created.id)}`, locale)
        );
      }

      return "saved";
    } catch (error) {
      reportError(error, { action: "Promotions.create_promotion" });

      return "failed";
    }
  };

  const remove = async (asked: { promotion: PromotionRow }) => {
    try {
      await deletePromotion.mutateAsync({ id: asked.promotion.id });
      toast.success(copy.deleted);
    } catch (error) {
      reportError(error, { action: "Promotions.delete_promotion" });
      toast.error(copy.errors.delete);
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
    <section data-slot="promotion-manager" data-testid="promotion-manager">
      <AdminPage
        primaryAction={
          <Button
            className="w-full md:w-auto"
            data-testid="promotion-add"
            disabled={currency === undefined}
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
        {promotions.data ? (
          <div className="rounded-lg border bg-card p-4 text-card-foreground md:p-5">
            {promotions.data.promotions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{copy.empty}</p>
            ) : (
              <ul className="divide-y" data-testid="promotion-list">
                {promotions.data.promotions.map((promotion) => (
                  <PromotionItem
                    currency={promotions.data.currencyCode}
                    key={promotion.id}
                    locale={locale}
                    onDelete={(button) => {
                      opener.current = button;
                      setDeleting({ promotion });
                    }}
                    promotion={promotion}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : null}
        {/* A failed re-read keeps the list it has: no alert over it. */}
        {promotions.isError && !promotions.data ? (
          <div
            className="space-y-3 rounded-lg border bg-card p-4 text-card-foreground"
            role="alert"
          >
            <p className="text-sm">{copy.errors.load}</p>
            <Button
              onClick={() => {
                void promotions.refetch();
              }}
              size="sm"
              variant="outline"
            >
              {common.tryAgain}
            </Button>
          </div>
        ) : null}
        {promotions.isPending ? (
          <div aria-busy="true" data-testid="promotion-manager-skeleton">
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
          data-testid="promotion-sheet"
          onCloseAutoFocus={focusBack}
        >
          <SheetHeader closeLabel={copy.create.close}>
            <SheetTitle>{copy.create.title}</SheetTitle>
            <SheetDescription>{copy.create.description}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {creating && currency !== undefined ? (
              <NewPromotionForm
                currency={currency}
                onCancel={closeSheet}
                onSave={create}
              />
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        confirmLabel={copy.deleteConfirm}
        description={interpolate(copy.deleteDescription, {
          name: deleting ? nameOf(deleting.promotion, locale) : "",
        })}
        isPending={deletePromotion.isPending}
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

export { PromotionManager };
