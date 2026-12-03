// Relative imports only: `next.config.ts` loads this file, outside the app's
// aliases.
import { isProductionDeploy } from "./env/deploy";

/**
 * Whether a build sends its source maps to Sentry: a production deployment's
 * build (`isProductionDeploy`) that has Sentry's credentials, and no other.
 * Preparing and uploading them took a fifth of a build machine's time, which
 * Vercel bills, so a `qa` or preview build skips it (FER-100). Its errors
 * still reach Sentry, with minified stack traces; production's, the ones
 * shoppers meet, stay readable.
 */
export function uploadsSourceMaps(
  env: NonNullable<Parameters<typeof isProductionDeploy>[0]>
): boolean {
  return Boolean(env.SENTRY_AUTH_TOKEN) && isProductionDeploy(env);
}
