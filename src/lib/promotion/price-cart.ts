/**
 * One line of a cart or an order as it is priced: its article, how many,
 * and what one costs, in minor units of the store's currency.
 */
export interface PricedLine {
  productId: number;
  quantity: number;
  unitPriceAmount: number;
}

/**
 * A running promotion of the "N articles for $ X" kind (FER-090): how many
 * articles make one combo, what the combo costs, and which articles it
 * holds.
 */
export interface BundleRule {
  bundlePriceAmount: number;
  bundleQuantity: number;
  id: number;
  productIds: readonly number[];
}

/** A promotion the price applied: how many combos, and what it took off. */
export interface AppliedPromotion {
  bundles: number;
  /** Always more than 0: a combo that saves nothing is never made. */
  discountAmount: number;
  promotionId: number;
}

/**
 * A promotion one more of its articles would give another combo of: how
 * many combos the shopper would then have (FER-091's message).
 */
export interface PromotionNudge {
  bundles: number;
  promotionId: number;
}

/** What a cart comes to (FER-091). */
export interface CartPrice {
  /** By promotion id. */
  applied: AppliedPromotion[];
  /** By promotion id. */
  nudges: PromotionNudge[];
  subtotalAmount: number;
  totalAmount: number;
}

/**
 * How many ways of sharing the units several promotions could each take
 * are weighed before giving up on the best one: far past any cart the caps
 * allow in practice (`ORDER_ITEMS_MAX`, `ORDER_QUANTITY_MAX`).
 */
export const PRICING_SEARCH_MAX = 5000;

/** Units of one price that the same promotions could take. */
interface UnitGroup {
  count: number;
  /** Indexes into the rules the price weighs. */
  eligible: number[];
  price: number;
}

/** What one promotion makes of the units it was given. */
interface RuleOutcome {
  bundles: number;
  /** The dearest of its units, what one more of them could cost. */
  dearestAmount: number;
  discountAmount: number;
  /** What the units no combo took cost together. */
  leftoverAmount: number;
  /** The units it holds, combos and left over alike. */
  units: number;
}

/**
 * The prices from the highest, for the combos to take the dearest units:
 * each combo costs the same whichever it holds, so the dearest save most.
 */
function dearestFirst(prices: readonly number[]): number[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- a copy of our own; `toSorted` is missing from the Safari of the older iPhones shoppers carry (1 here)
  return [...prices].sort((a, b) => b - a);
}

/**
 * What a promotion makes of `prices`: combos of its quantity from the
 * dearest units, as long as a combo costs less than its units do; the rest
 * pay their own price.
 */
function ruleOutcome(rule: BundleRule, prices: readonly number[]): RuleOutcome {
  const sorted = dearestFirst(prices);
  let bundles = 0;
  let discountAmount = 0;

  for (
    let start = 0;
    start + rule.bundleQuantity <= sorted.length;
    start += rule.bundleQuantity
  ) {
    const worth = sorted
      .slice(start, start + rule.bundleQuantity)
      .reduce((sum, price) => sum + price, 0);

    // Combos further on cost the same and hold cheaper units: none saves.
    if (worth <= rule.bundlePriceAmount) {
      break;
    }

    bundles += 1;
    discountAmount += worth - rule.bundlePriceAmount;
  }

  return {
    bundles,
    dearestAmount: sorted[0] ?? 0,
    discountAmount,
    leftoverAmount: sorted
      .slice(bundles * rule.bundleQuantity)
      .reduce((sum, price) => sum + price, 0),
    units: sorted.length,
  };
}

/**
 * Whether one more of a promotion's articles would make one more combo
 * that saves: its units are one short of a combo, every full combo saves,
 * and the short one would save with another of its dearest article.
 */
function isOneShort(rule: BundleRule, outcome: RuleOutcome): boolean {
  return (
    outcome.units % rule.bundleQuantity === rule.bundleQuantity - 1 &&
    outcome.bundles === Math.floor(outcome.units / rule.bundleQuantity) &&
    outcome.leftoverAmount + outcome.dearestAmount > rule.bundlePriceAmount
  );
}

/** The units of `groups`, as the prices each rule was given. */
function pricesByRule(
  rules: readonly BundleRule[],
  groups: readonly UnitGroup[],
  shares: readonly (readonly number[])[]
): number[][] {
  const prices: number[][] = rules.map(() => []);

  for (const [index, group] of groups.entries()) {
    const share = shares[index] ?? [];

    for (const [position, rule] of group.eligible.entries()) {
      const taken = share[position] ?? 0;

      for (let unit = 0; unit < taken; unit += 1) {
        prices[rule]?.push(group.price);
      }
    }
  }

  return prices;
}

/** Every way to share `count` units among `ways` promotions. */
function splits(count: number, ways: number): number[][] {
  if (ways === 1) {
    return [[count]];
  }

  const all: number[][] = [];

  for (let first = count; first >= 0; first -= 1) {
    for (const rest of splits(count - first, ways - 1)) {
      all.push([first, ...rest]);
    }
  }

  return all;
}

/** How many ways there are to share `count` units among `ways`, capped. */
function splitCount(count: number, ways: number, cap: number): number {
  // C(count + ways - 1, ways - 1), stopped once past the cap.
  let total = 1;

  for (let step = 1; step < ways; step += 1) {
    total = (total * (count + step)) / step;

    if (total > cap) {
      return cap + 1;
    }
  }

  return total;
}

/**
 * The share of every group's units among the promotions it could join that
 * saves the shopper most (Lucas, 2026-11-26: an article in two promotions
 * takes the best one). Every share is weighed while there are at most
 * `PRICING_SEARCH_MAX`; past that, each group goes whole to the first
 * promotion it could join, by id: a cart no shopper puts together.
 */
function bestShares(
  rules: readonly BundleRule[],
  groups: readonly UnitGroup[]
): number[][] {
  let ways = 1;

  for (const group of groups) {
    ways *= splitCount(group.count, group.eligible.length, PRICING_SEARCH_MAX);

    if (ways > PRICING_SEARCH_MAX) {
      return groups.map((group) =>
        group.eligible.map((_, position) => (position === 0 ? group.count : 0))
      );
    }
  }

  const options = groups.map((group) =>
    splits(group.count, group.eligible.length)
  );
  // Any share saves 0 or more: the first one weighed replaces this.
  const best = { discount: -1, shares: [] as number[][] };
  const chosen: number[][] = [];

  const visit = (index: number) => {
    if (index === groups.length) {
      const prices = pricesByRule(rules, groups, chosen);
      const discount = rules.reduce(
        (sum, rule, position) =>
          sum + ruleOutcome(rule, prices[position] ?? []).discountAmount,
        0
      );

      // The first of equal savings stays: the same cart always prices the
      // same way.
      if (discount > best.discount) {
        best.discount = discount;
        best.shares = chosen.map((share) => [...share]);
      }

      return;
    }

    for (const option of options[index] ?? []) {
      chosen[index] = option;
      visit(index + 1);
    }
  };

  visit(0);

  return best.shares;
}

/**
 * What a cart comes to under the running promotions (FER-091), the one
 * resolver both the cart's preview and the order's commit call, so the
 * server's answer is the cart's (docs/agents/database.md § Multi-step
 * writes). Each promotion makes combos of its quantity from the dearest of
 * its articles in the cart, mixed as they come, the same article repeated
 * too, while a combo costs less than its units; whatever is left over pays
 * its own price. An article several promotions hold goes where it saves
 * most. A promotion one article short of another combo that would save is
 * a nudge (`isOneShort`): one more of its articles makes one more combo.
 */
export function priceCart(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): CartPrice {
  const subtotalAmount = lines.reduce(
    (sum, line) => sum + line.unitPriceAmount * line.quantity,
    0
  );
  const held = rules.filter((rule) =>
    lines.some((line) => rule.productIds.includes(line.productId))
  );
  // By id, so a cart past the search's cap always prices the same way.
  // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array of our own; `toSorted` is missing from the Safari of the older iPhones shoppers carry (3 here)
  const usable = held.sort((a, b) => a.id - b.id);
  const groups = new Map<string, UnitGroup>();

  for (const line of lines) {
    const eligible = usable.flatMap((rule, index) =>
      rule.productIds.includes(line.productId) ? [index] : []
    );

    if (eligible.length > 0) {
      const key = `${String(line.unitPriceAmount)}:${eligible.join(",")}`;
      const group = groups.get(key);

      if (group) {
        group.count += line.quantity;
      } else {
        groups.set(key, {
          count: line.quantity,
          eligible,
          price: line.unitPriceAmount,
        });
      }
    }
  }

  const unitGroups = [...groups.values()];
  const prices = pricesByRule(
    usable,
    unitGroups,
    bestShares(usable, unitGroups)
  );
  const outcomes = usable.map((rule, index) => ({
    outcome: ruleOutcome(rule, prices[index] ?? []),
    rule,
  }));
  const byId = (a: { promotionId: number }, b: { promotionId: number }) =>
    a.promotionId - b.promotionId;
  const applied = outcomes
    .filter(({ outcome }) => outcome.bundles > 0)
    .map(({ outcome, rule }) => ({
      bundles: outcome.bundles,
      discountAmount: outcome.discountAmount,
      promotionId: rule.id,
    }));
  const nudges = outcomes
    .filter(({ outcome, rule }) => isOneShort(rule, outcome))
    .map(({ outcome, rule }) => ({
      bundles: outcome.bundles + 1,
      promotionId: rule.id,
    }));

  return {
    // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array of our own; `toSorted` is missing from the Safari of the older iPhones shoppers carry (2 here)
    applied: applied.sort(byId),
    // oxlint-disable-next-line unicorn/no-array-sort -- as above
    nudges: nudges.sort(byId),
    subtotalAmount,
    totalAmount:
      subtotalAmount -
      applied.reduce((sum, promotion) => sum + promotion.discountAmount, 0),
  };
}
