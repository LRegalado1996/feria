# FER-096 A list's page

- **Milestone:** M4 Storefront and orders
- **Priority:** P1
- **Status:** todo
- **Depends on:** FER-095

## Goal

Each published list has a page at its address (`/ojo-turco`, `/en/ojo-turco`) that search engines and AI assistants find and that is worth sharing: its cover, its name, its intro text, its articles, and at its end other lists to visit.

## Decision

2026-11-30, Lucas: a page per list for search engines and AI, with a cover photo and an intro text; at the end of a list's page, suggestions of other lists to go and visit ("Seguí recorriendo").

Taken while building, for Lucas to confirm:

- In order: the cover with the name over it (the name alone without one), the intro text (one paragraph per blank line), the list's published articles in the catalog's grid in the list's order (a sold-out one stays, marked as in the catalog), then "Seguí recorriendo" with up to six other published lists, in the lists' order, each as a card with its cover (or its first article's photo) and its name.
- A draft list, or an unknown address, answers the store's not-found page with a real 404.
- Without texts of its own, search engines read the list's name with the store's, and the start of the intro text.

## Scope

- The one-segment address resolves a page, then a list, then a category; the proxy knows the published lists' addresses (FER-069), the sitemap and `llms.txt` list them.
- Metadata (title, description, canonical, `hreflang`, the cover as share card) and structured data (`CollectionPage`, `ItemList`, `BreadcrumbList`).
- Rendered whole behind no boundary, so a crawler that runs no script reads it; a cached read every list or article write refreshes.

## Acceptance criteria

- `/<slug>` and `/en/<slug>` show a published list's cover, texts, articles and the other lists, and a crawler that runs no script reads them.
- A draft list's address and an unknown one answer 404.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
