import { absoluteUrl } from "@/lib/seo/origin";

/** An article as `sharePhotos` reads it: its photo, and if it can be bought. */
interface ShownArticle {
  cover: { url: string } | null;
  isAvailable: boolean;
}

/** At most this many photos show a page without a cover: four. */
export const SHARE_PHOTOS_MAX = 4;

/**
 * The photos that show a page of articles without a cover of its own, a
 * promotion's (FER-099: its share card draws them) or a list's (FER-096):
 * the first photo of each of its articles that can be bought, in the page's
 * order, at most four. A sold-out article is on the page, but never shows
 * it.
 */
export function sharePhotos(articles: readonly ShownArticle[]): string[] {
  return articles
    .flatMap((article) =>
      article.isAvailable && article.cover ? [article.cover.url] : []
    )
    .slice(0, SHARE_PHOTOS_MAX);
}

/**
 * The images that show a page of articles to search engines, as absolute
 * addresses: its cover, else its articles' photos (`sharePhotos`).
 */
export function pageImages({
  articles,
  cover,
}: {
  articles: readonly ShownArticle[];
  cover: { computer: { url: string } } | null;
}): string[] {
  return (cover ? [cover.computer.url] : sharePhotos(articles)).map((url) =>
    absoluteUrl(url)
  );
}
