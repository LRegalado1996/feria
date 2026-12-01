# FER-095 Lists in the admin

- **Milestone:** M3 Admin
- **Priority:** P1
- **Status:** done
- **Depends on:** FER-043, FER-060

## Goal

The admin creates lists of articles ("Listas"), independent of the categories, and fills each by hand in the order it wants: "Verano", "Ojo turco", "Iniciales". An article can be in many lists and stays in its category. Each list later has a page of its own (FER-096) and can be shown as a row on any page, the home included (FER-097). Destacados and Más vendidos become two of them (FER-098).

## Decision

2026-11-30, Lucas, asked in the admin's terms:

- Lists are made and filled by hand, apart from the articles; any page chooses which lists to show.
- A list's address is at the top level like a category's (`/ojo-turco`), so it shares the address space with the categories and the pages: no two of them, and no word of the site, take the same address.
- A list has a cover (a computer photo and an optional phone photo, as a category's page) and an intro text shown on its page, besides its search title and description in each language. No filters and no place in the header.

Taken while building, for Lucas to confirm:

- A new list is a draft until "Publicada" is ticked: a draft has no page and shows in no row, so it can be filled first.
- Up to 60 articles per list, in the order the admin sets; the list's own order of the lists (the screen's) is the order "Seguí recorriendo" suggests them in (FER-096).
- English is optional, as for a promotion: the English texts exist only while the English name does.
- Two lists may share a name: each gets its own address (`ojo-turco`, `ojo-turco-2`), as promotions do; categories refuse a repeated Spanish name.
- A list may hold a draft or a sold-out article, marked as such in its screen, so it can be put together before its articles are published; the page and the rows (FER-096, FER-097) leave out what the store cannot show.
- The list's screen is one form saved by "Guardar": its articles are added, moved and taken out in place and saved with the rest. A save that names an article deleted meanwhile is refused whole and says so; the row reads "Artículo borrado" to take it out.
- The lists are ordered with up and down buttons, as a page's blocks are; no dragging.

## Scope

- Tables `collection`, `collection_translation` and `collection_product` (migration `0038`): a list's address, its order, whether it is published and its cover; its words per language; its articles in their order.
- The address check shared by categories, pages and lists, under the store's category lock, on every path that creates or renames one.
- The `collection` oRPC router (admin only): list, get, create, update, delete, reorder.
- The admin section "Listas": the lists with their address, how many articles and whether published; a new list from its name; the list's screen with its texts, cover, address, "Publicada" and its articles (add, order, remove).

Out of scope: the public page (FER-096), the row on a page (FER-097), Destacados and Más vendidos (FER-098).

Built as:

- Tables `collection`, `collection_translation`, `collection_product` (`src/server/db/schema/collection.ts`, migration `0038_lists`): `docs/project/data-model.md` § Lists. Limits and schemas in `src/lib/schemas/collection`: 60 articles, a name of 60 characters, an intro text of 1000, search texts of 70 and 160, the cover's description of 200.
- The address space: `takenAddresses` and `assertAddressFree` (`src/server/services/address-space.ts`) read the site's own words and every category's, page's and list's address. `createCategory` takes the first address free of them; `createPage`, `updatePage` and a list's create and save check against them; all under the categories' lock. The page form's conflict now names lists too ("Ya hay una página, una lista o una categoría en esa dirección.").
- Service `src/server/services/collection.ts` and router `collection` (`src/server/api/routers/collection.ts`, REST under `/admin/lists`): list, get (the list, its words, cover and articles' ids in order, and the store's articles with their first photo, in one read-only snapshot), create, update (everything at once, the articles replaced whole), delete and reorder. Every write takes the lists' lock (`collection:<storeId>`) first and the categories' after it when it sets an address, holds the articles it names `FOR KEY SHARE`, drops the cached catalog (`writeToCatalog`) and deletes the photos it no longer shows once it commits (`discardBlobs`). Covers are uploads of purpose `cover`, listed in `IMAGE_URL_COLUMNS`.
- Admin: the section `lists` after `categories` (`/admin/lists`, `/admin/lists/<id>`, icon `LayoutList`), `organisms/collection-manager`, `organisms/collection-editor`, `molecules/new-collection-form`, `molecules/collection-form`, `molecules/collection-articles` and `molecules/collection-status-chip` (design.md § Admin, "The lists"); hooks in `src/lib/hooks/collection` and `useFocusAfterChange` (`src/lib/hooks/ui`); copy in `src/content/{es,en}/lists.ts`.
- Tests: unit tests beside every file; `src/server/services/collection.integration.test.ts` holds the address space across categories, pages and lists, and the two-writer tests (two lists named alike at once; a list moved onto the address a category is taking, and the other way round; an article deleted while a save names it), each seen failing with its lock removed. E2E: `src/e2e/tests/admin/lists.e2e.ts` and `lists.serial.e2e.ts` (the lists' order); the fixtures capture a list created through the screen and seed one (`db.seed.createCollection`).

## Deploy

Migration `0038` only creates the three tables. Nothing to do by hand: "Listas" shows in the admin, and nothing changes for shoppers until FER-096 and FER-097.

## Acceptance criteria

- A list made in the admin keeps its texts, cover, address and articles in their order after a reload, in both languages.
- A list cannot take the address of a category, a page, another list or a word of the site, nor can a category or a page take a list's.
- A signed-out caller is refused by every procedure.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
