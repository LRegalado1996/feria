import type { Locale } from "@/lib/i18n/config";
import { excerpt } from "@/lib/seo/article-metadata";
import type { CollectionPage } from "@/server/services/collection-page";

/**
 * What a published list is, in its admin's words (FER-096), the same
 * wherever they are read: its page's metadata and structured data, and
 * `llms.txt`. Its description for search engines (in the language its name
 * is in, as a page's, FER-060), else the start of its intro text, on one
 * line and cut at a word to a search result's length (`excerpt`); `""` when
 * it has neither. An intro only in the other language shows on its page, but
 * search engines are not told it, as a promotion's lead (FER-099).
 */
export function collectionLead(
  list: Pick<CollectionPage, "description" | "seoDescription">,
  locale: Locale
): string {
  if (list.seoDescription) {
    return list.seoDescription;
  }

  return list.description?.lang === locale
    ? excerpt(list.description.text)
    : "";
}
