import { withSentryConfig } from "@sentry/nextjs/config";
import { withBotId } from "botid/next/config";
import type { NextConfig } from "next";

import "./src/env.js";
import { blobImagePatterns } from "./src/lib/blob/host";
import { uploadsSourceMaps } from "./src/lib/sentry-source-maps";

// ── Security headers ─────────────────────────────────────────────────────────
// Here and not in vercel.json, so a standalone or Docker build sends them too.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const config: NextConfig = {
  // ── Output ─────────────────────────────────────────────────────────────────
  // Vercel's adapter packages the app itself; standalone is for the CI e2e
  // runtime, which boots `.next/standalone/server.js` directly.
  ...(process.env.VERCEL === "1" ? {} : { output: "standalone" }),

  reactStrictMode: true,
  allowedDevOrigins: ["*.feria.localhost"],

  // ── Rendering (docs/agents/nextjs.md) ──────────────────────────────────────
  // Dynamic by default: a request-time read (session, headers, cookies, the
  // clock) sits under <Suspense> or behind `use cache`, and Next prerenders the
  // rest into a static shell that a <Link> prefetches ahead of the click.
  cacheComponents: true,
  partialPrefetching: true,
  // Automatic memoization. A component that reads a library's mutable instance
  // during render (TanStack Table) opts out with "use no memo".
  reactCompiler: true,
  experimental: {
    // The compiler as native code inside Turbopack, so no Babel plugin is
    // installed. Throws unless `reactCompiler` is on, and under webpack.
    turbopackRustReactCompiler: true,
    // Off: the router would guess an address's route from one it has seen,
    // and the proxy serves Spanish from addresses that carry no language.
    // `/en` (the home) taught it that `/contacto` is a home too, and the
    // browser asked for it without end, several times a second, for as long
    // as its link was on screen (FER-101, Next 16.4.6).
    optimisticRouting: false,
  },

  // Uploaded images (FER-011) are served by `next/image` from this
  // deployment's own Blob store only, the host its token names.
  images: {
    remotePatterns: blobImagePatterns(process.env.BLOB_READ_WRITE_TOKEN),
  },

  headers: async () =>
    await Promise.resolve([{ source: "/(.*)", headers: SECURITY_HEADERS }]),

  // Vercel gives these to the server only. The browser needs them to resolve
  // its Sentry environment (src/lib/env/deploy.ts `readClientDeployEnv`): the
  // branch is what tells qa apart from a throwaway preview.
  env: {
    NEXT_PUBLIC_VERCEL: process.env.VERCEL ?? "",
    NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV ?? "",
    NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF: process.env.VERCEL_GIT_COMMIT_REF ?? "",
    NEXT_PUBLIC_VERCEL_TARGET_ENV: process.env.VERCEL_TARGET_ENV ?? "",
  },
};

// Inert without a DSN at runtime. Source maps upload only from a production
// deployment's build with SENTRY_AUTH_TOKEN (plus SENTRY_ORG and
// SENTRY_PROJECT): a qa or preview build skips the upload, about a fifth of
// its billed build time (FER-100), and a local build needs no Sentry
// credentials.
// BotID (FER-026) adds the rewrites its browser script and checks travel
// through; they are inert off Vercel, where the script is never loaded.
export default withSentryConfig(withBotId(config), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  // Browser events go through this app's own origin, past ad blockers.
  tunnelRoute: "/monitoring",
  sourcemaps: { disable: !uploadsSourceMaps(process.env) },
  // `next build` is Turbopack, where every `webpack.*` option is inert. These
  // are the Turbopack spellings; re-check them on a @sentry/nextjs bump.
  _experimental: {
    // A check-in monitor per vercel.json cron, so a dead cron is an alert
    // rather than silence.
    vercelCronsMonitoring: true,
    // Replay and breadcrumbs name the React component, not a minified path.
    turbopackReactComponentAnnotation: { enabled: true },
  },
});
