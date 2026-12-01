# FER-097 A list as a row on any page

- **Milestone:** M4 Storefront and orders
- **Priority:** P1
- **Status:** todo
- **Depends on:** FER-095, FER-096

## Goal

The page editor adds any published list as a row of its page, the home included, so the home can separate its banners and spotlights with rows of lists ("Ojo turco", "Iniciales") and lead to each list's page.

## Decision

2026-11-30, Lucas: for pages such as the home, choose which lists to show. He also asked that two dark blocks (a banner, a spotlight) never follow each other: at least one row of articles between them.

Taken while building, for Lucas to confirm:

- The row's title is the list's name and its "Ver todo" leads to the list's page; it shows the list's first published articles in the list's order, as the other rows do.
- A draft list's row shows nothing on the store, as a category with no published article does.

## Scope

- A new block kind, `collection`, with the list it shows (migration `0039`): one row per list per page.
- "Agregar bloque" offers the store's lists on every page, the home included; the editor names the block after its list.
- The storefront's row, its "Ver todo" and the page's structured data.

## Deploy

The previous build, while it still serves tabs pinned to it (`docs/agents/skew-protection.md`), draws a block kind it does not know as a "Destacados" row. Before adding a list row to a page in production, set the new deployment's Skew Protection Threshold in Vercel.

## Acceptance criteria

- A list added to a page in the editor shows on that page as a row with its name, its articles and "Ver todo", in both languages, in the place the editor put it.
- Deleting a list removes its rows from every page.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
