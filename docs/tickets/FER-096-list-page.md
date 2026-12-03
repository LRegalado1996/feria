# FER-096 A list's page

- **Milestone:** M4 Storefront and orders
- **Priority:** P1
- **Status:** done
- **Depends on:** FER-095

## Goal

Each published list has a page at its address (`/ojo-turco`, `/en/ojo-turco`) that search engines and AI assistants find and that is worth sharing: its cover, its name, its intro text, its articles, and at its end other lists to visit.

## Decision

2026-11-30, Lucas: a page per list for search engines and AI, with a cover photo and an intro text; at the end of a list's page, suggestions of other lists to go and visit ("Seguí recorriendo").

Taken while building, for Lucas to confirm:

- In order: the cover with the name over it (the name alone without one), the intro text (one paragraph per blank line), the list's published articles in the catalog's grid in the list's order (a sold-out one stays, marked as in the catalog), then "Seguí recorriendo" with up to six other published lists, in the lists' order, each as a card with its cover (or its first article's photo) and its name.
- A draft list, or an unknown address, answers the store's not-found page with a real 404.
- Without texts of its own, search engines read the list's name with the store's, and the start of the intro text.
- The page is laid out as a category's: the cover the window's width, the trail home under it (Home › the list), then the intro; without a cover the name is centered and so is the intro under it.
- A draft list has no page for anyone, a signed-in admin included (a page built from sections lets an admin preview its draft): the list is filled while a draft, and "Publicada" shows it.
- A published list with no article to show (all drafts, or none) still answers its page, which says so and leads to the catalog, but is `noindex` and left out of the sitemap, `llms.txt` and other lists' "Seguí recorriendo", as a category with no published article is (FER-079).
- A suggested list's card shows its phone cover (square, as the card), else its computer cover cropped to the middle, else the first photo of its published articles, in its order; "Sin foto" without any. "Seguí recorriendo" is a row of cards that pages sideways, as the home's rows.
- On the English page, an intro written only in Spanish shows in Spanish, marked so, as a promotion's lead does; search engines are then told words made from the name in English rather than the Spanish intro. A list with no English name has no texts for search engines in English either: its English page is titled and described the same way, never in Spanish.

## Scope

- The one-segment address resolves a page, then a list, then a category; the proxy knows the published lists' addresses (FER-069), the sitemap and `llms.txt` list them.
- Metadata (title, description, canonical, `hreflang`, the cover as share card) and structured data (`CollectionPage`, `ItemList`, `BreadcrumbList`).
- Rendered whole behind no boundary, so a crawler that runs no script reads it; a cached read every list or article write refreshes.

Built as:

- Reads: `getCollectionPage` and `listIndexableCollections` (`src/server/services/collection-page.ts`), the list, its articles in its order (`loadCards`, published only, marked by the day's promotions) and up to six other lists (`OTHER_COLLECTIONS_MAX`) from one read-only snapshot. Cached as `readCollectionPage` (`src/server/cache/collection.ts`) under the `catalog:<storeId>` tag, which every list write and every article write a shopper sees drops, fresh by the store's midnight with the business day in its key; an address no list can take is answered before the cache.
- Addresses: the proxy's read holds the published lists' slugs (`listStoreAddresses`) and its rule asks a page, then a list, then a category (`answerAddress`, `src/lib/catalog/store-address.ts`), as the route `(store)/[group]/page.tsx` does through `resolveStorePage`, `resolveCollectionPage` and the catalog. A draft list or an unknown address is the catch-all's real 404.
- Page: `(store)/collection-page-view.tsx` (metadata and, as a promotion's page since FER-099, its structured data: a `CollectionPage` with its `ItemList`, its cover or its articles' photos (`pageImages`) and the store's `WebSite`, the `BreadcrumbList` and the store's `Organization`), `organisms/store-collection` and `molecules/store-collection-card`, reusing the catalog's cover, trail and cards and the home's row; copy in `storefront.collection` and `seo.llms.collections`. A text's paragraphs are one shared helper now (`src/lib/utils/paragraphs.ts`), also for an article's description and a promotion's terms.
- Search engines: the sitemap and `llms.txt` ("Listas", "Lists") list the published lists with an article to show, each line of `llms.txt` followed by what the list is, as a promotion's (FER-099): its description for search engines, else the start of its intro in that language (`collectionLead`, `src/lib/seo/collection-metadata.ts`, which its page's metadata reads too); with neither, the link alone.
- Docs: `docs/agents/nextjs.md` (store pages, proxy, search engines), `docs/agents/i18n.md`, `design.md` § Storefront, `docs/project/overview.md`, `docs/project/data-model.md`, `src/e2e/AGENTS.md`.
- Tests: unit tests beside every file; `src/server/services/collection-page.integration.test.ts` on real rows (the list's order without its drafts, the suggestions and their pictures, the indexable lists, the proxy's addresses); e2e `src/e2e/tests/store/lists.e2e.ts` (the page in both languages, its metadata and structured data, the HTML a crawler reads without script, the empty list, a draft's and an unknown address's 404, the sitemap and `llms.txt`) and `lists.serial.e2e.ts` ("Seguí recorriendo", which reads the store's whole order of lists); `db.seed.createCollection` takes a cover, an English name, intro texts and a place in the order.

## Acceptance criteria

- `/<slug>` and `/en/<slug>` show a published list's cover, texts, articles and the other lists, and a crawler that runs no script reads them.
- A draft list's address and an unknown one answer 404.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
