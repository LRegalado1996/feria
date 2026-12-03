# FER-100 Vercel's usage stays inside the Pro plan

- **Milestone:** M6 Launch
- **Priority:** P0
- **Status:** in progress
- **Depends on:** FER-002, FER-083

## Goal

The store runs the fair on Vercel Pro's USD 20 a month, its included usage credit covering everything it uses. Lucas set a USD 10 cap on charges beyond the plan: past it Vercel pauses the store, so the usage has to stay well under the credit, not near it.

## What it cost (measured 2026-12-01)

Pro started on 2026-11-29. Vercel's billing API (days from 08:00 UTC) charged USD 4.27 from then to 2026-12-01: USD 1.33 of it the plan's own fee for two days, USD 2.94 usage. That is USD 1.30–1.63 of usage a day, on course for USD 40–48 a month, past the credit and past the cap:

| Usage item                                  | 2026-11-29 → 12-01 (USD) | Share of usage |
| ------------------------------------------- | ------------------------ | -------------- |
| Functions: provisioned memory (Fluid)       | 1.57                     | 53 %           |
| Builds: CPU minutes (214 minutes)           | 0.70                     | 24 %           |
| Functions: active CPU                       | 0.21                     | 7 %            |
| Fast Origin Transfer                        | 0.08                     | 3 %            |
| ISR writes                                  | 0.07                     | 2 %            |
| Image transformations                       | 0.06                     | 2 %            |
| Blob data transfer, Fast Data Transfer, CDN | 0.14                     | 5 %            |
| Everything else                             | 0.11                     | 4 %            |

The memory is the problem, and where it comes from (Vercel observability, production, UTC day 2026-11-30):

- **Every request that touches the database stays billed for 30 seconds after it answers.** The pool closed an idle connection after 30 seconds (`idleTimeoutMillis`), and `attachDatabasePool` keeps the instance up, its 2 GB billed, until that happens: the home answered in 0.22 s (first byte, median) and was billed 30.2 s (median). Its 1,495 renders that day were 25 GB-hours, four fifths of the functions' memory.
- **The proxy pays it too, in the visitor's region.** It runs before every page (8,962 invocations that day, in São Paulo for the store's own visitors, in Oregon and Virginia for most of the rest) and reads the coming-soon switch and the store's addresses from the database every 5 seconds per instance: 7.3 s billed on average, 36 GB-hours. Functions and proxy together, 68 GB-hours at USD 0.0106: USD 0.72, the USD 0.70 that day's bill shows.
- **A Sentry uptime check renders the home every minute.** Sentry's automatic monitor asks `https://feria-blond.vercel.app` every 60 seconds from three US regions; it follows the 308 to `market.lucasregalado.com` and gets the home, which reads the database on every render (its `"use cache"` reads are not kept between requests on Vercel). That is the 1,440 renders a day that were not visitors, and with the proxy's run before each, about 70 % of the memory bill.
- No invocation used more than 552 MB of its 2 GB in three days, but Fluid compute's smallest size is 2 GB and `vercel.json` cannot change it (Vercel's docs: memory is set in the dashboard only).

The builds (2026-11-23 → 12-01, 8.5 days): 42 deployments, 32 of `qa`, 7 of `main`, 3 cancelled (docs only, by `scripts/vercel-ignore.sh`, or queued behind a newer commit). No pull request preview and no Dependabot branch deployed: `vercel.json` and the `deploy:preview` label already keep them off. Every merge into `qa` builds, Dependabot's included: on Monday 2026-11-30 six of its merges in ten minutes built in parallel, 128 CPU minutes. On the Enhanced machine (8 cores) a build took 70–95 s, plus 30–46 s packing and uploading the 1–1.3 GB dependency cache; the Sentry source maps were 22–24 s of the build. Lucas has since moved builds to the Basic machine and turned parallel builds off: a branch's builds now wait their turn, and Vercel cancels a waiting build when a newer commit of the branch arrives (`github.autoJobCancelation`, on by default). No build has run on the Basic machine yet.

## Done here

| Change                                                                                                           | Saves a month (estimate, at 2026-11-30's traffic)                | Risk                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The pool closes an idle connection after 7 seconds, not 30 (`IDLE_TIMEOUT_MS`, `src/server/db/connect-retry.ts`) | USD 15–20: the memory goes from about USD 22–26 to about USD 5–7 | Low. Seven seconds is two past the proxy's 5-second windows, so while requests keep coming each window's read reuses the last one's connection (tests pin the two together). After a longer lull the next request opens a new one: milliseconds next to the database, about half a second from the proxy in São Paulo. A failed connection is retried (`ResilientPool`); none reached Sentry since 2026-11-25. |
| Source maps go to Sentry from production builds only (`src/lib/sentry-source-maps.ts`)                           | USD 0.5–1: a fifth of each `qa` build's billed time              | Low. The store is untouched. Errors on `qa` still reach Sentry, with minified stack traces.                                                                                                                                                                                                                                                                                                                    |

## Recommended outside the code (Lucas decides)

- **The Sentry uptime check every 5 minutes instead of every minute**, aimed at `https://market.lucasregalado.com` (Sentry → Monitors → "Uptime Monitoring for https://feria-blond.vercel.app"). About USD 3 a month after this ticket's change (USD 15 before it). Its cost: Sentry calls an outage after 3 failed checks, so after 15 minutes instead of 3.
- **Keep parallel builds off.** A Monday of Dependabot merges then builds two or three times, not six.

## Left for later (after the fair)

- The home reads the database on every render: a static or `"use cache: remote"` home would take it and its proxy run off the functions' bill.
- The proxy's 5-second windows for the switch and the addresses (`SWITCH_TTL_MS`, `ADDRESSES_TTL_MS`): longer windows mean fewer reads, but a flip of the switch takes longer to show, and the e2e suite waits up to 30 seconds for one.
- Every build spends up to 40 % of its machine time packing and uploading a 1–1.3 GB dependency cache; `next build` also type-checks again what CI already checked (9 s of 66).
- Fewer `images.deviceSizes`, so each photo costs fewer transformations; it matters if the store goes back to Hobby's 5,000 a month.

## Acceptance criteria

- The pool's idle timeout is 7 seconds, two past the proxy's 5-second windows, and unit tests pin both.
- Only a production deployment's build uploads source maps, tested on both sides.
- `docs/agents/database.md` and `docs/agents/observability.md` say both rules and why.
- The day after this reaches production: the home's median function duration is under 9 seconds (it was 30.2), and Vercel's billing shows the day's provisioned memory under USD 0.30 (it was 0.70–0.87).

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
