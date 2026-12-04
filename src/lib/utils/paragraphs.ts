/**
 * A text the admin writes freely, as its paragraphs: one per blank line,
 * each trimmed, none empty, the lines inside one kept for the page to
 * break (`whitespace-pre-line`). Each carries a key of its own, its words
 * and how often those came before, since a paragraph may be written twice.
 * An article's description (FER-024), a promotion's terms (FER-093) and a
 * list's intro (FER-096) are read this way.
 */
export function paragraphsOf(text: string): { key: string; text: string }[] {
  const seen = new Map<string, number>();

  return text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
    .map((paragraph) => {
      const count = seen.get(paragraph) ?? 0;
      seen.set(paragraph, count + 1);

      return { key: `${String(count)}:${paragraph}`, text: paragraph };
    });
}
