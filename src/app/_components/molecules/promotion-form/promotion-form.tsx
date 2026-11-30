"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";

import { Button } from "@/app/_components/atoms/button";
import { Input } from "@/app/_components/atoms/input";
import { StoreBadge } from "@/app/_components/atoms/store-badge";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/app/_components/molecules/form";
import { ImageUploader } from "@/app/_components/molecules/image-uploader";
import type { CoverImage } from "@/lib/catalog/cover";
import { reportError } from "@/lib/errors/client";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { interpolate } from "@/lib/i18n/interpolate";
import { bundleLabel, typedBundle } from "@/lib/promotion/labels";
import { drawnMarkColors, markProps } from "@/lib/promotion/mark-color";
import { PRICE_MINOR_UNITS } from "@/lib/schemas/catalog";
import {
  createPromotionFormSchema,
  PROMOTION_MARK_COLOR_DEFAULT,
  PROMOTION_MARK_TEXT_COLOR_DEFAULT,
  type PromotionFormFields,
  type PromotionFormValues,
  type UpdatePromotionValues,
} from "@/lib/schemas/promotion";
import { cn } from "@/lib/utils";
import { type Currency, formatCurrencySign } from "@/lib/utils/format";

/** A promotion as `promotion.get` reads it, as far as its form needs. */
export interface PromotionFormPromotion {
  bundlePriceAmount: number | null;
  bundleQuantity: number | null;
  cover: { computer: CoverImage | null; phone: CoverImage | null };
  coverAltEn: string | null;
  coverAltEs: string | null;
  descriptionEn: string | null;
  descriptionEs: string | null;
  endsOn: string | null;
  id: number;
  isActive: boolean;
  markColor: string;
  markTextColor: string;
  nameEn: string | null;
  nameEs: string;
  slug: string;
  startsOn: string | null;
  termsEn: string | null;
  termsEs: string | null;
}

/** How a save ended: saved, refused for its address, or failed. */
export type PromotionFormOutcome = "failed" | "saved" | "taken";

export interface PromotionFormProps {
  className?: string;
  /** The store's currency, which the combo's price is typed in. */
  currency: Currency;
  /** Saves the edit; answers how it ended. A failure keeps what was typed. */
  onSave: (values: UpdatePromotionValues) => Promise<PromotionFormOutcome>;
  promotion: PromotionFormPromotion;
}

type PromotionFormApi = UseFormReturn<
  PromotionFormFields,
  unknown,
  PromotionFormValues
>;

const COLOR_INPUT_CLASS =
  "h-10 w-16 cursor-pointer rounded-md border border-input bg-background p-1 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

const TEXTAREA_CLASS =
  "min-h-20 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40";

/** The form's fields for the promotion as last read. */
function fieldsOf(promotion: PromotionFormPromotion): PromotionFormFields {
  const colors = drawnMarkColors(promotion);

  return {
    bundlePrice:
      promotion.bundlePriceAmount === null
        ? null
        : promotion.bundlePriceAmount / PRICE_MINOR_UNITS,
    bundleQuantity: promotion.bundleQuantity,
    cover: promotion.cover.computer,
    coverAltEn: promotion.coverAltEn ?? "",
    coverAltEs: promotion.coverAltEs ?? "",
    coverPhone: promotion.cover.phone,
    descriptionEn: promotion.descriptionEn ?? "",
    descriptionEs: promotion.descriptionEs ?? "",
    endsOn: promotion.endsOn ?? "",
    isActive: promotion.isActive,
    markColor: colors.markColor,
    markTextColor: colors.markTextColor,
    nameEn: promotion.nameEn ?? "",
    nameEs: promotion.nameEs,
    slug: promotion.slug,
    startsOn: promotion.startsOn ?? "",
    termsEn: promotion.termsEn ?? "",
    termsEs: promotion.termsEs ?? "",
  };
}

/** Whether the form still holds the image the promotion had. */
function sameImage(
  image: { url: string } | null,
  stored: { url: string } | null
) {
  return image?.url === stored?.url;
}

/** A pair of text fields, Spanish then English, each in its language. */
function TextPair({
  form,
  multiline = false,
  names,
  rows = 3,
}: {
  form: PromotionFormApi;
  multiline?: boolean;
  names: readonly [
    "coverAltEs" | "descriptionEs" | "nameEs" | "termsEs",
    "coverAltEn" | "descriptionEn" | "nameEn" | "termsEn",
  ];
  rows?: number;
}) {
  const { promotions: copy } = useDictionary();

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {names.map((name, index) => (
        <FormField
          control={form.control}
          key={name}
          name={name}
          render={({ field }) => (
            <FormItem className="min-w-0">
              <FormLabel required={name === "nameEs"}>
                {copy.fields[name]}
              </FormLabel>
              <FormControl>
                {multiline ? (
                  <textarea
                    {...field}
                    className={TEXTAREA_CLASS}
                    lang={index === 0 ? "es" : "en"}
                    rows={rows}
                  />
                ) : (
                  <Input
                    {...field}
                    autoComplete="off"
                    lang={index === 0 ? "es" : "en"}
                    required={name === "nameEs"}
                  />
                )}
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      ))}
    </div>
  );
}

/**
 * A promotion's editor form (FER-090): its names, its rule (said back as
 * the store will show it), its address, whether it runs and on which days,
 * and its page: the explanation, the terms ("bases y condiciones") and the
 * cover, a computer photo and an optional phone one with what they show.
 * It follows every read of the promotion, keeping what this admin is
 * typing. A photo still uploading holds the save; only an image that
 * changed is sent. A save refused for its address says so under it; any
 * other failure keeps everything typed and says so.
 */
function PromotionForm({
  className,
  currency,
  onSave,
  promotion,
}: PromotionFormProps) {
  const { promotions: copy } = useDictionary();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  // Its own flag, not the form's `isSubmitting`: a newer read resets the
  // form while a save travels, and a reset clears `isSubmitting`.
  const [saving, setSaving] = useState(false);
  const form = useForm<PromotionFormFields, unknown, PromotionFormValues>({
    defaultValues: fieldsOf(promotion),
    resolver: zodResolver(createPromotionFormSchema(copy.validation)),
  });
  // The promotion as last read: a save sends an image only when the form
  // changed it from this one, and rebases on it once saved.
  const received = useRef(promotion);
  const [uploading, setUploading] = useState({
    cover: false,
    coverPhone: false,
  });
  const waiting = uploading.cover || uploading.coverPhone;
  const [bundlePrice, bundleQuantity, cover, slug, markColor, markTextColor] =
    useWatch({
      control: form.control,
      name: [
        "bundlePrice",
        "bundleQuantity",
        "cover",
        "slug",
        "markColor",
        "markTextColor",
      ],
    });
  const hasCover = cover !== null;
  const sign = formatCurrencySign(currency, locale);
  // Said only while it reads as a rule: never "1 x $ 600".
  const typed = typedBundle(bundlePrice, bundleQuantity);
  const rule = typed
    ? bundleLabel(typed, { currency, locale, template: copy.bundle })
    : "";

  // Follows every read of the stored promotion (another admin's save, this
  // admin's own coming back), keeping what this admin is typing.
  useEffect(() => {
    received.current = promotion;
    form.reset(fieldsOf(promotion), { keepDirtyValues: true });
  }, [form, promotion]);

  const submit = async (values: PromotionFormValues) => {
    setFailed(false);
    setSaving(true);
    const stored = received.current;
    // The fields as sent: the form is shut while the save travels.
    const sent = form.getValues();
    let outcome: PromotionFormOutcome;

    try {
      outcome = await onSave({
        bundlePriceAmount: values.bundlePrice,
        bundleQuantity: values.bundleQuantity,
        cover: sameImage(values.cover, stored.cover.computer)
          ? undefined
          : values.cover,
        coverAltEn: values.coverAltEn,
        coverAltEs: values.coverAltEs,
        coverPhone: sameImage(values.coverPhone, stored.cover.phone)
          ? undefined
          : values.coverPhone,
        descriptionEn: values.descriptionEn,
        descriptionEs: values.descriptionEs,
        endsOn: values.endsOn,
        id: stored.id,
        isActive: values.isActive,
        markColor: values.markColor,
        markTextColor: values.markTextColor,
        nameEn: values.nameEn,
        nameEs: values.nameEs,
        slug: values.slug,
        startsOn: values.startsOn,
        termsEn: values.termsEn,
        termsEs: values.termsEs,
      });
    } catch (error) {
      // The caller answers its own failures; one that slips through is
      // still a failed save, said here, never controls left waiting.
      reportError(error, { action: "Promotions.save_promotion" });
      outcome = "failed";
    }

    setSaving(false);

    if (outcome === "taken") {
      form.setError("slug", { message: copy.form.slugTaken });
    }

    // What was saved is no longer this admin's edit: the clean start is
    // what was sent, until the save's own read comes back and the effect
    // above takes it. Never the promotion as last read: the read after the
    // save has not landed yet, and if it fails, a later save would write
    // the values from before this one back.
    if (outcome === "saved") {
      // The images this save left are what a later save compares with, so
      // removing one it just saved is sent even before the read is back.
      received.current = {
        ...received.current,
        cover: { computer: sent.cover, phone: sent.coverPhone },
      };
      form.reset(sent, { keepDirtyValues: false });
    }

    setFailed(outcome === "failed");
  };

  return (
    <Form {...form}>
      <form
        aria-label={copy.form.heading}
        className={cn("flex min-w-0 flex-col gap-6", className)}
        data-slot="promotion-form"
        data-testid="promotion-form"
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit(submit)(event);
        }}
      >
        <fieldset className="flex min-w-0 flex-col gap-5" disabled={saving}>
          <TextPair form={form} names={["nameEs", "nameEn"]} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="bundleQuantity"
              render={({ field: { onChange, ...field } }) => (
                <FormItem className="min-w-0 content-start">
                  <FormLabel required>{copy.fields.bundleQuantity}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      allowDecimal={false}
                      autoComplete="off"
                      onValueChange={onChange}
                      required
                      type="number"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="bundlePrice"
              render={({ field: { onChange, ...field } }) => (
                <FormItem className="min-w-0 content-start">
                  <FormLabel required>{copy.fields.bundlePrice}</FormLabel>
                  <div className="relative grid min-w-0">
                    <span
                      aria-hidden
                      className="pointer-events-none absolute top-0 left-3 flex h-11 items-center text-base text-muted-foreground md:h-9 md:text-sm"
                    >
                      {sign}
                    </span>
                    <FormControl>
                      <Input
                        {...field}
                        autoComplete="off"
                        className={sign.length > 1 ? "pl-14" : "pl-7"}
                        onValueChange={onChange}
                        required
                        type="number"
                      />
                    </FormControl>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormDescription className="sm:col-span-2">
              {copy.fields.bundleHint}
            </FormDescription>
            {rule === "" ? null : (
              <p
                className="text-sm font-semibold tabular-nums sm:col-span-2"
                data-testid="promotion-form-rule"
              >
                {rule}
              </p>
            )}
          </div>
          {/* The mark's two colors, picked together on its preview:
              whatever they show together is what the store shows. */}
          <fieldset className="grid min-w-0 gap-3">
            <legend className="mb-3 text-sm leading-none font-medium">
              {copy.fields.markColor}
            </legend>
            <div className="flex flex-wrap items-end gap-4">
              <FormField
                control={form.control}
                name="markColor"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormLabel>{copy.fields.markBackground}</FormLabel>
                    <FormControl>
                      <input
                        {...field}
                        className={COLOR_INPUT_CLASS}
                        type="color"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="markTextColor"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormLabel>{copy.fields.markText}</FormLabel>
                    <FormControl>
                      <input
                        {...field}
                        className={COLOR_INPUT_CLASS}
                        type="color"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {/* The mark as the store draws it, in the colors picked,
                  while the rule reads as one: the store never shows a
                  mark without its words. */}
              {rule === "" ? null : (
                <StoreBadge
                  aria-hidden="true"
                  data-testid="promotion-form-mark"
                  {...markProps({ markColor, markTextColor })}
                  tone="mark"
                >
                  {rule}
                </StoreBadge>
              )}
              <Button
                disabled={
                  markColor === PROMOTION_MARK_COLOR_DEFAULT &&
                  markTextColor === PROMOTION_MARK_TEXT_COLOR_DEFAULT
                }
                onClick={() => {
                  form.setValue("markColor", PROMOTION_MARK_COLOR_DEFAULT, {
                    shouldDirty: true,
                  });
                  form.setValue(
                    "markTextColor",
                    PROMOTION_MARK_TEXT_COLOR_DEFAULT,
                    { shouldDirty: true }
                  );
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                {copy.fields.markColorReset}
              </Button>
            </div>
            <FormDescription>{copy.fields.markColorHint}</FormDescription>
          </fieldset>
          <FormField
            control={form.control}
            name="slug"
            render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel required>{copy.fields.slug}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoCapitalize="none"
                    autoComplete="off"
                    required
                    spellCheck={false}
                  />
                </FormControl>
                <FormDescription>
                  {interpolate(copy.fields.slugHint, {
                    slug: slug === "" ? "…" : slug,
                  })}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="isActive"
            render={({ field: { onChange, value, ...field } }) => (
              <FormItem className="min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3">
                <FormControl>
                  <input
                    {...field}
                    checked={value}
                    className="size-5 accent-primary"
                    onChange={(event) => {
                      onChange(event.currentTarget.checked);
                    }}
                    type="checkbox"
                  />
                </FormControl>
                {/* 44 px to tap on a phone: the label is the target. */}
                <FormLabel className="min-h-11 md:min-h-9">
                  {copy.fields.isActive}
                </FormLabel>
                <FormDescription className="col-span-2">
                  {copy.fields.isActiveHint}
                </FormDescription>
              </FormItem>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {(["startsOn", "endsOn"] as const).map((name) => (
              <FormField
                control={form.control}
                key={name}
                name={name}
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormLabel>{copy.fields[name]}</FormLabel>
                    <FormControl>
                      <Input {...field} type="date" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {copy.fields.daysHint}
            </p>
          </div>
          <section className="flex min-w-0 flex-col gap-5 border-t pt-5">
            <h2 className="text-base font-semibold">{copy.form.pageHeading}</h2>
            <TextPair
              form={form}
              multiline
              names={["descriptionEs", "descriptionEn"]}
              rows={2}
            />
            <p className="-mt-3 text-xs text-muted-foreground">
              {copy.fields.descriptionHint}
            </p>
            <TextPair
              form={form}
              multiline
              names={["termsEs", "termsEn"]}
              rows={6}
            />
            <p className="-mt-3 text-xs text-muted-foreground">
              {copy.fields.termsHint}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="cover"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormControl>
                      <ImageUploader
                        label={copy.fields.cover}
                        onBusyChange={(busy) => {
                          setUploading((was) => ({ ...was, cover: busy }));
                        }}
                        onChange={(image) => {
                          field.onChange(image);

                          // A phone photo needs a computer one. Dirty like the
                          // removal itself, so a read that lands before the
                          // save keeps both.
                          if (image === null) {
                            form.setValue("coverPhone", null, {
                              shouldDirty: true,
                            });
                          }
                        }}
                        purpose="cover"
                        sizes="(min-width: 768px) 20rem, 100vw"
                        value={field.value}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="coverPhone"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormControl>
                      <ImageUploader
                        description={
                          hasCover
                            ? copy.fields.coverPhoneHint
                            : copy.fields.coverPhoneNeedsComputer
                        }
                        disabled={!hasCover}
                        label={copy.fields.coverPhone}
                        onBusyChange={(busy) => {
                          setUploading((was) => ({ ...was, coverPhone: busy }));
                        }}
                        onChange={(image) => {
                          // One that lands after the computer photo was
                          // removed is dropped, as the shut field could not
                          // remove it.
                          if (
                            image !== null &&
                            form.getValues("cover") === null
                          ) {
                            return;
                          }

                          field.onChange(image);
                        }}
                        purpose="cover"
                        sizes="(min-width: 768px) 20rem, 100vw"
                        value={field.value}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <TextPair form={form} names={["coverAltEs", "coverAltEn"]} />
          </section>
          {failed ? (
            <p className="text-sm text-destructive" role="alert">
              {copy.form.failed}
            </p>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button
            data-testid="promotion-form-submit"
            disabled={saving || waiting}
            type="submit"
          >
            {saving ? copy.form.pending : copy.form.submit}
          </Button>
        </div>
      </form>
    </Form>
  );
}

export { PromotionForm };
