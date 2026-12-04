# FER-099 A promotion's page for chats, search engines and assistants

- **Milestone:** M4 Storefront and orders
- **Priority:** P1
- **Status:** done
- **Depends on:** FER-049, FER-093

## Goal

A link to a running promotion's page, pasted into WhatsApp or found on a social network, shows a picture that says what the deal is; Google reads the page's title, description and structured data whole; an AI assistant reading `llms.txt` learns in one line what each running promotion is.

## The problem

Found in production on 2026-11-30, on the fair's "3 x $ 600" (FER-090..094), which has no cover:

- Its page named the brand's card (`/es/opengraph-image`) as `og:image`, with `og:image:alt` "LR Market": a chat showed the store's logo, never the promotion.
- `llms.txt` listed the promotion as a bare link, saying nothing of what it is.

## Decision

2026-11-30, Lucas, through the coordinator:

- A promotion without a cover gets a share card of its own, drawn by itself (1200 × 630, Spanish and English): its rule large ("3 x $ 600"), its name, photos of its articles and the LR Market logo, in the store's style and in the promotion's own mark colors (the lime with the ink by default). With a cover, the cover is the card.
- `og:image:alt` and `twitter:image` describe the promotion, never "LR Market" alone.
- Nothing goes through `/_next/image`: the team's image transformations are spent (2026-11-30).
- Structured data: only what Google accepts and is useful (a description, images, the store behind it); no unit price that does not exist.
- `llms.txt`: one line per running promotion saying what it is; paused or ended ones are not listed.

Taken while building:

- The card, on the moss of the store's header: the logo top left; the rule in a pill of the promotion's fill and words, as large as it fits on one line (at most 132 px); the name in capitals under it, in white, at most three lines; on the right half the photos of its first four articles on sale, in the page's order (one whole, two side by side, three as one tall and two stacked, four as a square). A fill too close to the moss (under 3:1) gets a white ring. With no photo the words take the whole card.
- The photos are fetched as an article's card fetches its photo (this site or the deployment's own Blob store, three seconds, 8 MB at most; FER-049), made small (800 px a side at most, upright as the camera said) before the drawing, and cached an hour; a photo that cannot be had is left out, and asked again a minute later, the card without it kept a minute too, so a slow fetch costs one card a minute rather than an hour of chats. The card is a JPEG of about 70 KB with the production promotion's photos.
- Its alt text: "Promo feria 3 x 600: 3 x $ 600 en LR Market", the name, the rule and the store ("{name}: {rule} at {store}" in English).
- What search engines and `llms.txt` are told the promotion is: its lead in the page's language, on one line and cut at a word to a search result's 160 characters; else a sentence made from its rule ("3 x $ 600 en LR Market: llevá 3 artículos de la promo por $ 600."). The production promotion reads "Llevá 3 artículos de bijouterie por $ 600. Combiná los que quieras." and "Take 3 bijouterie pieces for UYU 600. Mix and match."
- Structured data: the page's `CollectionPage` gains `image` (its cover, else the same photos as its card) and `isPartOf` (the store's `WebSite`), and the page adds the store's `Organization`, as an article's page does. No `Offer`: the rule prices three articles together and no one of them, and Google's product results need a price per item.
- The title stays "<name> · <store>": the production promotion's is 31 characters, well inside a result's width.
- A Spanish card's address keeps its `/es` and answers a 308 to the same card first, as an article's does (FER-087, which now covers both).

## Scope

- The card's route beside the page, the page's metadata naming no image of its own without a cover (Next names the card for the open graph and, with no `twitter` of the page's, for Twitter's tags too), and its alt text.
- The page's structured data and description.
- `llms.txt`'s line for each running promotion, in each language.

Built as:

- `src/app/[locale]/(store)/promos/[slug]/opengraph-image.tsx`, drawing `promotionCardElement` (`src/lib/seo/promotion-card.tsx`) inside a cached function, as an article's card does; the JPEG step is shared with it (`encodeShareCard`, `src/lib/seo/share-card-response.ts`).
- `readPromotionCard` (`src/server/cache/promotion.ts`: the running promotion's rule, words, colors and its first photos on sale, on the store's day, under the catalog's tag) and `readCardPhoto` (`src/server/cache/share-photo.ts`, with `cardPhoto` in `src/lib/seo/card-jpeg.ts`).
- `promotionSearchTexts` (`src/lib/seo/promotion-metadata.ts`), read by the page, its card and `llms.txt`, and the photos that show it without a cover (`sharePhotos` in `src/lib/seo/page-images.ts`, which a list's page shares since FER-096).
- `collectionPage` (`src/lib/seo/structured-data.ts`) takes `images` and `isPartOf`.
- `listRunningPromotionPages` (`src/server/services/promotion-page.ts`) answers each promotion's rule and lead, and leaves out a kind that has no page; `buildStoreLlms` writes `- [name](address): what it is`.
- Copy: `storefront.promotion.cardAlt` and `cardAltUnnamed` in `src/content/{es,en}/storefront.ts`.
- E2E: `src/e2e/tests/store/promotions.e2e.ts` (§ A promotion for chats, search engines and assistants).

## Deploy

Nothing to do by hand. After the deploy: open the production promotion's card in both languages, read its page's `og:` tags and `llms.txt`, run Google's Rich Results test on the page, and request its indexing in Search Console.

## Acceptance criteria

- Without a cover, the `og:image` and `twitter:image` of `/promos/<slug>` and `/en/promos/<slug>` are the promotion's own card, a 1200 × 630 JPEG showing its rule, name and articles' photos, and their alt text names the promotion and its rule. With a cover, the cover.
- Google's Rich Results test reads the page's structured data without errors.
- `/llms.txt` and `/en/llms.txt` say on one line what each running promotion is; a paused or ended one is not listed.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
