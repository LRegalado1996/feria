import { zodResolver } from "@hookform/resolvers/zod";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { describe, expect, test } from "vitest";

import type { Locale } from "@/lib/i18n/config";
import {
  COLLECTION_PRODUCTS_MAX,
  type CollectionFormFields,
  type CollectionFormValues,
  createCollectionFormSchema,
} from "@/lib/schemas/collection";
import { DICTIONARIES, renderWithI18n } from "@/test/i18n";
import { required } from "@/test/required";

import {
  CollectionArticles,
  type CollectionArticlesArticle,
} from "./collection-articles";

/** One of the store's articles, published, available, with no photo. */
function makeArticle(
  overrides: Partial<CollectionArticlesArticle> & { productId: number }
): CollectionArticlesArticle {
  return {
    image: null,
    isAvailable: true,
    status: "published",
    titleEn: null,
    titleEs: `Artículo ${String(overrides.productId)}`,
    ...overrides,
  };
}

const RING = makeArticle({
  image: { height: 1000, url: "/seed/ring-1.jpg", width: 800 },
  productId: 1,
  titleEn: "Ring",
  titleEs: "Anillo",
});
const CHAIN = makeArticle({ productId: 2, status: "draft", titleEs: "Cadena" });
const BRACELET = makeArticle({
  isAvailable: false,
  productId: 3,
  titleEs: "Pulsera",
});
const CATALOG = [RING, CHAIN, BRACELET];

/** The rest of the list's fields, which this picker never touches. */
const OTHER_FIELDS: Omit<CollectionFormFields, "products"> = {
  cover: null,
  coverAltEn: "",
  coverAltEs: "",
  coverPhone: null,
  descriptionEn: "",
  descriptionEs: "",
  isPublished: false,
  nameEn: "",
  nameEs: "Ojo turco",
  seoDescriptionEn: "",
  seoDescriptionEs: "",
  seoTitleEn: "",
  seoTitleEs: "",
  slug: "ojo-turco",
};

/**
 * The picker inside the list's own form, as the editor renders it, with a
 * button that runs the form's checks; `read` answers what the form holds.
 */
function Harness({
  catalog,
  locale,
  products,
  read,
}: {
  catalog: readonly CollectionArticlesArticle[];
  locale: Locale;
  products: number[];
  read: (values: () => number[]) => void;
}) {
  const form = useForm<CollectionFormFields, unknown, CollectionFormValues>({
    defaultValues: {
      ...OTHER_FIELDS,
      products: products.map((productId) => ({ productId })),
    },
    resolver: zodResolver(
      createCollectionFormSchema(DICTIONARIES[locale].lists.validation)
    ),
  });
  read(() => form.getValues("products").map((row) => row.productId));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void form.handleSubmit(() => undefined)(event);
      }}
    >
      <CollectionArticles catalog={catalog} control={form.control} />
      <button type="submit">Check</button>
    </form>
  );
}

function setup({
  catalog = CATALOG,
  locale = "en",
  products = [2, 1, 3],
}: {
  catalog?: readonly CollectionArticlesArticle[];
  locale?: Locale;
  products?: number[];
} = {}) {
  const held: { values: () => number[] } = { values: () => [] };
  renderWithI18n(
    <Harness
      catalog={catalog}
      locale={locale}
      products={products}
      read={(values) => {
        held.values = values;
      }}
    />,
    { locale }
  );
  const user = userEvent.setup();
  const button = (name: string) => screen.getByRole("button", { name });

  return {
    button,
    /** What the form's `products` holds now, by id. */
    held: () => held.values(),
    press: async (name: string) => {
      await user.click(button(name));
    },
    /** The rows' titles, in the order they are drawn. */
    rows: () =>
      screen
        .queryAllByTestId("collection-article-title")
        .map((title) => title.textContent),
    search: () => screen.getByRole("searchbox"),
    status: () => screen.getByRole("status"),
    user,
  };
}

describe("CollectionArticles", () => {
  test("lists the articles in the list's order, numbered, each with its photo and what to know about it", () => {
    const { rows } = setup();

    expect(rows()).toEqual(["Cadena", "Ring", "Pulsera"]);
    const drawn = screen.getAllByTestId("collection-article");
    expect(drawn.map((row) => row.firstElementChild?.textContent)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(within(required(drawn[0])).getByText("Draft")).toBeVisible();
    expect(within(required(drawn[2])).getByText("Sold out")).toBeVisible();
    // Only the ring has a photo; the others show a placeholder.
    expect(
      drawn.map((row) => row.querySelector("img")?.getAttribute("src") ?? null)
    ).toEqual([null, expect.stringContaining("ring-1.jpg"), null]);
    expect(screen.getByTestId("collection-articles-count")).toHaveTextContent(
      "3 of 60"
    );
  });

  test("names an article without a title, and one the store no longer has, by a stand-in in italics; the deleted one warns", () => {
    const { rows } = setup({
      catalog: [makeArticle({ productId: 4, titleEs: "" })],
      products: [4, 99],
    });

    expect(rows()).toEqual(["Untitled", "Deleted article"]);
    const [untitled, gone] = screen.getAllByTestId("collection-article-title");
    expect(untitled).toHaveClass("italic");
    expect(gone).toHaveClass("italic");
    expect(screen.getByTestId("collection-article-gone")).toHaveTextContent(
      "It is no longer in the store: take it out of the list to save it."
    );
    expect(
      screen.getByRole("button", {
        name: "Take out of the list: Deleted article",
      })
    ).toBeVisible();
  });

  test("an article with a title stands in no italics and warns of nothing", () => {
    setup();

    expect(
      screen.getAllByTestId("collection-article-title")[0]
    ).not.toHaveClass("italic");
    expect(
      screen.queryByTestId("collection-article-gone")
    ).not.toBeInTheDocument();
  });

  test("moves an article down then up, keeping focus on the pressed button and saying where it went", async () => {
    const { button, held, press, rows, status } = setup();

    await press("Move down: Cadena");

    expect(rows()).toEqual(["Ring", "Cadena", "Pulsera"]);
    expect(held()).toEqual([1, 2, 3]);
    expect(button("Move down: Cadena")).toHaveFocus();
    expect(status()).toHaveTextContent("“Cadena” is now in place 2 of 3.");

    await press("Move up: Pulsera");

    expect(held()).toEqual([1, 3, 2]);
    expect(button("Move up: Pulsera")).toHaveFocus();
    expect(status()).toHaveTextContent("“Pulsera” is now in place 2 of 3.");
  });

  test("the first can't go up nor the last down: those say so and a press there changes nothing", async () => {
    const { button, held, press, status } = setup();

    expect(button("Move up: Cadena")).toHaveAttribute("aria-disabled", "true");
    expect(button("Move down: Pulsera")).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(button("Move down: Cadena")).not.toHaveAttribute("aria-disabled");

    await press("Move up: Cadena");
    await press("Move down: Pulsera");

    expect(held()).toEqual([2, 1, 3]);
    expect(status()).toHaveTextContent(/^$/u);
  });

  test("takes articles out, saying so, focus on the next one's button, then the previous one's, then the search", async () => {
    const { button, held, press, search, status } = setup();

    await press("Take out of the list: Ring");

    expect(held()).toEqual([2, 3]);
    expect(button("Take out of the list: Pulsera")).toHaveFocus();
    expect(status()).toHaveTextContent("Taken out: Ring");

    await press("Take out of the list: Pulsera");

    expect(held()).toEqual([2]);
    expect(button("Take out of the list: Cadena")).toHaveFocus();

    await press("Take out of the list: Cadena");

    expect(held()).toEqual([]);
    expect(search()).toHaveFocus();
    expect(
      screen.getByText("No articles yet. Search for them above to add them.")
    ).toBeVisible();
  });

  test("searches the store's articles not in the list by either title, ignoring case and accents, and adds one at the end", async () => {
    const tree = makeArticle({ productId: 5, titleEs: "Árbol de la vida" });
    const { button, held, press, rows, search, status, user } = setup({
      catalog: [
        ...CATALOG,
        tree,
        makeArticle({ productId: 6, titleEn: "Tree ring", titleEs: "Aro" }),
      ],
      products: [1],
    });

    await user.type(search(), "ARBOL");

    expect(
      within(screen.getByTestId("collection-search-results")).getAllByRole(
        "button"
      )
    ).toEqual([button("Add: Árbol de la vida")]);

    await user.clear(search());
    await user.type(search(), "ring");

    // The ring is in the list already: only the other one, by its English title.
    expect(
      within(screen.getByTestId("collection-search-results")).getAllByRole(
        "button"
      )
    ).toEqual([button("Add: Tree ring")]);

    await press("Add: Tree ring");

    expect(held()).toEqual([1, 6]);
    expect(rows()).toEqual(["Ring", "Tree ring"]);
    expect(search()).toHaveFocus();
    expect(status()).toHaveTextContent("Added: Tree ring");
    expect(
      screen.getByText("No article outside the list has that name.")
    ).toBeVisible();
  });

  test("a draft among the results says so", async () => {
    const { search, user } = setup({ products: [] });

    await user.type(search(), "cadena");

    expect(
      within(screen.getByTestId("collection-search-results")).getByText("Draft")
    ).toBeVisible();
  });

  test.each([
    [8, false],
    [9, true],
  ])(
    "with %s matches shows eight at most, saying to keep typing: %s",
    async (count, more) => {
      const { search, user } = setup({
        catalog: Array.from({ length: count }, (_, at) =>
          makeArticle({ productId: at + 10, titleEs: `Aro ${String(at)}` })
        ),
        products: [],
      });

      await user.type(search(), "aro");

      expect(
        within(screen.getByTestId("collection-search-results")).getAllByRole(
          "button"
        )
      ).toHaveLength(8);
      expect(screen.queryByText("Keep typing to see more.") !== null).toBe(
        more
      );
    }
  );

  /** A list holding `count` articles, and one more, "Collar", to add. */
  function setupHolding(count: number) {
    const ids = Array.from({ length: count }, (_, at) => at + 100);

    return setup({
      catalog: [
        ...ids.map((productId) => makeArticle({ productId })),
        makeArticle({ productId: 7, titleEs: "Collar" }),
      ],
      products: ids,
    });
  }

  const FULL = "The list has reached 60 articles: take one out to add another.";

  test("one short of the limit, one more is added, which fills the list and says so", async () => {
    const { button, held, search, user } = setupHolding(
      COLLECTION_PRODUCTS_MAX - 1
    );

    await user.type(search(), "collar");

    expect(button("Add: Collar")).toBeEnabled();
    expect(screen.queryByText(FULL)).not.toBeInTheDocument();

    await user.click(button("Add: Collar"));

    expect(held()).toHaveLength(COLLECTION_PRODUCTS_MAX);
    expect(held().at(-1)).toBe(7);
    expect(screen.getByText(FULL)).toBeVisible();
  });

  test("at the limit, adding is shut and says why", async () => {
    const { button, held, search, user } = setupHolding(
      COLLECTION_PRODUCTS_MAX
    );

    await user.type(search(), "collar");
    await user.click(button("Add: Collar"));

    expect(button("Add: Collar")).toBeDisabled();
    expect(held()).toHaveLength(COLLECTION_PRODUCTS_MAX);
    expect(held()).not.toContain(7);
    expect(screen.getByText(FULL)).toBeVisible();
  });

  test("the form's own refusal of a list past its limit is said under the articles", async () => {
    const ids = Array.from(
      { length: COLLECTION_PRODUCTS_MAX + 1 },
      (_, at) => at + 100
    );
    const { press } = setup({
      catalog: ids.map((productId) => makeArticle({ productId })),
      products: ids,
    });

    await press("Check");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A list holds up to 60 articles."
    );
  });

  test("in Spanish, its words and each article's own title are the Spanish ones", () => {
    setup({ locale: "es" });

    expect(screen.getByRole("heading", { name: /Artículos/u })).toBeVisible();
    expect(screen.getByTestId("collection-articles-count")).toHaveTextContent(
      "3 de 60"
    );
    expect(
      screen.getByRole("searchbox", { name: "Buscar un artículo para sumar" })
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Subir: Anillo" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Sacar de la lista: Pulsera" })
    ).toBeVisible();
    expect(screen.getByText("Agotado")).toBeVisible();
  });
});
