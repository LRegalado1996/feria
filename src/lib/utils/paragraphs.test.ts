import { describe, expect, test } from "vitest";

import { paragraphsOf } from "./paragraphs";

describe("paragraphsOf", () => {
  test.each([
    ["one paragraph", "Collares.", ["Collares."]],
    [
      "a paragraph per blank line",
      "Collares.\n\nPulseras.",
      ["Collares.", "Pulseras."],
    ],
    [
      "a line break inside one is kept",
      "Collares\ny pulseras.\n\nAros.",
      ["Collares\ny pulseras.", "Aros."],
    ],
    [
      "a blank line with spaces in it still parts them",
      "Collares.\n  \t\nAros.",
      ["Collares.", "Aros."],
    ],
    [
      "several blank lines are one break, and each is trimmed",
      "  Collares.  \n\n\n\n  Aros.  ",
      ["Collares.", "Aros."],
    ],
    ["nothing written", "", []],
    ["blank lines only", "\n\n  \n", []],
  ])("%s", (_case, text, paragraphs) => {
    expect(paragraphsOf(text).map((paragraph) => paragraph.text)).toEqual(
      paragraphs
    );
  });

  test("a paragraph written twice comes twice, each with a key of its own", () => {
    expect(paragraphsOf("Hola.\n\nChau.\n\nHola.")).toEqual([
      { key: "0:Hola.", text: "Hola." },
      { key: "0:Chau.", text: "Chau." },
      { key: "1:Hola.", text: "Hola." },
    ]);
  });
});
