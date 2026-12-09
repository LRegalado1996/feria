import { ArrowRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useId } from "react";

import { StoreEyebrow } from "@/app/_components/atoms/store-eyebrow";
import type { Dictionary } from "@/content";
import type { PoliciesCopy } from "@/content/es/policies";
import {
  CONTACT_PATH,
  POLICY_PATHS,
  type PolicyKey,
} from "@/lib/catalog/paths";
import type { Locale } from "@/lib/i18n/config";
import { localizePath } from "@/lib/i18n/paths";
import {
  policyValues,
  TERMS_UPDATED_AT,
  TERMS_UPDATED_ON,
} from "@/lib/policy/policy";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils/format";
import { formatLocalPhone } from "@/lib/utils/phone";

export interface StorePolicyProps {
  className?: string;
  /** The policy pages' words, in the page's language. */
  copy: PoliciesCopy;
  locale: Locale;
  /** Which of the three pages this is. */
  policy: PolicyKey;
  /**
   * The words the page shares with the rest of the store: the pages'
   * titles, the footer's name for their block ("Ayuda") and its link to
   * the contact page.
   */
  shell: Pick<
    Dictionary["storefront"]["shell"],
    "contactPage" | "help" | "newTab" | "policies"
  >;
  /** What the store's settings say; the number may be unset. */
  store: { name: string; whatsappNumber: string | null };
}

/** The pages in the order the footer lists them. */
const POLICIES = ["shipping", "exchanges", "terms"] as const;

/** A `{name}` in a sentence, kept by the split that finds it. */
const TOKEN = /(\{\w+\})/u;

// A link in a sentence: underlined, since color alone would not say it.
const TEXT_LINK_CLASS =
  "font-semibold underline underline-offset-4 hover:no-underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-store-foreground";

/**
 * `template` with each `{name}` replaced by its value, which may be a link:
 * the words a sentence is made of, in order. A name with no value stays as
 * written, like `interpolate()`: a visible gap is a bug to fix, not a page
 * to crash.
 */
function fill(template: string, values: Record<string, ReactNode>) {
  let offset = 0;

  return (
    template
      .split(TOKEN)
      // A sentence that starts or ends with a value splits into an empty
      // part beside it, which would share the value's place, and its key.
      .filter((part) => part !== "")
      .map((part) => {
        // Where the part starts in the sentence: no two parts share it.
        const key = offset;
        offset += part.length;
        const name = TOKEN.test(part) ? part.slice(1, -1) : null;

        return (
          <Fragment key={key}>
            {name !== null && Object.hasOwn(values, name) ? values[name] : part}
          </Fragment>
        );
      })
  );
}

/**
 * One of the store's policy pages (FER-103): shipping, exchanges or the
 * terms and conditions. Lucas's own words, placed as he approved them, in
 * the store's look and made to be read: under the store's name the page's
 * one `h1` and its opening line, then a column of text held to a readable
 * line (65 characters) with each section under its `h2`, hairlines between
 * them; beside it on a computer, and after it on a phone, the page's last
 * line on the moss (how to write to the store) and, on the grey tile, the
 * way to the other two pages and to the contact page.
 *
 * The store's name and its WhatsApp come from its settings. Where a
 * sentence names the number it is a link to the chat, written as people
 * here write it; a store with no number keeps the sentence without it.
 * The figures (the exchange window, the free delivery's amount) come from
 * `policyValues`, the amount written as every price on the site. Nothing
 * here needs a script: a crawler reads every word in the HTML.
 */
function StorePolicy({
  className,
  copy,
  locale,
  policy,
  shell,
  store,
}: StorePolicyProps) {
  const helpId = useId();
  const page = copy.pages[policy];
  const pageLink = (key: PolicyKey, words: string) => (
    <Link
      className={TEXT_LINK_CLASS}
      href={localizePath(POLICY_PATHS[key], locale)}
    >
      {words}
    </Link>
  );
  const textValues = {
    ...policyValues(locale),
    date: (
      <time dateTime={TERMS_UPDATED_ON}>
        {formatDate(TERMS_UPDATED_AT, locale)}
      </time>
    ),
    store: store.name,
  };
  /** The values of a sentence, its links drawn for the surface it is on. */
  const valuesOn = (surface: "moss" | "page") => ({
    ...textValues,
    atWhatsapp: store.whatsappNumber
      ? fill(copy.atWhatsapp, {
          whatsapp: (
            <a
              className={cn(
                // A taller target than its line, without moving the line.
                "py-3 font-semibold whitespace-nowrap tabular-nums underline underline-offset-4 hover:no-underline focus-visible:outline-3 focus-visible:outline-offset-2",
                surface === "moss"
                  ? "text-store-accent focus-visible:outline-store-accent"
                  : "focus-visible:outline-store-foreground"
              )}
              data-testid="store-policy-whatsapp"
              // wa.me takes the number as digits only.
              href={`https://wa.me/${store.whatsappNumber.replaceAll(/\D/gu, "")}`}
              rel="noopener noreferrer"
              target="_blank"
            >
              {formatLocalPhone(store.whatsappNumber)}
              <span className="sr-only"> {shell.newTab}</span>
            </a>
          ),
        })
      : "",
    contactPage: (
      <Link
        className={TEXT_LINK_CLASS}
        href={localizePath(CONTACT_PATH, locale)}
      >
        {copy.links.contactPage}
      </Link>
    ),
    exchangesPage: pageLink("exchanges", copy.links.exchangesPage),
    shippingPage: pageLink("shipping", copy.links.shippingPage),
  });
  const onPage = valuesOn("page");
  const others = [
    ...POLICIES.filter((key) => key !== policy).map((key) => ({
      href: localizePath(POLICY_PATHS[key], locale),
      key,
      name: shell.policies[key],
    })),
    {
      href: localizePath(CONTACT_PATH, locale),
      key: "contact",
      name: shell.contactPage,
    },
  ];

  return (
    <div
      className={cn(
        "mx-auto w-full max-w-7xl px-4 py-10 text-store-foreground md:px-7 md:py-16",
        className
      )}
      data-policy={policy}
      data-slot="store-policy"
      data-testid="store-policy"
    >
      <header className="flex flex-col items-start gap-4">
        <StoreEyebrow>{store.name}</StoreEyebrow>
        <h1 className="font-display store-display-page leading-display font-extrabold uppercase">
          {shell.policies[policy]}
        </h1>
        {page.updated ? (
          <p
            className="text-sm text-store-muted"
            data-testid="store-policy-updated"
          >
            {fill(page.updated, onPage)}
          </p>
        ) : null}
        <p
          className="max-w-prose text-base text-store-muted md:text-lg"
          data-testid="store-policy-lead"
        >
          {fill(page.lead, onPage)}
        </p>
      </header>
      <div className="mt-8 grid items-start gap-10 md:mt-12 lg:grid-cols-[minmax(0,65ch)_minmax(0,22rem)] lg:justify-between lg:gap-16">
        <div
          className="flex max-w-prose min-w-0 flex-col"
          data-slot="store-policy-text"
          data-testid="store-policy-text"
        >
          {page.sections.map((section) => (
            <section
              className="border-t border-store-line py-6 first:border-t-0 first:pt-0 last:pb-0 md:py-8"
              key={section.id}
            >
              {/* Under the sticky header when its address is followed. */}
              <h2
                className="scroll-mt-28 font-display store-display-section leading-display font-extrabold wrap-break-word uppercase"
                id={section.id}
              >
                {fill(section.title, onPage)}
              </h2>
              {section.body.map((block) =>
                typeof block === "string" ? (
                  <p className="mt-3 text-base leading-relaxed" key={block}>
                    {fill(block, onPage)}
                  </p>
                ) : (
                  <ul
                    className="mt-3 flex list-disc flex-col gap-2 pl-5 text-base leading-relaxed marker:text-store-muted"
                    key={block.join("\n")}
                  >
                    {block.map((item) => (
                      <li key={item}>{fill(item, onPage)}</li>
                    ))}
                  </ul>
                )
              )}
            </section>
          ))}
        </div>
        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-28 lg:gap-6">
          {page.closing ? (
            <div
              className="flex min-w-0 flex-col items-start gap-4 bg-store-contrast p-5 text-store-background md:p-8"
              data-slot="store-policy-closing"
              data-testid="store-policy-closing"
            >
              <MessageCircle
                aria-hidden="true"
                className="size-6 text-store-accent"
              />
              <p className="text-base leading-relaxed">
                {fill(page.closing, valuesOn("moss"))}
              </p>
            </div>
          ) : null}
          <nav
            aria-labelledby={helpId}
            className="min-w-0 bg-store-surface p-5 md:p-8"
            data-slot="store-policy-help"
            data-testid="store-policy-help"
          >
            <h2
              className="font-display text-xs leading-tight font-extrabold text-store-muted uppercase"
              id={helpId}
            >
              {shell.help}
            </h2>
            <ul className="mt-2 flex flex-col">
              {others.map((entry) => (
                <li
                  className="border-t border-store-line first:border-t-0"
                  key={entry.key}
                >
                  <Link
                    className="flex min-h-13 items-center justify-between gap-3 font-display text-xs leading-tight font-extrabold wrap-break-word uppercase hover:underline hover:underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-store-foreground"
                    href={entry.href}
                  >
                    {entry.name}
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>
    </div>
  );
}

export { StorePolicy };
