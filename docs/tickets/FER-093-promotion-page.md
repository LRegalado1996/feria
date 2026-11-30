# FER-093 A promotion's page

- **Milestone:** M4 Storefront and orders
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-090

## Goal

Each running promotion has a page, `/promos/<slug>`: its cover, its name and explanation, its articles, and its terms ("bases y condiciones"), for the home's "Armá tu combo" banner to lead to and to share by WhatsApp.

## Decision

2026-11-26, Lucas: a page of the promotion where its terms are explained in detail, with a cover photo; no link in the header and no countdown.

Taken while building, for Lucas to confirm:

- The page exists only while the promotion runs (switched on and between its days). Paused, before its first day or after its last, its address is the store's not-found page with a real 404, so a link shared before the fair, or one kept after it, never shows a promotion the cart no longer applies.
- In order: the cover with the name over it (the name alone without one), the rule as a lime pill with a gift ("3 x $ 600"), the lead, "Artículos de la promo" with every published article of it in the catalog's grid, in the store's own order of the day (the featured first, FER-019; a sold-out one stays, marked as in the catalog), then "Bases y condiciones", one paragraph per blank line the admin left. With no article on sale yet it says so.
- On the English page, a lead or terms written only in Spanish show in Spanish, each on its own (found trying it in the browser on 2026-11-27: the terms disappeared from the English page when only the name had an English version). Search engines are then told the rule in English instead of the Spanish lead.
- Without a lead of its own, search engines read "3 x $ 600 en LR Market: llevá 3 artículos de la promo por $ 600."; its cover is the card WhatsApp shows, else the store's.
- The cart's message ends in "Ver la promo", a link to the page, where the shopper picks the article that completes the combo. The admin's promotion screen shows "Ver su página" while it runs.
- `promos` is a word of the site from now on: no category or page can take it, and one made before is renamed `promos-2` by the migration.

## Scope

- The route, its metadata (title, description, canonical, `hreflang`) and structured data, the sitemap and `llms.txt`; `promos` becomes a word of the site, like `productos`.
- The articles in the catalog's grid; the terms as plain paragraphs.
- A paused, scheduled or ended promotion's page answers 404 to the public.

Built as:

- `src/app/[locale]/(store)/promos/[slug]/page.tsx`, rendered whole behind no boundary (`instant = false`), over `readPromotionPage` (`src/server/cache/promotion.ts`: cached under the catalog's tag, which every promotion write drops, one entry per business day, which the page reads with the request and passes in, so a page cached before midnight never answers after it, refreshed within the day by `dayLife`), which reads `getPromotionPage` (`src/server/services/promotion-page.ts`). The view is `organisms/store-promotion`.
- The real 404: the proxy decides `/promos/<slug>` against the slugs of the promotions running on the store's business day, read with the store's other addresses (`listStoreAddresses`, `src/lib/catalog/store-address.ts`).
- `promos` in `RESERVED_CATEGORY_SLUGS`; migration `0035` renames a category or a page holding it, as `0030` does for `contacto`.
- The sitemap and `llms.txt` list the running promotions (`listRunningPromotionPages`).
- `molecules/store-promotion-nudge` links to the page (`promotionPath`, `src/lib/catalog/paths.ts`); `organisms/promotion-editor` shows "Ver su página" while it runs. Copy in `src/content/{es,en}/storefront.ts` (`promotion`, `cart.promotions.see`), `promotions.ts` (`editor.page`) and `seo.ts` (`llms.promotions`).
- E2E: `src/e2e/tests/store/promotions.e2e.ts` (§ A promotion's page).

## Deploy

Migration `0035` only renames a category or a page whose address is `promos`, if one exists. Nothing to do by hand: the page appears once the promotion is switched on.

## Acceptance criteria

- `/promos/<slug>` and `/en/promos/<slug>` show the running promotion's cover, texts, articles and terms, and a crawler that runs no script reads them.
- Another promotion's state, or an unknown address, answers 404.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
