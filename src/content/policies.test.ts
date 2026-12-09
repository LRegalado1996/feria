import { describe, expect, test, vi } from "vitest";

import { policies as en } from "./en/policies";
import { policies as es } from "./es/policies";
import { getPolicies, type PoliciesCopy } from "./policies";

// `server-only` throws on import outside a React Server Components build.
vi.mock("server-only", () => ({}));

const PLACEHOLDER = /\{\w+\}/gu;

const PAGES = ["shipping", "exchanges", "terms"] as const;

/** Every string of the copy, by where it is. */
function strings(copy: PoliciesCopy): [where: string, text: string][] {
  return [
    ["atWhatsapp", copy.atWhatsapp],
    ...Object.entries(copy.links).map(
      ([key, text]) => [`links.${key}`, text] satisfies [string, string]
    ),
    ...PAGES.flatMap((key) => {
      const page = copy.pages[key];

      return [
        [`${key}.description`, page.description],
        [`${key}.lead`, page.lead],
        [`${key}.updated`, page.updated ?? null],
        [`${key}.closing`, page.closing ?? null],
        ...page.sections.flatMap((section) => [
          [`${key}#${section.id}.title`, section.title],
          ...section.body.flatMap((block, at) =>
            typeof block === "string"
              ? [[`${key}#${section.id}.${at}`, block]]
              : block.map((item, row) => [
                  `${key}#${section.id}.${at}.${row}`,
                  item,
                ])
          ),
        ]),
      ].filter((entry): entry is [string, string] => entry[1] !== null);
    }),
  ];
}

/** Where each string is and the values it takes. */
function placeholders(copy: PoliciesCopy) {
  return Object.fromEntries(
    strings(copy).map(([where, text]) => [
      where,
      [...text.matchAll(PLACEHOLDER)].map((match) => match[0]),
    ])
  );
}

describe("getPolicies", () => {
  test.each([
    ["es", es, "Queremos que estés conforme con lo que compraste."],
    ["en", en, "We want you to be happy with what you bought."],
  ] as const)("returns the %s policy pages' words", (locale, copy, opening) => {
    expect(getPolicies(locale)).toBe(copy);
    expect(getPolicies(locale).pages.exchanges.lead.startsWith(opening)).toBe(
      true
    );
  });
});

describe("the policy pages' words", () => {
  test("both languages have the same sections, paragraphs and lists, taking the same values in the same places", () => {
    expect(placeholders(en)).toEqual(placeholders(es));
    // The comparison above is not vacuous: sentences do take values.
    expect(placeholders(es)["shipping#al-recibirlo.0"]).toEqual([
      "{exchangesPage}",
    ]);
    expect(placeholders(es)["exchanges#cambios.title"]).toEqual(["{days}"]);
    expect(placeholders(es)["exchanges#cambios.1.3"]).toEqual([]);
  });

  test.each([
    ["es", es],
    ["en", en],
  ] as const)("no %s string is left empty", (_locale, copy) => {
    expect(
      strings(copy)
        .filter(([, text]) => text.trim() === "")
        .map(([where]) => where)
    ).toEqual([]);
  });

  test.each([
    ["es", es],
    ["en", en],
  ] as const)(
    "a %s sentence takes only the values the page fills",
    (_locale, copy) => {
      const taken = new Set(
        strings(copy)
          .filter(([where]) => where !== "atWhatsapp")
          .flatMap(([, text]) => text.match(PLACEHOLDER) ?? [])
      );

      expect(taken).toEqual(
        new Set([
          "{amount}",
          "{atWhatsapp}",
          "{contactPage}",
          "{date}",
          "{days}",
          "{exchangesPage}",
          "{shippingPage}",
          "{store}",
        ])
      );
      expect(copy.atWhatsapp.match(PLACEHOLDER)).toEqual(["{whatsapp}"]);
    }
  );

  test.each([
    ["es", es],
    ["en", en],
  ] as const)(
    "no %s sentence types the exchange window, the free delivery's amount or its currency's sign: they come from the policy's constants and the site's price formatter",
    (_locale, copy) => {
      expect(
        strings(copy)
          .filter(([, text]) => /\b30\b|\b1[.,]?000\b|\$|UYU/u.test(text))
          .map(([where]) => where)
      ).toEqual([]);
    }
  );

  test("a section's place in the address is the same in both languages, and unique on its page", () => {
    for (const key of PAGES) {
      const ids = es.pages[key].sections.map((section) => section.id);

      expect(en.pages[key].sections.map((section) => section.id)).toEqual(ids);
      expect([...new Set(ids)]).toEqual(ids);
    }
  });
});
