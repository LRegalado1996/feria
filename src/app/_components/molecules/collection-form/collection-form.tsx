"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";

import { Input } from "@/app/_components/atoms/input";
import {
  CollectionArticles,
  type CollectionArticlesArticle,
} from "@/app/_components/molecules/collection-articles";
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
import { useDictionary } from "@/lib/hooks/i18n";
import { interpolate } from "@/lib/i18n/interpolate";
import {
  type CollectionFormFields,
  type CollectionFormValues,
  createCollectionFormSchema,
  type UpdateCollectionValues,
} from "@/lib/schemas/collection";
import { cn } from "@/lib/utils";

/** A list as `collection.get` reads it, as far as its form needs. */
export interface CollectionFormCollection {
  /** Every article of the store, which the list's articles are picked from. */
  catalog: readonly CollectionArticlesArticle[];
  cover: { computer: CoverImage | null; phone: CoverImage | null };
  coverAltEn: string | null;
  coverAltEs: string | null;
  descriptionEn: string | null;
  descriptionEs: string | null;
  id: number;
  isPublished: boolean;
  nameEn: string | null;
  nameEs: string;
  /** The list's articles, in its order. */
  productIds: readonly number[];
  seoDescriptionEn: string | null;
  seoDescriptionEs: string | null;
  seoTitleEn: string | null;
  seoTitleEs: string | null;
  slug: string;
}

/**
 * How a save ended: saved, refused for its address, refused for an article
 * the store no longer has, or failed.
 */
export type CollectionFormOutcome = "failed" | "missing" | "saved" | "taken";

export interface CollectionFormProps {
  className?: string;
  collection: CollectionFormCollection;
  /** The form's id: the screen's save button, in its top bar, submits it. */
  id: string;
  /** Says whether a photo is on its way, which holds the save. */
  onBusyChange?: (busy: boolean) => void;
  /** Saves the edit; answers how it ended. A failure keeps what was typed. */
  onSave: (values: UpdateCollectionValues) => Promise<CollectionFormOutcome>;
}

type CollectionFormApi = UseFormReturn<
  CollectionFormFields,
  unknown,
  CollectionFormValues
>;

/** The text fields, each a pair: Spanish first, then English. */
type TextPairNames =
  | readonly ["coverAltEs", "coverAltEn"]
  | readonly ["descriptionEs", "descriptionEn"]
  | readonly ["nameEs", "nameEn"]
  | readonly ["seoDescriptionEs", "seoDescriptionEn"]
  | readonly ["seoTitleEs", "seoTitleEn"];

const TEXTAREA_CLASS =
  "min-h-20 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40";

/** The form's fields for the list as last read. */
function fieldsOf(collection: CollectionFormCollection): CollectionFormFields {
  return {
    cover: collection.cover.computer,
    coverAltEn: collection.coverAltEn ?? "",
    coverAltEs: collection.coverAltEs ?? "",
    coverPhone: collection.cover.phone,
    descriptionEn: collection.descriptionEn ?? "",
    descriptionEs: collection.descriptionEs ?? "",
    isPublished: collection.isPublished,
    nameEn: collection.nameEn ?? "",
    nameEs: collection.nameEs,
    products: collection.productIds.map((productId) => ({ productId })),
    seoDescriptionEn: collection.seoDescriptionEn ?? "",
    seoDescriptionEs: collection.seoDescriptionEs ?? "",
    seoTitleEn: collection.seoTitleEn ?? "",
    seoTitleEs: collection.seoTitleEs ?? "",
    slug: collection.slug,
  };
}

/** Whether the form still holds the image the list had. */
function sameImage(
  image: { url: string } | null,
  stored: { url: string } | null
) {
  return image?.url === stored?.url;
}

/** One card of the form, named by its heading. */
function FormCard({ children, title }: { children: ReactNode; title: string }) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-5 rounded-lg border bg-card p-4 text-card-foreground md:p-6"
    >
      <h2 className="text-base font-semibold" id={headingId}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A pair of text fields, Spanish then English, each in its language. */
function TextPair({
  form,
  multiline = false,
  names,
  rows = 2,
}: {
  form: CollectionFormApi;
  multiline?: boolean;
  names: TextPairNames;
  rows?: number;
}) {
  const { lists: copy } = useDictionary();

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
 * A list's editor form (FER-095), saved whole from the screen's top bar
 * (`id`), in three cards: the list (its names, its address, made from the
 * Spanish name and editable, and whether it is published); its page (the
 * intro text, the cover, a computer photo and an optional phone one with
 * what they show, and the texts for search engines, each in both
 * languages); and its articles in their order (`CollectionArticles`). It
 * follows every read of the list, keeping what this admin is changing. A
 * photo still uploading holds the save; only an image that changed is
 * sent. A save refused for its address says so under it, with focus there;
 * how any other save ended is the screen's to say.
 */
function CollectionForm({
  className,
  collection,
  id,
  onBusyChange,
  onSave,
}: CollectionFormProps) {
  const { lists: copy } = useDictionary();
  // Its own flag, not the form's `isSubmitting`: a newer read resets the
  // form while a save travels, and a reset clears `isSubmitting`.
  const [saving, setSaving] = useState(false);
  const form = useForm<CollectionFormFields, unknown, CollectionFormValues>({
    defaultValues: fieldsOf(collection),
    resolver: zodResolver(createCollectionFormSchema(copy.validation)),
  });
  // The list as last read: a save sends an image only when the form changed
  // it from this one, and rebases on it once saved.
  const received = useRef(collection);
  const uploading = useRef({ cover: false, coverPhone: false });
  const [waiting, setWaiting] = useState(false);
  const [cover, slug] = useWatch({
    control: form.control,
    name: ["cover", "slug"],
  });
  const hasCover = cover !== null;

  // Follows every read of the stored list (another admin's save, this
  // admin's own coming back), keeping what this admin is changing and what a
  // refused save said: that save reads the list again right after it.
  useEffect(() => {
    received.current = collection;
    form.reset(fieldsOf(collection), {
      keepDirtyValues: true,
      keepErrors: true,
    });
  }, [form, collection]);

  const onUpload = (slot: "cover" | "coverPhone", busy: boolean) => {
    uploading.current = { ...uploading.current, [slot]: busy };
    const next = uploading.current.cover || uploading.current.coverPhone;
    setWaiting(next);
    onBusyChange?.(next);
  };

  const submit = async (values: CollectionFormValues) => {
    // The screen's button waits too; a submit that slips through (Enter in
    // a field) never sends a photo that is not there yet.
    if (waiting) {
      return;
    }

    setSaving(true);
    const stored = received.current;
    // The fields as sent: the form is shut while the save travels.
    const sent = form.getValues();
    let outcome: CollectionFormOutcome;

    try {
      outcome = await onSave({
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
        id: stored.id,
        isPublished: values.isPublished,
        nameEn: values.nameEn,
        nameEs: values.nameEs,
        productIds: values.products.map((row) => row.productId),
        seoDescriptionEn: values.seoDescriptionEn,
        seoDescriptionEs: values.seoDescriptionEs,
        seoTitleEn: values.seoTitleEn,
        seoTitleEs: values.seoTitleEs,
        slug: values.slug,
      });
    } catch (error) {
      // The caller answers its own failures; one that slips through is
      // still a failed save, never controls left waiting.
      reportError(error, { action: "Lists.save_list" });
      outcome = "failed";
    }

    // Open again before a refusal focuses its field: a shut field cannot
    // take focus.
    flushSync(() => {
      setSaving(false);
    });

    if (outcome === "taken") {
      form.setError(
        "slug",
        { message: copy.form.slugTaken },
        { shouldFocus: true }
      );
    }

    // What was saved is no longer this admin's edit: the clean start is
    // what was sent, until the save's own read comes back and the effect
    // above takes it. Never the list as last read: the read after the save
    // has not landed yet, and if it fails, a later save would write the
    // values from before this one back.
    if (outcome === "saved") {
      // The images this save left are what a later save compares with, so
      // removing one it just saved is sent even before the read is back.
      received.current = {
        ...received.current,
        cover: { computer: sent.cover, phone: sent.coverPhone },
      };
      form.reset(sent, { keepDirtyValues: false });
    }
  };

  return (
    <Form {...form}>
      <form
        aria-label={copy.form.heading}
        className={cn("min-w-0", className)}
        data-slot="collection-form"
        data-testid="collection-form"
        id={id}
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit(submit)(event);
        }}
      >
        <fieldset className="flex min-w-0 flex-col gap-5" disabled={saving}>
          <FormCard title={copy.form.heading}>
            <TextPair form={form} names={["nameEs", "nameEn"]} />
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
              name="isPublished"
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
                    {copy.fields.isPublished}
                  </FormLabel>
                  <FormDescription className="col-span-2">
                    {copy.fields.isPublishedHint}
                  </FormDescription>
                </FormItem>
              )}
            />
          </FormCard>
          <FormCard title={copy.form.pageHeading}>
            <TextPair
              form={form}
              multiline
              names={["descriptionEs", "descriptionEn"]}
              rows={5}
            />
            <p className="-mt-3 text-xs text-muted-foreground">
              {copy.fields.descriptionHint}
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
                          onUpload("cover", busy);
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
                          onUpload("coverPhone", busy);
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
            <TextPair form={form} names={["seoTitleEs", "seoTitleEn"]} />
            <TextPair
              form={form}
              multiline
              names={["seoDescriptionEs", "seoDescriptionEn"]}
            />
            <p className="-mt-3 text-xs text-muted-foreground">
              {copy.fields.seoHint}
            </p>
          </FormCard>
          <div className="rounded-lg border bg-card p-4 text-card-foreground md:p-6">
            <CollectionArticles
              catalog={collection.catalog}
              control={form.control}
            />
          </div>
        </fieldset>
      </form>
    </Form>
  );
}

export { CollectionForm };
