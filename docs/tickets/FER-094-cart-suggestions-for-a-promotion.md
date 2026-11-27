# FER-094 Suggestions to complete a promotion in the cart

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-091

## Goal

When one article is missing to complete a combo, the cart offers articles of the promotion to add without leaving it.

## Decision

2026-11-26, Lucas: suggestions in the cart, for the fair. Taken while building, for him to confirm:

- The articles of the same category as those in the cart first, then the rest of the promotion's, each part in the store's own order of the day (the featured first, FER-019), never one already in the cart, and only those that can be bought (published, not sold out).
- Six at most per promotion, in a row that scrolls sideways under the message "Completá la promo 3 x $ 600 con uno de estos:", in the cart panel and on the checkout page.
- Each shows its photo, its name (two lines held for every name, so the row's buttons line up) and its price, and "Agregar" adds one unit where the shopper is, without opening anything: the cart's lines and its total show the combo at once, and the row leaves with the message. A screen reader hears "Agregaste Aro perla al carrito." and keeps its place there.

## Scope

- Beside FER-091's message, a short row of the promotion's articles that can be bought, each with its photo, name, price and a button that adds it.

Built as: `listPromotionSuggestions` (`src/server/services/promotion-suggestions.ts`), behind the public `catalog.cartSuggestions` (`GET /cart-suggestions`, input `listPromotionSuggestionsSchema` in `src/lib/schemas/cart`), read by `usePromotionSuggestions` (`src/lib/hooks/cart`) in `molecules/store-promotion-suggestions`, which `organisms/store-cart-panel` and `organisms/store-checkout` place under `molecules/store-promotion-nudge`. Copy: `storefront.cart.promotions.add` and `suggestions` in `src/content/{es,en}/storefront.ts`. E2E: `src/e2e/tests/store/promotions.e2e.ts` (§ Suggestions).

## Acceptance criteria

- The row shows only with the message, and adding from it completes the combo.
- An article already in the cart, sold out or unpublished is never suggested.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
