# FER-092 A promotion's mark on its articles

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** todo
- **Depends on:** FER-090, FER-093 (the mark leads to its page)

## Goal

A shopper sees at a glance which articles are in a promotion: "3 x $ 600" on the article's photo in every list of articles and on its own page, which leads to the promotion's page.

## Decision

2026-11-26, Lucas: a mark on the article, for the fair.

## Scope

- Every card of an article (the catalog, the home's rows, the related articles, the spotlight) and the article's page show the mark of a running promotion it is in, in the store's accent, never red.
- An article in several running promotions shows the one most combos would save on.
- The cached reads that show articles follow a promotion's days as the banners do (`dayLife`).

## Acceptance criteria

- An article of a running promotion shows its mark in the catalog, the home and its page, in both languages; one of a paused, scheduled or ended promotion does not.
- On the article's page the mark leads to the promotion's page.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
