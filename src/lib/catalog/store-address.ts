import { PROMOTIONS_PATH } from "@/lib/catalog/paths";

/**
 * Where the proxy sends an address no route of the store answers: three
 * segments, one more than a category's page under its group takes, so it
 * reaches the catch-all `(store)/[...rest]`, whose only prerendered address
 * it is. That page is static output that calls `notFound()`, so its status
 * is a real 404, decided at the build: no request renders it again.
 */
export const UNKNOWN_ADDRESS_PATH = "/__unknown__/__unknown__/__unknown__";

/**
 * The addresses of one or two segments that a route of their own answers
 * before `[group]` and `[group]/[category]` can (`*` is any one segment).
 * The proxy leaves them alone; `store-address.test.ts` holds this list to
 * the app's folders, so a new page of that shape fails until it is added.
 */
export const OWN_ROUTES: readonly string[] = [
  "/admin",
  "/admin/*",
  "/cart",
  "/coming-soon",
  "/contacto",
  "/design",
  "/llms.txt",
  "/opengraph-image",
  "/orders/*",
  "/politicas/cambios",
  "/politicas/envios",
  "/politicas/terminos",
  "/productos",
  "/productos/*",
  "/promos/*",
];

/**
 * What the proxy knows of the store's addresses: its categories, its
 * pages, its published lists and its running promotions.
 */
export interface StoreAddresses {
  /** Every category and group, shown or not, at its page's address. */
  categories: readonly { path: string; slug: string }[];
  /**
   * The slugs of the published lists (FER-096), each a page at `/<slug>`:
   * a draft has none, for anyone.
   */
  collections: readonly string[];
  /** Every page built from sections (FER-060), drafts included. */
  pages: readonly { isHome: boolean; isPublished: boolean; slug: string }[];
  /**
   * The slugs of the promotions running on the day the addresses were
   * read (FER-093): the only ones with a page.
   */
  promotions: readonly string[];
}

/**
 * What an address of the store is, as its route would find out after the
 * response started: a page or a category to render; a page only a signed-in
 * admin may see; nothing; or another address it leads to, the home's
 * (`/`, temporary: the home can change, FER-070) or a category's under its
 * current group (permanent, its query kept: a link shared before a move
 * still finds the page and its selection).
 */
export type AddressAnswer =
  | { kind: "draft" }
  | { kind: "page" }
  | { kind: "unknown" }
  | { keepQuery: boolean; kind: "redirect"; path: string; status: 307 | 308 };

/** A percent-escaped ASCII character (`%62` is `b`). */
const ASCII_ESCAPE = /%([0-7][\da-f])/giu;

/**
 * A segment as its route reads it, `%62ijouterie` as `bijouterie`. A slug
 * is ASCII letters, digits and hyphens only, so only ASCII escapes can
 * spell one; any other escape stays as written and matches no slug, as the
 * route finds no page for it either. Nothing here can throw.
 */
function decoded(segment: string): string {
  return segment.replaceAll(ASCII_ESCAPE, (_escape, hex: string) =>
    String.fromCodePoint(Number.parseInt(hex, 16))
  );
}

/**
 * `/a/b` → `["a", "b"]`, each segment decoded as above; `null` with an
 * empty segment (`/`, `//a`, `/a//b`).
 */
function segmentsOf(pathname: string): [string, ...string[]] | null {
  const [first, ...rest] = pathname.slice(1).split("/");

  return first && !rest.includes("")
    ? [decoded(first), ...rest.map(decoded)]
    : null;
}

function ownRoute(segments: readonly string[]): boolean {
  return OWN_ROUTES.some((route) => {
    const parts = route.slice(1).split("/");

    return (
      parts.length === segments.length &&
      parts.every((part, index) => part === "*" || part === segments[index])
    );
  });
}

/** The category at `slug`'s answer for an address that asked for `asked`. */
function categoryAnswer(
  addresses: StoreAddresses,
  slug: string,
  asked: string
): AddressAnswer | null {
  const found = addresses.categories.find((entry) => entry.slug === slug);

  if (!found) {
    return null;
  }

  return found.path === asked
    ? { kind: "page" }
    : { keepQuery: true, kind: "redirect", path: found.path, status: 308 };
}

/**
 * Whether `segments` is a promotion's page (FER-093), `/promos/<slug>`: a
 * route of its own the proxy still decides, since only the promotions
 * running today have a page, and the route could no longer answer 404
 * once its response started.
 */
function isPromotionAddress(segments: readonly string[]): boolean {
  return segments.length === 2 && segments[0] === PROMOTIONS_PATH.slice(1);
}

/**
 * Whether the proxy decides `pathname` (without its language): an address
 * of one or two segments that `[group]` or `[group]/[category]` answers,
 * or a promotion's page. Not the home, another of {@link OWN_ROUTES},
 * three segments or more (the catch-all's real 404 already), or one with
 * an empty segment.
 */
export function decidesAddress(pathname: string): boolean {
  const segments = segmentsOf(pathname);

  return (
    segments !== null &&
    (isPromotionAddress(segments) ||
      (segments.length <= 2 && !ownRoute(segments)))
  );
}

/**
 * The answer for `pathname` (without its language) as the store's routes
 * give it: a promotion's page while it runs (FER-093); else a page built
 * from sections first, then a published list (FER-096), then a category,
 * the one named by the last segment, as `(store)/catalog-page.tsx` reads
 * it. `null` for every address the proxy does not decide
 * ({@link decidesAddress}).
 */
export function answerAddress(
  addresses: StoreAddresses,
  pathname: string
): AddressAnswer | null {
  const segments = segmentsOf(pathname);

  if (!segments || !decidesAddress(pathname)) {
    return null;
  }

  const [first, second] = segments;
  // The address as the route reads it, escapes decoded.
  const asked = `/${segments.join("/")}`;

  if (isPromotionAddress(segments)) {
    return second !== undefined && addresses.promotions.includes(second)
      ? { kind: "page" }
      : { kind: "unknown" };
  }

  if (second !== undefined) {
    return categoryAnswer(addresses, second, asked) ?? { kind: "unknown" };
  }

  const page = addresses.pages.find((entry) => entry.slug === first);

  if (page?.isHome) {
    return { keepQuery: false, kind: "redirect", path: "/", status: 307 };
  }

  if (page) {
    return page.isPublished ? { kind: "page" } : { kind: "draft" };
  }

  // A draft list is not listed: it falls to the categories, which never
  // share its address, and is the store's not-found page.
  if (addresses.collections.includes(first)) {
    return { kind: "page" };
  }

  return categoryAnswer(addresses, first, asked) ?? { kind: "unknown" };
}
