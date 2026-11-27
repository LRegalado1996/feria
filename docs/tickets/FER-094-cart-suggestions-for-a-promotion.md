# FER-094 Suggestions to complete a promotion in the cart

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** todo
- **Depends on:** FER-091

## Goal

When one article is missing to complete a combo, the cart offers articles of the promotion to add without leaving it.

## Decision

2026-11-26, Lucas: suggestions in the cart, for the fair. Taken while building, for him to confirm: the articles of the same category as those in the cart first, then the rest of the promotion's, never one already in the cart.

## Scope

- Beside FER-091's message, a short row of the promotion's articles that can be bought, each with its photo, name, price and a button that adds it.

## Acceptance criteria

- The row shows only with the message, and adding from it completes the combo.
- An article already in the cart, sold out or unpublished is never suggested.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
