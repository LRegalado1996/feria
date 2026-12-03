# FER-101 An open page stops asking the server without end

- **Milestone:** M6 Launch
- **Priority:** P0
- **Status:** done
- **Depends on:** FER-080, FER-100

## Goal

A store page left open on a visitor's screen asks the server for nothing.

## The problem

Found in production on 2026-12-03, looking for what FER-100 had left to cut:

- **The home, open on a computer with its footer on screen, asked for `/contacto` 64 times in 8 seconds**, and went on for as long as the tab stayed there. Sentry's traces hold a phone doing the same to a real visitor on 2026-11-26: some 70 requests in 45 seconds.
- **Why.** Next's router saves a request by guessing an address's route from one it has seen (`experimental.optimisticRouting`, on by default). The proxy serves Spanish from addresses that carry no language, so `/contacto` is really `/es/contacto`. The language pill leads to `/en`, the home in English, and from it the router concluded that any address of one segment is the home in another language. It asked `/contacto` for the home's pieces, got something else and asked again at once. Next has a check for a guess the server contradicts; it did not stop this one (16.4.6).
- **Who meets it.** Whoever sees the pill before the footer: every visitor on a computer, where the pill is in the header; on a phone, whoever opened the menu.
- **What it costs.** Every request runs the proxy in São Paulo and keeps it up, at about USD 0.08 for each hour a tab stays there (Vercel's September 2026 prices), and counts against the plan's million CDN requests a month, which 35 such hours use up.

## Done here

- `experimental.optimisticRouting` is off (`next.config.ts`). The router asks the server for each route it has not seen, as it already did for every Spanish address: it never could learn one from them.

## Acceptance criteria

- A computer-sized window left on the home's footer goes a whole second without a request, held by `src/e2e/tests/store/store-shell.e2e.ts` (281 requests a second without the fix).
- `docs/agents/nextjs.md` says why the setting is off.

## Reporting

Report this ticket in Slack as the `slack-reporting` skill describes. The skill is the only place that says which event goes to which channel and who posts it.
