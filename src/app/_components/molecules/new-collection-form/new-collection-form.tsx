"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/app/_components/atoms/button";
import { Input } from "@/app/_components/atoms/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/app/_components/molecules/form";
import { reportError } from "@/lib/errors/client";
import { useDictionary } from "@/lib/hooks/i18n";
import {
  type CreateCollectionValues,
  createNewCollectionFormSchema,
  type NewCollectionFormFields,
} from "@/lib/schemas/collection";
import { cn } from "@/lib/utils";

export interface NewCollectionFormProps {
  className?: string;
  onCancel: () => void;
  /** Creates the list; answers whether it did. A failure keeps what was typed. */
  onSave: (values: CreateCollectionValues) => Promise<"failed" | "saved">;
}

const EMPTY: NewCollectionFormFields = { nameEn: "", nameEs: "" };

/**
 * A new list (FER-095): its name in Spanish and, optionally, English. The
 * rest (articles, address, cover, texts) waits for its screen. A failure
 * keeps everything typed and says so.
 */
function NewCollectionForm({
  className,
  onCancel,
  onSave,
}: NewCollectionFormProps) {
  const { lists: copy } = useDictionary();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useForm<
    NewCollectionFormFields,
    unknown,
    CreateCollectionValues
  >({
    defaultValues: EMPTY,
    resolver: zodResolver(createNewCollectionFormSchema(copy.validation)),
  });

  const submit = async (values: CreateCollectionValues) => {
    setFailed(false);
    setSaving(true);
    let outcome: "failed" | "saved";

    try {
      outcome = await onSave(values);
    } catch (error) {
      // The caller answers its own failures; one that slips through is
      // still a failed save, said here, never controls left waiting.
      reportError(error, { action: "Lists.create_list" });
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
        data-slot="new-collection-form"
        data-testid="new-collection-form"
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
          {failed ? (
            <p className="text-sm text-destructive" role="alert">
              {copy.create.failed}
            </p>
          ) : null}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button
            data-testid="new-collection-submit"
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

export { NewCollectionForm };
