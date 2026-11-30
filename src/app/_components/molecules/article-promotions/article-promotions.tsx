"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/app/_components/atoms/button";
import { Skeleton } from "@/app/_components/atoms/skeleton";
import { PromotionStateChip } from "@/app/_components/molecules/promotion-state-chip";
import { adminSectionPath } from "@/lib/admin/paths";
import { reportError } from "@/lib/errors/client";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import {
  useArticlePromotions,
  useSetArticlePromotions,
} from "@/lib/hooks/promotion";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel } from "@/lib/promotion/labels";
import { ARTICLE_PROMOTIONS_MAX } from "@/lib/schemas/promotion";
import { cn } from "@/lib/utils";

export interface ArticlePromotionsProps {
  className?: string;
  productId: number;
}

/**
 * The promotions an article is in, on its screen (FER-090, the second way
 * in Lucas asked for on 2026-11-26): every promotion of the store as a box
 * with its name, rule and state, ticked when it holds the article. A tap
 * saves at once: the box shows the choice while it travels and goes back,
 * with a toast, when it fails. A store with no promotion yet says where to
 * create one.
 */
function ArticlePromotions({ className, productId }: ArticlePromotionsProps) {
  const { common, promotions } = useDictionary();
  const copy = promotions.article;
  const locale = useLocale();
  const ids = useId();
  const read = useArticlePromotions(productId);
  const setPromotions = useSetArticlePromotions();
  // The set being saved, shown in place of the stored one until it lands.
  const [saving, setSaving] = useState<ReadonlySet<number> | null>(null);
  const rows = read.data?.promotions ?? [];
  const stored = new Set(
    rows.filter((row) => row.included).map((row) => row.id)
  );
  const shown = saving ?? stored;

  const toggle = async (promotionId: number, included: boolean) => {
    const next = new Set(shown);

    if (included) {
      next.add(promotionId);
    } else {
      next.delete(promotionId);
    }

    setSaving(next);

    try {
      await setPromotions.mutateAsync({
        productId,
        promotionIds: [...next],
      });
      toast.success(copy.saved);
    } catch (error) {
      reportError(error, { action: "Promotions.set_article_promotions" });
      toast.error(copy.failed);
    }

    setSaving(null);
  };

  let body = (
    <div aria-busy="true" data-testid="article-promotions-skeleton">
      <span className="sr-only">{common.loading}</span>
      <Skeleton className="h-16 w-full rounded-md" />
    </div>
  );

  if (read.data && rows.length === 0) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
        <Button asChild size="sm" variant="outline">
          <Link href={adminSectionPath("promotions", locale)}>
            {copy.manage}
          </Link>
        </Button>
      </div>
    );
  } else if (read.data) {
    const { currencyCode } = read.data;
    // At the most the server takes, one more would only be refused: the
    // unticked ones wait, and a line says why.
    const full = shown.size >= ARTICLE_PROMOTIONS_MAX;

    body = (
      <div className="grid gap-2">
        <ul className="grid gap-1" data-testid="article-promotions-list">
          {rows.map((row) => {
            const name =
              locale === "en" && row.nameEn !== null ? row.nameEn : row.nameEs;
            const id = `${ids}-${String(row.id)}`;

            return (
              <li className="flex min-w-0 items-center gap-3" key={row.id}>
                <input
                  checked={shown.has(row.id)}
                  className="size-5 shrink-0 accent-primary"
                  disabled={saving !== null || (full && !shown.has(row.id))}
                  id={id}
                  onChange={(event) => {
                    void toggle(row.id, event.currentTarget.checked);
                  }}
                  type="checkbox"
                />
                {/* 44 px to tap on a phone: the label is the target. */}
                <label
                  className="flex min-h-11 min-w-0 flex-1 items-center text-sm md:min-h-9"
                  htmlFor={id}
                >
                  {/* Wrapped, never cut: the rule ends the line. */}
                  <span className="min-w-0 py-1 wrap-anywhere">
                    {interpolate(copy.toggle, {
                      name,
                      rule: bundleLabel(row, {
                        currency: currencyCode,
                        locale,
                        template: promotions.bundle,
                      }),
                    })}
                  </span>
                </label>
                <PromotionStateChip className="shrink-0" state={row.state} />
              </li>
            );
          })}
        </ul>
        {full ? (
          <p
            className="text-xs text-muted-foreground"
            data-testid="article-promotions-full"
          >
            {interpolate(copy.full, {
              count: String(ARTICLE_PROMOTIONS_MAX),
            })}
          </p>
        ) : null}
      </div>
    );
  } else if (read.isError) {
    body = (
      <div className="space-y-3" role="alert">
        <p className="text-sm">{promotions.errors.load}</p>
        <Button
          onClick={() => {
            void read.refetch();
          }}
          size="sm"
          variant="outline"
        >
          {common.tryAgain}
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className={cn("flex min-w-0 flex-col gap-3", className)}
      data-slot="article-promotions"
      data-testid="article-promotions"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold" id={`${ids}-heading`}>
          {copy.heading}
        </h2>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </div>
      {body}
    </section>
  );
}

export { ArticlePromotions };
