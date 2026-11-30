# FER-091 The cart charges the promotion

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-090

## Goal

A shopper who takes three articles of the "3 x $ 600" pays $ 600, sees what they save, and is told when one more article would complete another combo. The order keeps what it was charged.

## Decision

2026-11-26, Lucas:

- Combos of the promotion's quantity at its price; what is left over pays its own price. Any mix of the promotion's articles counts, the same article repeated too: 3 articles $ 600, 4 articles $ 850, 6 articles $ 1.200.
- An article in two running promotions takes the one that is best for the shopper.
- The message shows only when one article is missing to complete a combo: with 2, "Agregá un artículo más y aprovechá la promo de 3 x $ 600"; with 5, "Agregá un artículo más y aprovechá 2 promos de 3 x $ 600", and so on. The saving always shows in the total ("3 x $ 600: −$ 150").

Taken while building, for Lucas to confirm:

- With several running promotions over the same articles, every way of sharing them is weighed and the cheapest for the shopper wins. Past 5000 ways (reachable within the caps, a review found on 2026-11-29: four prices of ten units each in two promotions), a promotion another one beats for the cart is left out first (the same quantity, at its price or less, holding every article of the cart it holds), which never changes the price; if that is still too many, each kind of article goes whole to one promotion, the one cheapest per article or the oldest, whichever saves the shopper more. Only then can a cart pay more than the very best, and only with promotions that overlap and differ in quantity. Today there is one promotion, so this never comes up.
- A combo that would cost more than its articles, or the same, is never made, and the message never pushes toward one.
- The message is decided by pricing the cart with one more article: for each set of promotions an article of the cart is in, one more of the dearest such article, so the message does not depend on the cart's order. It names the promotion that would then make another combo, so an article in two promotions points at the one that would really charge it (found trying it in the browser on 2026-11-27: two earrings in "3 x $ 1.000" and "3 x $ 600" were pushed toward the dearer one).
- The checkout sends the total the shopper was shown. When the shop makes it another amount (a promotion ended at midnight, a price changed), the order is refused with "Algo cambió en tu carrito…" and the cart is read again, instead of charging what nobody saw. A tab opened before this deploy sends no total and is charged as before.
- The saving shows as one line per promotion above the total ("Promo 3 x $ 600 −$ 150", "2 promos de 3 x $ 600 −$ 300") in the cart, the checkout, the order's page and the admin's order, and as "Ahorrás $ 150" in the confirmation. The message is lime, never red, with a gift icon.

## Scope

- `src/lib/promotion/price-cart.ts` (`priceCart`): the one resolver the cart's preview and `order.create` both call; the server's answer is what is charged.
- Table `order_promotion` (migration `0034`): `docs/project/data-model.md` § Orders.
- `findRunningPromotions` (`src/server/services/promotion.ts`), read by `listCartProducts` (each cart card names its running promotions) and by `createOrder`, which holds them `FOR SHARE` after the articles, reads again which of the cart's articles each holds once they are held (an edit that committed while the order waited never pairs the old articles with the new rule) and checks `expectedTotalAmount` (`createOrderSchema`, optional for older tabs).
- `getOrderByToken` and `getOrder` answer the order's `promotions`.
- `useCartLines` answers `discounts` and `nudges`; `molecules/store-cart-discounts`, `molecules/store-promotion-nudge`; the cart panel, the checkout and its confirmation, the order's page and the admin's order show them. Copy in `src/content/{es,en}/storefront.ts` (`cart.promotions`, `cart.confirm.saving`) and `admin.ts` (`orders.detail.promotion`).
- E2E: `src/e2e/tests/store/promotions.e2e.ts`.

## Deploy

The migration only creates `order_promotion`. Switch the "3 x $ 600" promotion on once this is live: from then on the cart and the orders apply it.

## Acceptance criteria

- The table above holds, in the cart and in the order the server writes.
- A paused, scheduled or ended promotion is not applied; one whose last day is today is.
- The message shows with one article missing and never otherwise.
- A promotion edited or deleted after an order leaves that order as it was charged.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
