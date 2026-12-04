# FER-097 A list as a row on any page

- **Milestone:** M4 Storefront and orders
- **Priority:** P1
- **Status:** done
- **Depends on:** FER-095, FER-096

## Goal

The page editor adds any published list as a row of its page, the home included, so the home can separate its banners and spotlights with rows of lists ("Ojo turco", "Iniciales") and lead to each list's page.

## Decision

2026-11-30, Lucas: for pages such as the home, choose which lists to show. He also asked that two dark blocks (a banner, a spotlight) never follow each other: at least one row of articles between them.

Taken while building, for Lucas to confirm:

- The row's title is the list's name and its "Ver todo" leads to the list's page; it shows the list's first published articles in the list's order, as the other rows do.
- A draft list's row shows nothing on the store, as a category with no published article does.
- The editor offers drafts too, marked ("Lista (borrador): Verano"), so a page can be arranged before its list is published; under the row it says that it does not show until then.
- A row shows up to 12 articles and keeps a sold-out one, marked, as a category's row does.
- A list's row added from "Agregar bloque" goes last, like a category's on a page that is not the home; the arrows move it. The editor does not keep two dark blocks (a banner, a spotlight) apart by itself: it is the order the admin gives that puts a list's row between them.
- Deleting a list takes its rows off every page at once; the question before deleting now says so.

## Scope

- A new block kind, `collection`, with the list it shows (migration `0039`): one row per list per page.
- "Agregar bloque" offers the store's lists on every page, the home included; the editor names the block after its list.
- The storefront's row, its "Ver todo" and the page's structured data.

Built as:

- The block `collection` (`PAGE_SECTION_KINDS`, `pageSectionSchema`), its list in `page_section.collectionId` (migration `0039_list_rows`): a (store, list) key, so a row names a list of its own store, deleted with it; once per page (a unique pair); `docs/project/data-model.md` § Pages and sections.
- The read: `listCollectionRows` (`src/server/services/collection-page.ts`), the published lists a page places with their names, pages and first published articles, shared with the list's own page; `getPageContent` composes them as rows (`composePageSections`), and `pageRowHeading` names every row and says where its "Ver todo" leads, on the page and in its structured data. Every list write drops the catalog's tag, which each page's cached read carries.
- The save: `savePageLayout` holds the store's lists `FOR KEY SHARE`, so a list deleted meanwhile is "List not found", never a foreign key's failure.
- The editor: `organisms/page-editor` offers every list (`page.get` answers `collections`, with each one's articles), names its row after it and previews it (`previewPageContent`).
- Tests: unit tests beside every file; `src/server/services/page.integration.test.ts` (what a row shows, the draft, the deletion, the table's checks, and a deletion racing a save, seen failing with the lock removed); e2e `src/e2e/tests/admin/list-rows.serial.e2e.ts` (a page and the home, both languages, until the list is deleted).

## Deploy

Migration `0039` only adds a column, its key, its index and its checks, and widens the check on a block's kind: nothing to do by hand when it deploys.

The previous build, while it still serves tabs pinned to it (`docs/agents/skew-protection.md`), draws a block kind it does not know as a "Destacados" row, and an admin's tab on it cannot save that page's order, nor add a banner or a spotlight between its rows (the save is refused and nothing is lost). Before adding a list row to a page in production, set the new deployment's Skew Protection Threshold in Vercel.

**Rollback.** Before rolling production back past this release, take the list rows off every page ("Quitar" in the page's editor). An admin's tab opened on this release keeps writing through it after the rollback (`docs/agents/skew-protection.md`), so reload it too. A build without FER-097 shows "Destacados" in a list row's place (nothing, when no featured article can be shown) and cannot save a page that holds one: its form does not know the block, and a banner or a spotlight added between the rows is refused by the table's check (`page_section_collection_target`), since that build writes the row without its list. Nothing is lost, and the migration can stay: that build writes none of its column. After a rollback done without this, take the rows out of the database: `delete from page_section where kind = 'collection'`.

## Acceptance criteria

- A list added to a page in the editor shows on that page as a row with its name, its articles and "Ver todo", in both languages, in the place the editor put it.
- Deleting a list removes its rows from every page.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
