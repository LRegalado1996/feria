# FER-095 Lists in the admin

- **Milestone:** M3 Admin
- **Priority:** P1
- **Status:** in progress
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

## Scope

- Tables `collection`, `collection_translation` and `collection_product` (migration `0038`): a list's address, its order, whether it is published and its cover; its words per language; its articles in their order.
- The address check shared by categories, pages and lists, under the store's category lock, on every path that creates or renames one.
- The `collection` oRPC router (admin only): list, get, create, update, delete, reorder.
- The admin section "Listas": the lists with their address, how many articles and whether published; a new list from its name; the list's screen with its texts, cover, address, "Publicada" and its articles (add, order, remove).

Out of scope: the public page (FER-096), the row on a page (FER-097), Destacados and Más vendidos (FER-098).

## Acceptance criteria

- A list made in the admin keeps its texts, cover, address and articles in their order after a reload, in both languages.
- A list cannot take the address of a category, a page, another list or a word of the site, nor can a category or a page take a list's.
- A signed-out caller is refused by every procedure.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
