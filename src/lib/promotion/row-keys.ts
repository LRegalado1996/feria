/** What an order keeps of one of its promotions to name it (FER-091). */
interface PromotionWords {
  bundlePriceAmount: number | null;
  bundleQuantity: number | null;
  name: string;
}

/**
 * An order's promotions, each with a key of its own made of its words:
 * two promotions of one name and rule in one order are two rows (the
 * second "…|2"), and no row's id reaches the page.
 */
export function withRowKeys<T extends PromotionWords>(
  rows: readonly T[]
): (T & { key: string })[] {
  const seen = new Map<string, number>();

  return rows.map((row) => {
    const words = `${row.name}|${String(row.bundleQuantity)}|${String(row.bundlePriceAmount)}`;
    const nth = (seen.get(words) ?? 0) + 1;
    seen.set(words, nth);

    return { ...row, key: `${words}|${String(nth)}` };
  });
}
