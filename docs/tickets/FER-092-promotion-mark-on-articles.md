# FER-092 A promotion's mark on its articles

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-090, FER-093 (the mark leads to its page)

## Goal

A shopper sees at a glance which articles are in a promotion: "3 x $ 600" on the article's photo in every list of articles and on its own page, which leads to the promotion's page.

## Decision

2026-11-26, Lucas: a mark on the article, for the fair.

Taken while building, for Lucas to confirm:

- The mark is "3 x $ 600" alone, flush with the photo's right edge and a little below its top: on a card as far as "Nuevo", which keeps the top left, so the two sit level (10 px), on the home's spotlight 12 px. A screen reader hears "En promo: 3 x $ 600". Its two colors are the promotion's, picked together in its editor on a preview of the mark ("Color de la etiqueta": "Color de fondo" and "Color de la letra", the lime and the ink by default, "Volver al lima" puts both back; migrations `0036` and `0037`), and shown as picked: no color is blocked or corrected (Lucas, 2026-11-29: no icon, a color per promotion, the right edge, after trying it; then a little room above it; then both colors his, the words' color too). The pill under the article's price and the rule on the promotion's page take the same two colors. It shows wherever an article's card does: the catalog, a group's or a category's page, the home's rows and its spotlight, the suggestions under an article, the row on an order's page and the promotion's own page.
- A sold-out article shows no mark: it cannot complete a combo.
- On the article's page, under the price, the pill "3 x $ 600 · Ver la promo", in the mark's colors, leads to the promotion's page.
- An article in two running promotions shows the one that leaves each article cheapest (its price over its quantity: 3 for $ 600 is $ 200 each, beating 2 for $ 450), the older one on a tie. The cart still applies whichever is best for the whole cart (FER-091).
- The admin's preview of a page leaves the marks out: it shows the page's order, not its prices.
- A mark comes and goes with the promotion's days on its own: the pages that show it are refreshed at the store's midnight (and hourly at most), and at once whenever a promotion is saved.

## Scope

Built as: `findPromotionMarks` (`src/server/services/promotion.ts`), read by `loadCards` and `getPublishedProduct` (`src/server/services/catalog.ts`) for the store's business day, so every card and the article carry `promotion`; the cached reads that show them live by `dayLife` (`src/server/cache/day-life.ts`). The mark is `atoms/store-badge`'s `tone="mark"` in `molecules/store-article-card` (one row across the photo's top with "Nuevo") and `molecules/store-spotlight`; the article's pill is `organisms/store-article`'s, under the price through `molecules/store-article-main`'s `priceNote`. Copy: `storefront.articleCard.promotion`, `promotionRule` and `storefront.article.promotion` in `src/content/{es,en}/storefront.ts`. E2E: `src/e2e/tests/store/promotions.e2e.ts` (§ A promotion's mark). The colors: `promotion.markColor` and `promotion.markTextColor` (migrations `0036` and `0037`), read by `findPromotionMarks` and the promotion's page, drawn through `markProps` (`src/lib/promotion/mark-color.ts`: the two colors as `--store-mark` and `--store-mark-ink`, a stored value that is not `#rrggbb` drawn as the default), picked in `molecules/promotion-form` with a live preview of the mark and "Volver al lima".

As first written:

- Every card of an article (the catalog, the home's rows, the related articles, the spotlight) and the article's page show the mark of a running promotion it is in, in the store's accent, never red.
- An article in several running promotions shows the one most combos would save on.
- The cached reads that show articles follow a promotion's days as the banners do (`dayLife`).

## Acceptance criteria

- An article of a running promotion shows its mark in the catalog, the home and its page, in both languages; one of a paused, scheduled or ended promotion does not.
- On the article's page the mark leads to the promotion's page.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
