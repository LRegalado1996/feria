import "server-only";
import type { Locale } from "@/lib/i18n/config";

import { policies as en } from "./en/policies";
import { policies as es } from "./es/policies";
import type { PoliciesCopy } from "./es/policies";

export type {
  PoliciesCopy,
  PolicyCopy,
  PolicySectionCopy,
} from "./es/policies";

const POLICIES = { en, es } satisfies Record<Locale, PoliciesCopy>;

/**
 * The words of the store's policy pages (FER-103) in `locale`. Server-only,
 * and apart from `getDictionary()`: the dictionary is handed whole to the
 * browser on every page, and these are three pages' whole text, which only
 * those pages' server render reads.
 */
export function getPolicies(locale: Locale): PoliciesCopy {
  return POLICIES[locale];
}
