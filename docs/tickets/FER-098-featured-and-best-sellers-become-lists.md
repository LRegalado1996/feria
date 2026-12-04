# FER-098 Destacados and Más vendidos become lists

- **Milestone:** M4 Storefront and orders
- **Priority:** P2
- **Status:** todo
- **Depends on:** FER-097

## Goal

The two curated rows that exist today, Destacados and Más vendidos (FER-020), become two ordinary lists: edited in "Listas", with a page of their own (`/destacados`, `/mas-vendidos`), shown on a page as any list row. They keep the articles they have.

## Decision

2026-11-30, Lucas: yes, turn them into ordinary lists.

## Why a release of its own

The previous build keeps serving tabs pinned to it, writes included (`docs/agents/skew-protection.md`), and it rewrites `featured_product` and `ranking_entry` whole on every page save. The catalog's default order puts Destacados first (`storeOrderRank`), and its cursors carry that rank. So: expand (create the two lists and dual-write them), switch every reader in one release, sync after cutover with the threshold set, and only then stop writing; the tables go in a later contract ticket, as FER-061 does for FER-020's home-only placing.

## Scope

- The two lists, made with free addresses under the locks a reservation migration takes (`0035` is the model).
- Dual writes while both builds serve; the catalog's order read from the Destacados list.
- The `featured` and `best_sellers` blocks replaced by list rows on every page, after cutover.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
