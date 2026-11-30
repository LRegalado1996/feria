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
 * are weighed, at most, to find the best one. Past it, the promotions
 * another one beats for the cart are left out first (`withoutBeaten`),
 * which never changes the price; when that is not enough, each kind of
 * article goes whole to one promotion (`bestShares`).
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
  discountAmount: number;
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

  return { bundles, discountAmount };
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

/** What the shopper saves when the rules take `shares` of the groups. */
function savingOf(
  rules: readonly BundleRule[],
  groups: readonly UnitGroup[],
  shares: readonly (readonly number[])[]
): number {
  const prices = pricesByRule(rules, groups, shares);

  return rules.reduce(
    (sum, rule, position) =>
      sum + ruleOutcome(rule, prices[position] ?? []).discountAmount,
    0
  );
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

/** How many shares of `groups` the search would weigh, capped. */
function shareCount(groups: readonly UnitGroup[]): number {
  let ways = 1;

  for (const group of groups) {
    ways *= splitCount(group.count, group.eligible.length, PRICING_SEARCH_MAX);

    if (ways > PRICING_SEARCH_MAX) {
      return PRICING_SEARCH_MAX + 1;
    }
  }

  return ways;
}

/** Whether one article costs less in `rule` than in `other` (price over quantity). */
function cheaperPerArticle(rule: BundleRule, other: BundleRule): boolean {
  return (
    rule.bundlePriceAmount * other.bundleQuantity <
    other.bundlePriceAmount * rule.bundleQuantity
  );
}

/**
 * Where in `group.eligible` the promotion that leaves each article cheapest
 * is (its price over its quantity, as FER-092's mark reads it), the oldest
 * on a tie.
 */
function cheapestPosition(
  rules: readonly BundleRule[],
  group: UnitGroup
): number {
  let best = 0;

  for (const [position, index] of group.eligible.entries()) {
    const rule = rules[index];
    const current = rules[group.eligible[best] ?? index];

    if (rule && current && cheaperPerArticle(rule, current)) {
      best = position;
    }
  }

  return best;
}

/** Every group's units whole to the promotion `pick` names in its `eligible`. */
function wholeShares(
  groups: readonly UnitGroup[],
  pick: (group: UnitGroup) => number
): number[][] {
  return groups.map((group) => {
    const chosen = pick(group);

    return group.eligible.map((_, position) =>
      position === chosen ? group.count : 0
    );
  });
}

/**
 * The share of every group's units among the promotions it could join that
 * saves the shopper most (Lucas, 2026-11-26: an article in two promotions
 * takes the best one). Every share is weighed while there are at most
 * `PRICING_SEARCH_MAX`. Past that, each group goes whole to one promotion,
 * to the one cheapest per article or to the oldest, whichever saves more
 * (the oldest on a tie): a cart that big in promotions that overlap and
 * differ in quantity may then pay more than the very best.
 */
function bestShares(
  rules: readonly BundleRule[],
  groups: readonly UnitGroup[]
): number[][] {
  if (shareCount(groups) > PRICING_SEARCH_MAX) {
    const cheapest = wholeShares(groups, (group) =>
      cheapestPosition(rules, group)
    );
    const oldest = wholeShares(groups, () => 0);

    return savingOf(rules, groups, cheapest) > savingOf(rules, groups, oldest)
      ? cheapest
      : oldest;
  }

  const options = groups.map((group) =>
    splits(group.count, group.eligible.length)
  );
  // Any share saves 0 or more: the first one weighed replaces this.
  const best = { discount: -1, shares: [] as number[][] };
  const chosen: number[][] = [];

  const visit = (index: number) => {
    if (index === groups.length) {
      const discount = savingOf(rules, groups, chosen);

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

/** What `applied` took off, together. */
function savedBy(applied: readonly AppliedPromotion[]): number {
  return applied.reduce((sum, promotion) => sum + promotion.discountAmount, 0);
}

/** The cart's units the rules hold, by price and by the rules each could join. */
function unitGroupsOf(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): UnitGroup[] {
  const groups = new Map<string, UnitGroup>();

  for (const line of lines) {
    const eligible = rules.flatMap((rule, index) =>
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

  return [...groups.values()];
}

/** A rule, with the articles of the cart it holds. */
interface HeldRule {
  held: ReadonlySet<number>;
  rule: BundleRule;
}

/**
 * Whether `other` beats `entry` for the cart: the same quantity, at its
 * price or less, holding every article of the cart `entry` holds. Two alike
 * (the same quantity, price and articles) beat each other: the older stays.
 */
function beats(other: HeldRule, entry: HeldRule): boolean {
  if (
    other === entry ||
    other.rule.bundleQuantity !== entry.rule.bundleQuantity ||
    other.rule.bundlePriceAmount > entry.rule.bundlePriceAmount ||
    ![...entry.held].every((productId) => other.held.has(productId))
  ) {
    return false;
  }

  const alike =
    other.rule.bundlePriceAmount === entry.rule.bundlePriceAmount &&
    other.held.size === entry.held.size;

  return !alike || other.rule.id < entry.rule.id;
}

/**
 * `rules` less those another one beats for the cart (`beats`). The units a
 * beaten rule would take make the same combos in the rule that beats it,
 * each as cheap or cheaper, so the best price never needs it, and the
 * search weighs fewer shares. Only the cart's articles count: what a rule
 * holds outside the cart never changes its price.
 */
function withoutBeaten(
  rules: readonly BundleRule[],
  lines: readonly PricedLine[]
): BundleRule[] {
  const entries = rules.map((rule) => ({
    held: new Set(
      lines.flatMap((line) =>
        rule.productIds.includes(line.productId) ? [line.productId] : []
      )
    ),
    rule,
  }));

  return entries
    .filter((entry) => !entries.some((other) => beats(other, entry)))
    .map((entry) => entry.rule);
}

/**
 * The best price of `lines` under `rules`: what each promotion applied, by
 * id. Each promotion makes combos of its quantity from the dearest of its
 * articles in the cart, mixed as they come, the same article repeated too,
 * while a combo costs less than its units; whatever is left over pays its
 * own price. An article several promotions hold goes where it saves most.
 */
function bestApplied(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): AppliedPromotion[] {
  const held = rules.filter((rule) =>
    lines.some((line) => rule.productIds.includes(line.productId))
  );
  // By id, so a cart past the search's cap always prices the same way.
  // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array of our own; `toSorted` is missing from the Safari of the older iPhones shoppers carry (3 here)
  const sorted = held.sort((a, b) => a.id - b.id);
  // Too many shares to weigh them all: the promotions another one beats go
  // first, which never changes the price.
  const usable =
    shareCount(unitGroupsOf(lines, sorted)) > PRICING_SEARCH_MAX
      ? withoutBeaten(sorted, lines)
      : sorted;
  const unitGroups = unitGroupsOf(lines, usable);
  const prices = pricesByRule(
    usable,
    unitGroups,
    bestShares(usable, unitGroups)
  );

  return usable.flatMap((rule, index) => {
    const outcome = ruleOutcome(rule, prices[index] ?? []);

    return outcome.bundles > 0
      ? [
          {
            bundles: outcome.bundles,
            discountAmount: outcome.discountAmount,
            promotionId: rule.id,
          },
        ]
      : [];
  });
}

/**
 * The lines one more of which is priced for the message: for each set of
 * promotions an article of the cart is in, the dearest such article (the
 * first of equal ones). One more of a cheaper article of the same set never
 * makes a combo the dearer one would not; an article of another set may
 * complete another promotion, so every set is tried, whatever the order of
 * the cart.
 */
function nudgeCandidates(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): PricedLine[] {
  const dearest = new Map<string, PricedLine>();

  for (const line of lines) {
    const key = rules
      .flatMap((rule) =>
        rule.productIds.includes(line.productId) ? [rule.id] : []
      )
      .join(",");
    const current = dearest.get(key);

    if (
      key !== "" &&
      (current === undefined || line.unitPriceAmount > current.unitPriceAmount)
    ) {
      dearest.set(key, line);
    }
  }

  return [...dearest.values()];
}

/**
 * The promotions one more article would give another combo of (FER-091's
 * message), as the best price would then apply them. One more of each
 * candidate (`nudgeCandidates`) is priced; when that saves more than the
 * cart does now, every promotion that then makes more combos is a nudge,
 * with how many it would make. So an article two promotions hold points at
 * the one that would really take it, never at the one that happens to hold
 * the units today, and a combo that would cost its articles' price or more
 * is never pushed.
 */
function nudgesFor(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[],
  applied: readonly AppliedPromotion[]
): PromotionNudge[] {
  const saved = savedBy(applied);
  const before = new Map(
    applied.map((promotion) => [promotion.promotionId, promotion.bundles])
  );
  const nudges = new Map<number, number>();

  for (const candidate of nudgeCandidates(lines, rules)) {
    const more = bestApplied(
      lines.map((line) =>
        line === candidate ? { ...line, quantity: line.quantity + 1 } : line
      ),
      rules
    );

    if (savedBy(more) > saved) {
      for (const promotion of more) {
        if (promotion.bundles > (before.get(promotion.promotionId) ?? 0)) {
          nudges.set(
            promotion.promotionId,
            Math.max(promotion.bundles, nudges.get(promotion.promotionId) ?? 0)
          );
        }
      }
    }
  }

  return (
    [...nudges]
      .map(([promotionId, bundles]) => ({ bundles, promotionId }))
      // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array of our own; `toSorted` is missing from the Safari of the older iPhones shoppers carry (4 here)
      .sort((a, b) => a.promotionId - b.promotionId)
  );
}

/**
 * What a cart's lines are charged under the running promotions (FER-091),
 * the one resolver both the cart's preview and the order's commit call, so
 * the server's answer is the cart's (docs/agents/database.md § Multi-step
 * writes): the best price of its lines (`bestApplied`).
 */
export function chargeCart(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): Omit<CartPrice, "nudges"> {
  const subtotalAmount = lines.reduce(
    (sum, line) => sum + line.unitPriceAmount * line.quantity,
    0
  );
  const applied = bestApplied(lines, rules);

  return {
    applied,
    subtotalAmount,
    totalAmount: subtotalAmount - savedBy(applied),
  };
}

/**
 * What the cart shows: what its lines are charged (`chargeCart`), and the
 * nudges of the promotions one more article would give another combo of
 * (`nudgesFor`). The order's commit charges alone: a nudge is a search per
 * candidate it has no use for, inside the transaction that holds the
 * articles and the promotions.
 */
export function priceCart(
  lines: readonly PricedLine[],
  rules: readonly BundleRule[]
): CartPrice {
  const charge = chargeCart(lines, rules);

  return { ...charge, nudges: nudgesFor(lines, rules, charge.applied) };
}
