import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { STORE_CARD_SIZES } from "@/app/_components/molecules/store-article-card";
import { DICTIONARIES } from "@/test/i18n";

import {
  StoreCollectionCard,
  type StoreCollectionCardProps,
} from "./store-collection-card";

const PHOTO = { url: "/seed/necklace-1.jpg" };

/** A suggested list's card, its words those of the page's language. */
function setup(
  props: Partial<StoreCollectionCardProps> = {},
  locale: "en" | "es" = "en"
) {
  const { container } = render(
    <StoreCollectionCard
      href="/en/ojo-turco"
      image={PHOTO}
      name="Evil eye"
      noImage={DICTIONARIES[locale].storefront.articleCard.noImage}
      {...props}
    />
  );
  const card = screen.getByRole("article");

  return {
    card,
    container,
    heading: within(card).getByRole("heading"),
    link: within(card).getByRole("link"),
    tile: card.querySelector('[data-slot="store-collection-card-tile"]'),
  };
}

describe("StoreCollectionCard", () => {
  test("is one link to the list's page, named after the list, stretched over the whole card", () => {
    const { card, link } = setup();

    expect(within(card).getAllByRole("link")).toEqual([link]);
    expect(link).toHaveAccessibleName("Evil eye");
    expect(link).toHaveAttribute("href", "/en/ojo-turco");
    expect(link).toHaveClass("after:absolute", "after:inset-0");
    expect(card).toHaveClass("relative");
    expect(card).toHaveAttribute("data-slot", "store-collection-card");
  });

  test("draws the keyboard focus ring inside the card its link covers", () => {
    const { card, link } = setup();

    expect(link).toHaveClass("outline-none");
    expect(card).toHaveClass(
      "has-[a:focus-visible]:outline-3",
      "has-[a:focus-visible]:-outline-offset-3",
      "has-[a:focus-visible]:outline-store-foreground"
    );
  });

  test("sets the picture on a square grey tile, as decoration the name already says, then the name in the display face", () => {
    const { container, heading, tile } = setup();

    expect(tile).toHaveClass("aspect-square", "bg-store-surface");
    // `alt=""`: no image a screen reader would announce.
    expect(screen.queryByRole("img")).toBeNull();
    const picture = container.querySelector("img");
    expect(picture).toHaveAttribute("alt", "");
    expect(picture?.getAttribute("src")).toContain("necklace-1.jpg");
    expect(picture).toHaveAttribute("sizes", STORE_CARD_SIZES.row);
    expect(heading).toHaveClass("font-display", "uppercase", "text-xs");
  });

  test("takes the widths it is given for its picture", () => {
    const { container } = setup({ sizes: "280px" });

    expect(container.querySelector("img")).toHaveAttribute("sizes", "280px");
  });

  test.each([
    [undefined, 3],
    ["h2", 2],
    ["h3", 3],
  ] as const)(
    "with headingLevel %s its name is a level %i heading",
    (headingLevel, level) => {
      setup({ headingLevel });

      expect(screen.getByRole("heading", { level })).toHaveTextContent(
        "Evil eye"
      );
    }
  );

  test.each([
    ["en", "No photo"],
    ["es", "Sin foto"],
  ] as const)(
    "without a picture, in %s, the tile says so in the page's words",
    (locale, words) => {
      const { container, tile } = setup({ image: null }, locale);

      expect(container.querySelector("img")).toBeNull();
      expect(tile).toHaveTextContent(words);
      expect(
        tile?.querySelector('[data-slot="store-collection-card-no-image"] svg')
      ).toHaveAttribute("aria-hidden", "true");
    }
  );

  test("marks the name's language when it differs from the page's, and only the name", () => {
    const { card, link } = setup({ name: "Ojo turco", nameLang: "es" });

    expect(link).toHaveAttribute("lang", "es");
    expect(card).not.toHaveAttribute("lang");
  });
});
