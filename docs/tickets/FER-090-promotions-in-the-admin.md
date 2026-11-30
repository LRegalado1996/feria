# FER-090 Promotions in the admin

- **Milestone:** M3 Admin
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-019, FER-043

## Goal

The store runs price promotions, starting with the fair's "3 x $ 600" on bijouterie, and the next ones are made from the admin, not in the code: a promotion is a rule, a set of articles, the days it runs and a switch.

## Decision

2026-11-26, Lucas: the "3 x $ 600" promo (three bijouterie articles of $ 250 for $ 600) is the first of several, so they get a section of the admin instead of a fixed column on the article. His answers, in order:

- **Which articles:** chosen one by one, with a shortcut that adds every article a category holds; a new article joins from the promotion's screen (the shortcut again, or a search) or from its own screen, where each promotion is a box to tick ("las dos formas").
- **Kinds:** only "N articles for $ X" for now, with the way left open for others (no kind chosen yet).
- **An article in two promotions:** allowed, and the cart applies the best one for the shopper ([FER-091](FER-091-the-cart-charges-the-promotion.md)).
- **Where it shows:** a mark on the article ([FER-092](FER-092-promotion-mark-on-articles.md)), a page of its own with its terms and a cover ([FER-093](FER-093-promotion-page.md)), and suggestions in the cart ([FER-094](FER-094-cart-suggestions-for-a-promotion.md)), all for the fair.
- **The cart's message:** only when one article is missing to complete a combo, counting the combos ("Agregá un artículo más y aprovechá 2 promos de 3 x $ 600"): FER-091.

Taken while building, for Lucas to confirm:

- A new promotion starts **paused**, with no days and no articles: nothing changes in the cart until it is switched on. The list says where each one stands: Activa, Programada (its first day is ahead), Terminada (its last day is behind) or Pausada.
- How many articles make a combo and its price are both his to set (2 to 10 articles), so "2 x $ 450" is the same kind of promotion.
- The days count both ends, in Montevideo's business day, like a banner's; either may be left empty.
- Its page's address is `/promos/<slug>`, made from the Spanish name and editable; the page itself is FER-093.
- The shortcut adds what the category holds the moment it is used, drafts included (a draft is not sold until it is published); a group adds its categories' articles. An article uploaded later joins by the shortcut again, the search, or the box on its own screen: never by itself.
- The editor points out an article whose price is not the one most of the promotion's articles have: the combo costs the same however they are mixed, so a pricier article in it gives more away.
- The rule's words come from the numbers ("3 x $ 600", "3 for UYU 600" in English), so they are never typed or translated by hand. The name, the explanation and the terms are his, in Spanish and optionally English.

## Scope

- Tables `promotion`, `promotion_translation`, `promotion_product` (migration `0033_promotions`): `docs/project/data-model.md` § Promotions. `kind` is text held by a CHECK, like `page_section.kind`, so a new kind needs no `ALTER TYPE`.
- Schemas and constants: `src/lib/schemas/promotion`; the rule's and the days' words: `src/lib/promotion/labels.ts`.
- Service `src/server/services/promotion.ts`, router `promotion` (`src/server/api/routers/promotion.ts`): list, get, create, update, delete, add articles, add a category, take an article out, and an article's promotions (read and set). Every write drops the cached catalog, since the next tickets show promotions in it. The promotion's address is picked under the store's promotion lock; adding to a promotion holds it (`FOR KEY SHARE`) before the articles, in id order, as every writer pairing the two does.
- The covers are uploads of purpose `cover`, listed for the orphan cleanup (`IMAGE_URL_COLUMNS`).
- Admin: the section `promotions` (`/admin/promotions`, `/admin/promotions/<id>`), `organisms/promotion-manager`, `organisms/promotion-editor`, `molecules/new-promotion-form`, `molecules/promotion-form`, `molecules/promotion-articles`, `molecules/promotion-state-chip`, and on the article's screen `molecules/article-promotions`. Hooks in `src/lib/hooks/promotion`. Copy in `src/content/{es,en}/promotions.ts`.
- E2E: `src/e2e/tests/admin/promotions.e2e.ts`; the fixtures capture a promotion created through the screen and seed one (`db.seed.createPromotion`).

## Deploy

The migration only creates the three tables. On its own this ticket changes nothing a shopper sees: create the "3 x $ 600" promotion (Bijouterie with the shortcut) once it is live, and switch it on when FER-091 is live too, so the cart charges it.

## Acceptance criteria

- An admin creates a promotion from its name, how many articles and the combo's price; it opens its editor, paused.
- The editor saves its names, rule, address (refusing one another promotion holds), switch, days, explanation, terms and cover, in both languages, and follows another tab's save without losing what is typed.
- The shortcut adds every article a category holds (a group: its categories'), says how many were new, and adding one again changes nothing; the search adds one article; an article can be taken out.
- An article's screen lists every promotion with its rule and state, ticked when it is in it, and a tap saves at once.
- The list shows each promotion's name, rule, state, days and article count; deleting asks first.
- Two promotions created at once with the same name each get their own address; an article added while its promotion is deleted answers "not found", never a server error.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
