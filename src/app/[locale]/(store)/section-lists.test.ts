import { describe, expect, test, vi } from "vitest";

import type { PageContent } from "@/lib/page/content";

import { sectionLists } from "./section-lists";

vi.mock("server-only", () => ({}));

const ORIGIN = "https://lrmarket.example";

interface Listed {
  slug: string;
  title: string;
}

const RING = { slug: "anillo-sello", title: "Anillo sello" };
const CHAIN = { slug: "cadena-corona", title: "Cadena corona" };

/** A page with one block of each kind, none on its cover. */
function makeContent(): PageContent<Listed> {
  return {
    cover: [],
    sections: [
      { key: "how_to_buy", kind: "how_to_buy" },
      {
        articles: [RING, CHAIN],
        collection: {
          id: 8,
          lang: "es",
          name: "Ojo turco",
          path: "/ojo-turco",
        },
        key: "collection:8",
        kind: "collection",
      },
      {
        articles: [CHAIN],
        category: {
          id: 4,
          lang: "es",
          name: "Cadenas",
          path: "/bijouterie/cadenas",
        },
        key: "category:4",
        kind: "category",
      },
      { articles: [RING], key: "featured", kind: "featured" },
      {
        banner: {
          ctaLabel: null,
          href: null,
          id: 3,
          image: { height: 1, url: "/seed/ring-1.jpg", width: 1 },
          lang: "es",
          phoneImage: null,
          title: "Encontranos",
        },
        key: "banner:3",
        kind: "banner",
      },
      {
        key: "spotlight:5",
        kind: "spotlight",
        spotlight: { article: CHAIN, id: 5, label: null, phrase: null },
      },
    ],
  };
}

describe("sectionLists", () => {
  test.each([
    ["es", "", "Destacados"],
    ["en", "/en", "Featured"],
  ] as const)(
    "in %s, lists each row's articles under the name the page gives it, a list's among them, and nothing for a banner or how to buy",
    (locale, prefix, featured) => {
      vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
      const lists = sectionLists(makeContent(), locale).map((list) => ({
        items: list.itemListElement.map((item) => [item.name, item.url]),
        name: list.name,
      }));
      const ring = [RING.title, `${ORIGIN}${prefix}/productos/anillo-sello`];
      const chain = [CHAIN.title, `${ORIGIN}${prefix}/productos/cadena-corona`];

      expect(lists).toEqual([
        { items: [ring, chain], name: "Ojo turco" },
        { items: [chain], name: "Cadenas" },
        { items: [ring], name: featured },
        // An article in the spotlight, a list of one named after it.
        { items: [chain], name: CHAIN.title },
      ]);
    }
  );
});
