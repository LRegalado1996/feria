"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Button } from "@/app/_components/atoms/button";
import { Input } from "@/app/_components/atoms/input";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/app/_components/molecules/form";
import { reportError } from "@/lib/errors/client";
import { useDictionary, useLocale } from "@/lib/hooks/i18n";
import { bundleLabel } from "@/lib/promotion/labels";
import { PRICE_MINOR_UNITS } from "@/lib/schemas/catalog";
import {
  type CreatePromotionFormFields,
  type CreatePromotionValues,
  createCreatePromotionFormSchema,
} from "@/lib/schemas/promotion";
import { cn } from "@/lib/utils";
import { type Currency, formatCurrencySign } from "@/lib/utils/format";

export interface NewPromotionFormProps {
  className?: string;
  /** The store's currency, which the combo's price is typed in. */
  currency: Currency;
  onCancel: () => void;
  /** Creates the promotion; answers whether it did. A failure keeps what was typed. */
  onSave: (values: CreatePromotionValues) => Promise<"failed" | "saved">;
}

const EMPTY: CreatePromotionFormFields = {
  bundlePrice: null,
  bundleQuantity: 3,
  nameEn: "",
  nameEs: "",
};

/**
 * A new promotion (FER-090): its name in Spanish and, optionally, English,
 * and its rule, how many articles for what price, said back as the store
 * will show it ("3 x $ 600") once both are typed. The rest (articles, days,
 * page) waits for its editor. A failure keeps everything typed and says so.
 */
function NewPromotionForm({
  className,
  currency,
  onCancel,
  onSave,
}: NewPromotionFormProps) {
  const { promotions: copy } = useDictionary();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useForm<
    CreatePromotionFormFields,
    unknown,
    CreatePromotionValues
  >({
    defaultValues: EMPTY,
    resolver: zodResolver(createCreatePromotionFormSchema(copy.validation)),
  });
  const [bundlePrice, bundleQuantity] = useWatch({
    control: form.control,
    name: ["bundlePrice", "bundleQuantity"],
  });
  const sign = formatCurrencySign(currency, locale);
  const rule =
    bundlePrice === null || bundleQuantity === null
      ? ""
      : bundleLabel(
          {
            bundlePriceAmount: Math.round(bundlePrice * PRICE_MINOR_UNITS),
            bundleQuantity,
          },
          { currency, locale, template: copy.bundle }
        );

  const submit = async (values: CreatePromotionValues) => {
    setFailed(false);
    setSaving(true);
    let outcome: "failed" | "saved";

    try {
      outcome = await onSave(values);
    } catch (error) {
      // The caller answers its own failures; one that slips through is
      // still a failed save, said here, never controls left waiting.
      reportError(error, { action: "Promotions.create_promotion" });
      outcome = "failed";
    }

    setSaving(false);
    setFailed(outcome === "failed");
  };

  return (
    <Form {...form}>
      <form
        aria-label={copy.create.title}
        className={cn("flex min-w-0 flex-col gap-5", className)}
        data-slot="new-promotion-form"
        data-testid="new-promotion-form"
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit(submit)(event);
        }}
      >
        <fieldset className="flex min-w-0 flex-col gap-5" disabled={saving}>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["nameEs", "es"],
                ["nameEn", "en"],
              ] as const
            ).map(([name, lang]) => (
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
                      <Input
                        {...field}
                        autoComplete="off"
                        lang={lang}
                        required={name === "nameEs"}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </div>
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
                data-testid="new-promotion-rule"
              >
                {rule}
              </p>
            )}
          </div>
          {failed ? (
            <p className="text-sm text-destructive" role="alert">
              {copy.create.failed}
            </p>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button
            data-testid="new-promotion-submit"
            disabled={saving}
            type="submit"
          >
            {saving ? copy.create.pending : copy.create.submit}
          </Button>
          <Button
            disabled={saving}
            onClick={() => {
              onCancel();
            }}
            type="button"
            variant="ghost"
          >
            {copy.create.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}

export { NewPromotionForm };
