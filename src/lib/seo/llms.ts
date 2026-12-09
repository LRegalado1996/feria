import type { Dictionary } from "@/content/es";
import { articlePath, CONTACT_PATH, promotionPath } from "@/lib/catalog/paths";
import { catalogHref, EMPTY_CATALOG_QUERY } from "@/lib/catalog/query";
import type { Locale } from "@/lib/i18n/config";
import { localizePath } from "@/lib/i18n/paths";
import { pickTranslation } from "@/lib/i18n/pick-translation";
import { absoluteUrl } from "@/lib/seo/origin";
import { type Currency, formatPrice } from "@/lib/utils/format";
import type { IndexableArticle, IndexableStore } from "@/server/services/seo";

export interface StoreLlmsInput {
  articles: Pick<IndexableArticle, "priceAmount" | "slug" | "titles">[];
  categories: { name: string; path: string }[];
  /**
   * The published lists that hold a published article (FER-096), each with
   * what it is, in the file's language (`collectionLead`).
   */
  collections: { description: string; name: string; path: string }[];
  copy: Dictionary["seo"]["llms"];
  currencyCode: Currency;
  locale: Locale;
  origin: string;
  /** The published pages built from sections but the home (FER-060). */
  pages: { name: string; path: string }[];
  /**
   * The store's policy pages (FER-103: shipping, exchanges, terms), each
   * with what it says, in the file's language: its page's description.
   */
  policies: { description: string; name: string; path: string }[];
  /**
   * The promotions running now, each with its page (FER-093) and what it
   * is, in the file's language (FER-099: `promotionSearchTexts`).
   */
  promotions: { description: string; name: string; slug: string }[];
  store: Pick<IndexableStore, "name" | "translations">;
}

/** `text` on one line: a list item ends at a line break. */
function oneLine(text: string) {
  return text.replaceAll(/\s+/gu, " ").trim();
}

/** Text safe inside a Markdown link's brackets, on one line. */
function linkText(text: string) {
  return oneLine(text).replaceAll(/([\\[\]])/gu, "\\$1");
}

/** `link`, then what it leads to on the same line, if anything is said. */
function withAbout(link: string, description: string) {
  const about = oneLine(description);

  return about === "" ? link : `${link}: ${about}`;
}

function section(title: string, lines: string[]) {
  return lines.length > 0 ? [`## ${title}`, "", ...lines, ""] : [];
}

/**
 * The store's `llms.txt` (llmstxt.org) in `locale`: the store's name as the
 * one H1, its tagline as the blockquote summary, its description, then
 * links to its categories' and groups' pages (FER-043), to its published
 * lists (FER-096), to its published pages built from sections (FER-060), to
 * its running promotions' pages (FER-093) and to every published article
 * with its price, then to its shipping, exchanges and terms pages
 * (FER-103). A list, a promotion or a policy page is followed by what it
 * is, on one line (FER-099: "Llevá 3 artículos por $ 600"). Generated from
 * the same rows and words as the pages, so it never drifts from them.
 */
export function buildStoreLlms({
  articles,
  categories,
  collections,
  copy,
  currencyCode,
  locale,
  origin,
  pages,
  policies,
  promotions,
  store,
}: StoreLlmsInput): string {
  const url = (path: string) => absoluteUrl(path, origin);
  const texts = pickTranslation(store.translations, locale);
  const tagline = texts?.tagline.replaceAll(/\s+/gu, " ").trim() ?? "";
  const description = texts?.description.trim() ?? "";
  const otherLocale: Locale = locale === "es" ? "en" : "es";

  return [
    `# ${store.name}`,
    "",
    ...(tagline === "" ? [] : [`> ${tagline}`, ""]),
    ...(description === "" ? [] : [description, ""]),
    ...section(
      copy.categories,
      categories.map(
        (entry) =>
          `- [${linkText(entry.name)}](${url(localizePath(entry.path, locale))})`
      )
    ),
    ...section(
      copy.collections,
      collections.map((entry) =>
        withAbout(
          `- [${linkText(entry.name)}](${url(localizePath(entry.path, locale))})`,
          entry.description
        )
      )
    ),
    ...section(
      copy.pages,
      pages.map(
        (entry) =>
          `- [${linkText(entry.name)}](${url(localizePath(entry.path, locale))})`
      )
    ),
    ...section(
      copy.promotions,
      promotions.map((entry) =>
        withAbout(
          `- [${linkText(entry.name)}](${url(
            localizePath(promotionPath(entry.slug), locale)
          )})`,
          entry.description
        )
      )
    ),
    ...section(
      copy.articles,
      articles.map((article) => {
        const title = pickTranslation(article.titles, locale)?.title ?? "";
        const link = `- [${linkText(title)}](${url(
          localizePath(articlePath(article.slug), locale)
        )})`;

        return article.priceAmount === null
          ? link
          : `${link}: ${formatPrice(article.priceAmount, currencyCode, locale)}`;
      })
    ),
    ...section(
      copy.help,
      policies.map((entry) =>
        withAbout(
          `- [${linkText(entry.name)}](${url(localizePath(entry.path, locale))})`,
          entry.description
        )
      )
    ),
    ...section("Optional", [
      `- [${copy.catalog}](${url(catalogHref(locale, EMPTY_CATALOG_QUERY))})`,
      `- [${copy.contact}](${url(localizePath(CONTACT_PATH, locale))})`,
      `- [${copy.otherLanguage}](${url(
        localizePath("/llms.txt", otherLocale)
      )})`,
    ]),
  ].join("\n");
}
