import type { Locale } from "@/lib/i18n/config";
import { excerpt } from "@/lib/seo/article-metadata";
import type { CollectionPage } from "@/server/services/collection-page";

/**
 * What a published list is, in its admin's words (FER-096), the same
 * wherever they are read: its page's metadata and structured data, and
 * `llms.txt`. Its description for search engines, else the start of its
 * intro text, on one line and cut at a word to a search result's length
 * (`excerpt`); `""` when it has neither in `locale`. Words only in the other
 * language show on its page, marked so, but search engines are not told
 * them, as a promotion's lead (FER-099): the list's texts for them are in
 * its name's language (`lang`), Spanish on the English page of a list with
 * no English name.
 */
export function collectionLead(
  list: Pick<CollectionPage, "description" | "lang" | "seoDescription">,
  locale: Locale
): string {
  if (list.seoDescription && list.lang === locale) {
    return list.seoDescription;
  }

  return list.description?.lang === locale
    ? excerpt(list.description.text)
    : "";
}
