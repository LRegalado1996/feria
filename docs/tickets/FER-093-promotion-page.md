# FER-093 A promotion's page

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** todo
- **Depends on:** FER-090

## Goal

Each running promotion has a page, `/promos/<slug>`: its cover, its name and explanation, its articles, and its terms ("bases y condiciones"), for the home's "Armá tu combo" banner to lead to and to share by WhatsApp.

## Decision

2026-11-26, Lucas: a page of the promotion where its terms are explained in detail, with a cover photo; no link in the header and no countdown.

## Scope

- The route, its metadata (title, description, canonical, `hreflang`) and structured data, the sitemap and `llms.txt`; `promos` becomes a word of the site, like `productos`.
- The articles in the catalog's grid; the terms as plain paragraphs.
- A paused, scheduled or ended promotion's page answers 404 to the public.

## Acceptance criteria

- `/promos/<slug>` and `/en/promos/<slug>` show the running promotion's cover, texts, articles and terms, and a crawler that runs no script reads them.
- Another promotion's state, or an unknown address, answers 404.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
