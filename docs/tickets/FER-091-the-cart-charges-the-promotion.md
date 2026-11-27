# FER-091 The cart charges the promotion

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** todo
- **Depends on:** FER-090

## Goal

A shopper who takes three articles of the "3 x $ 600" pays $ 600, sees what they save, and is told when one more article would complete another combo. The order keeps what it was charged.

## Decision

2026-11-26, Lucas:

- Combos of the promotion's quantity at its price; what is left over pays its own price. Any mix of the promotion's articles counts, the same article repeated too: 3 articles $ 600, 4 articles $ 850, 6 articles $ 1.200.
- An article in two running promotions takes the one that is best for the shopper.
- The message shows only when one article is missing to complete a combo: with 2, "Agregá un artículo más y aprovechá la promo de 3 x $ 600"; with 5, "Agregá un artículo más y aprovechá 2 promos de 3 x $ 600", and so on. The saving always shows in the total ("3 x $ 600: −$ 150").

## Scope

- One pure function prices a cart against the running promotions: the cart's preview and `order.create` both call it, and the server's answer is what is charged.
- An order keeps one row per promotion it applied: its name and rule as they were, how many combos and the amount taken off; `customer_order.totalAmount` is what is charged. Deleting or editing a promotion never changes a past order.
- The cart panel, the checkout page and its confirmation, the order's page and the admin's order show the saving.
- `order.create` reads the running promotions inside its transaction, held against an edit until the order is written, on the database's business day.

## Acceptance criteria

- The table above holds, in the cart and in the order the server writes.
- A paused, scheduled or ended promotion is not applied; one whose last day is today is.
- The message shows with one article missing and never otherwise.
- A promotion edited or deleted after an order leaves that order as it was charged.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
