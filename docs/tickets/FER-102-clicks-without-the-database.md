# FER-102 A click never waits for the database in the proxy

- **Milestone:** M6 Launch
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-034, FER-069, FER-100

## Goal

A visitor in Uruguay who clicks a link gets the page at the speed of the CDN, and the proxy's server goes back to sleep as soon as it has answered.

## The problem

Measured on 2026-12-03 from Uruguay, on an article's page already in the CDN of São Paulo:

| What the proxy does before the page                     | Time to the first byte |
| ------------------------------------------------------- | ---------------------- |
| Nothing: it remembers what it read less than 5 s ago    | 0.08 s                 |
| Reads whether the store is open, on a connection it has | 0.54 s                 |
| Opens a connection first                                | 1.27 s                 |

The proxy runs in São Paulo and the database is in Virginia: each trip there and back is 115 ms, a read takes four of them, and a new connection six more. A category's page also reads the store's addresses, up to six trips more. People click every 10 to 60 seconds, so almost every click paid one of the last two rows. FER-100 closes an idle connection after 7 seconds instead of 30, which would have moved most clicks from the second row to the third.

It is also what the proxy costs: a server that reads the database is billed until its connection closes, so one visitor looking around for three minutes kept a 2 GB server up for all three.

## Done here

- What a server of the region reads is kept for the region's other servers, in Vercel's Runtime Cache (`src/server/cache/region-copy.ts`), where it answers in about 5 ms. The switch (`storefront-switch.ts`) and the addresses (`store-addresses.ts`) are read through it.
- **A flip of the switch is seen sooner than before: within about 2 seconds, 5 at the very most** (it was 5). Saving it drops the copy in every region (Vercel: within 300 ms), and each server trusts what it has for 2 seconds. A read that was already on its way when the switch was flipped could put the old value back, so the copy is dropped again 3 seconds later.
- **A database outage leaves the store as it was,** open or closed, while a copy can answer. Before, it closed an open store within seconds. Without a copy it still closes: an outage never opens a closed store.
- **If the drop were ever lost,** the copy is read again every five minutes while visitors keep coming. After a quiet spell the first visitor may get the old answer once, and the read it starts makes the next one right.
- **One step after the release:** reload any admin tab opened before it, before opening or closing the store. Such a tab can still save through the previous build (`docs/agents/skew-protection.md`), which drops no copy.
- **Addresses** need no drop: an address the copy does not know is looked up in the database before it is refused, so a category, a page or a promotion made a moment ago answers at once, and one just taken down shows its not-found page as before (its status stays 200 until the copy is read again).
- Prices, stock, articles, promotions, the cart and the order do not go through this copy.
- Off Vercel, and when the cache fails or takes over 300 ms, the proxy asks the database as it always did.

## What it saves

- Time: 0.5 to 1.2 seconds on almost every click.
- Money: the proxy's memory, some USD 0.0015 of the cost of a three-minute visit. At 300 visits a day, USD 5 to 9 a month. The cache itself costs about USD 0.50 at that traffic (a read every 2 to 5 seconds per server in use).

## Acceptance criteria

- Unit tests hold the copy's life, its renewal, both drops and every way it can fail (`src/server/cache/region-copy.test.ts`).
- On a Vercel preview (2026-12-03): a copy five minutes old answered and was renewed behind the answer; a drop was seen in 0.4 seconds; an old value put back on purpose a second later was gone with the second drop.
- In production, an article's page answers its first byte in about the same time 6 and 40 seconds after the last request as right after it.
- `docs/agents/nextjs.md` § Proxy says how the two reads work.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
