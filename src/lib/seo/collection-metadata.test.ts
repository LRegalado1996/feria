import { describe, expect, test } from "vitest";

import { collectionLead } from "./collection-metadata";

const INTRO = {
  lang: "es" as const,
  text: "Collares y pulseras.\n\nPara regalar.",
};

describe("collectionLead", () => {
  test("is the list's own description for search engines, over its intro", () => {
    expect(
      collectionLead(
        {
          description: INTRO,
          seoDescription: "Dijes y collares contra la envidia.",
        },
        "es"
      )
    ).toBe("Dijes y collares contra la envidia.");
  });

  test("without one, is its intro on one line", () => {
    expect(
      collectionLead({ description: INTRO, seoDescription: null }, "es")
    ).toBe("Collares y pulseras. Para regalar.");
  });

  test("a long intro is cut at a word to a search result's length", () => {
    const sentence = "Collares, pulseras y dijes de ojo turco para regalar.";

    expect(
      collectionLead(
        {
          description: {
            lang: "es",
            text: `${sentence} ${sentence}\n\n${sentence} ${sentence}`,
          },
          seoDescription: null,
        },
        "es"
      )
    ).toBe(
      `${sentence} ${sentence} Collares, pulseras y dijes de ojo turco para…`
    );
  });

  test.each([
    ["an intro only in the other language", INTRO],
    ["no intro", null],
  ])("with %s and no description, is nothing", (_case, description) => {
    expect(collectionLead({ description, seoDescription: null }, "en")).toBe(
      ""
    );
  });
});
