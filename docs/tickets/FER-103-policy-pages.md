# FER-103 Shipping, exchanges and terms pages

- **Milestone:** M6 Launch
- **Priority:** P1
- **Status:** done
- **Depends on:** FER-078, FER-080
- **Absorbs:** [FER-084](FER-084-shipping-and-returns-in-structured-data.md)

## Goal

A shopper reads, before buying, how the order reaches them, how to exchange it and under which terms the store sells; and Google reads the same on every article, so its merchant listings show shipping and returns as they do for the shops beside it.

## Decision

2026-12-04, Lucas, after Google Search Console recommended shipping and return data on every article: a page that explains shipping, a page for the exchange policy, and terms and conditions, linked from the articles.

What is true, as he decided it:

- Exchanges up to 30 days after receiving the article.
- Shipping by courier or PedidosYa is paid by the buyer; its cost depends on the area and is told over WhatsApp before the order is confirmed.
- Delivery is free when the buyer is near the stall or the order is over $ 1.000 (UYU).
- Montevideo only.
- The seller is "LR Market, de Lucas Regalado".
- The store has no reviews: no review or rating markup, here or anywhere.

2026-12-08, Lucas, on where an article leads to them: "No lo pongas al lado del botón de compras. Ponelo al lado del botón de compartir, pero sin darle mucha relevancia al botón." So an article's page links to shipping and to exchanges from the photos' corner, right after the share button, and nowhere near "Agregar al carrito": two small links in plain muted words ("Envíos y entregas", "Cambios hasta 30 días"), never louder than the round controls beside them or than the buy action.

The words of the three pages, in Spanish and English, were written and approved by him and are placed as they are (`src/content/{es,en}/policies.ts`). They are code, not settings: a change of policy is a change of what the structured data states, and the two must move together.

Taken while building, for Lucas to confirm:

- Their addresses are `/politicas/envios`, `/politicas/cambios` and `/politicas/terminos` (`/en/politicas/...` in English), pages of the site like `/contacto`.
- `politicas` becomes a word of the site: no category, group, page or list made in the admin can take it (one named "Políticas" gets `politicas-2`). Migration `0040_reserve_policies_address` renames a row that already holds it. Production held none on 2026-12-04; the migration covers every environment either way.
- The store's name and WhatsApp come from `/admin/settings`, as on the contact page; the number is shown as people here write it and opens the chat. A store with no WhatsApp set keeps every sentence, without the number ("Escribinos por WhatsApp.").
- The 30 days and the $ 1.000 are one constant each (`src/lib/policy/policy.ts`): the pages' words, the links on an article and the structured data read them, so they cannot drift apart. The amount is written by the site's price formatter, as every price: "$ 1.000" in Spanish and "UYU 1,000" in English (Lucas's English text said "$ 1,000"; a bare `$` does not tell a visitor from abroad pesos from dollars).
- Structured data says only what holds for every shopper (review of 2026-12-09). Every article's `Offer` carries the return policy (`hasMerchantReturnPolicy`: Uruguay, a 30-day window, exchanged for another article or for store credit, with the exchanges page as its link). It says nothing of how the article comes back or what that costs (`returnMethod`, `returnFees`): the stall is there only until 5 January, and a courier is at the buyer's cost.
- No article states a shipping rate (`shippingDetails`). Delivery is free only within Montevideo and for an order over $ 1.000 ("supera los $ 1.000"); search engines document no way to state a region of Uruguay, and under the amount the cost depends on the area. Saying nothing is the only statement that is always true, so FER-084's "missing optional field" for shipping stays out on purpose.
- The home's `Organization` carries the same return policy.
- The two links on an article sit on the page's white, as tall as the share button and without a border: words laid straight on a photo cannot be read on every photo, and the white is what keeps them readable without making them a button. On a 360 px phone the second one moves under the first.

## Scope

- `POLICY_PATHS` (`src/lib/catalog/paths.ts`), `OWN_ROUTES` (`src/lib/catalog/store-address.ts`), `RESERVED_CATEGORY_SLUGS`, migration `0040` with its replay test.
- `src/lib/policy/policy.ts`: the exchange window, the free-delivery amount, the country, the day the terms last changed.
- `src/content/{es,en}/policies.ts`, read on the server only (`getPolicies`), so the three pages' words do not travel with every other page.
- `src/app/[locale]/(store)/politicas/{envios,cambios,terminos}/page.tsx` over one shared view (`politicas/policy-page.tsx`): read per request before anything is sent, behind no boundary, with their metadata (title, description, canonical, `hreflang`) and their `BreadcrumbList`.
- `organisms/store-policy`: the page's look.
- Links: `organisms/store-footer` ("Ayuda"), `organisms/store-article` (beside the share button, on the photos), `organisms/store-contact`.
- Search engines: `src/app/sitemap.ts` (the terms dated by the later of the store's settings and their own day), `src/lib/seo/llms.ts`, `productWithOffer` and `storeOrganization` (`src/lib/seo/structured-data.ts`).
- `design.md`, `docs/agents/nextjs.md`, `docs/agents/i18n.md`.

## Deploy

The migration only renames rows that hold `politicas`, and only if there are any. The previous build, still serving while it runs, could still create one in that window; the site's own pages then win over it until the row is renamed by hand.

After the new build is live, check each environment once; this must answer no row:

```sql
SELECT 'category' AS kind, id FROM category WHERE slug = 'politicas'
UNION ALL
SELECT 'page', id FROM page WHERE slug = 'politicas'
UNION ALL
SELECT 'collection', id FROM collection WHERE slug = 'politicas';
```

Then run Google's Rich Results Test on one article (FER-084's criterion: the return policy shows, and shipping stays out, as decided above), and ask Search Console to index the three pages.

## Acceptance criteria

- `/politicas/envios`, `/politicas/cambios` and `/politicas/terminos` answer 200 in Spanish, and under `/en` in English, each with one `h1`, its own title and description, its canonical address and its twin.
- A crawler that runs no script reads each page's whole text in the first response.
- Each page links to the other two and to the contact page; the footer's "Ayuda" links the three in both languages; an article's page links to shipping and to exchanges beside its share button, quietly, and not by its buy action.
- The text column keeps a readable line length on a computer, and on a 360 px phone the page never scrolls sideways.
- The sitemap and `llms.txt` list the three pages.
- Every article's structured data carries the 30-day return policy, and none a shipping rate. No page carries review or rating markup.
- A category, a page or a list cannot take the address `politicas`.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
