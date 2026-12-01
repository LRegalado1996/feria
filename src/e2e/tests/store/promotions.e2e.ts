import type { Page } from "@playwright/test";

import {
  type DbFixture,
  expect,
  ordersHolding,
  STORE_SETTINGS,
  test,
  uniquePhone,
  uniqueTag,
} from "../../fixtures";
import { completeRpcAction } from "../../fixtures/complete-rpc-action";
import { expectInPlace } from "../../fixtures/expect-in-place";
import { AdminPromotionsPage } from "../../page-objects/admin-promotions.page";
import { StorePage } from "../../page-objects/store.page";

// FER-091: the cart charges a running promotion and says when one more
// article completes a combo. Each test seeds its own category, articles and
// promotion, and orders from a phone of its own; the db fixture deletes the
// orders holding its articles, then the promotion and the articles.
test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_CREATE = "/api/orpc/order/create";
const CART_KEY = "feria:cart";
/** The store's lime and its ink, as the browser computes them (FER-092). */
const LIME = "rgb(200, 243, 29)";
const INK = "rgb(21, 22, 15)";
/** The navy fill and the white words an admin picks for a mark. */
const NAVY_HEX = "#1e3a8a";
const NAVY = "rgb(30, 58, 138)";
const WHITE_HEX = "#ffffff";
const WHITE = "rgb(255, 255, 255)";

/** Three rings of $ 250 in a running "3 x $ 600" of the test's own. */
async function setup({ db }: { db: DbFixture["db"] }) {
  const tag = uniqueTag();
  const rings = await db.seed.createCategory({
    nameEs: `Anillos ${tag}`,
    slug: `anillos-${tag}`,
  });
  const articles = await Promise.all(
    ["Anillo sello", "Anillo perla", "Anillo liso"].map(
      async (title) =>
        await db.seed.createArticle({
          categoryId: rings.id,
          priceAmount: 25_000,
          title,
        })
    )
  );
  const combo = await db.seed.createPromotion({
    descriptionEs: "Llevá tres anillos por $ 600.",
    isActive: true,
    nameEs: `Combo ${tag}`,
    productIds: articles.map((article) => article.id),
    slug: `combo-${tag}`,
    termsEs: "Válido en la feria.\n\nNo acumulable con otras promos.",
  });

  return {
    articles,
    category: rings,
    combo,
    orders: async () =>
      await ordersHolding(
        db.drizzle,
        articles.map((article) => article.id)
      ),
    phone: uniquePhone(),
  };
}

/** Puts a cart in the browser, as adding would have, then opens the checkout. */
async function openCheckoutWith(
  page: Page,
  items: { productId: number; quantity: number }[]
) {
  // On the store's origin first: storage belongs to it.
  await new StorePage(page).goto();
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [CART_KEY, JSON.stringify(items)] as const
  );
  await page.goto("/cart");
  await expect(page.getByTestId("store-checkout-total")).toBeVisible();
}

test.describe("Promotions in the cart", () => {
  test("two articles of a running 3 x $ 600 say one more completes it, and pay their price", async ({
    db,
    page,
  }) => {
    const { articles } = await setup({ db });
    const [first] = articles;

    await openCheckoutWith(page, [{ productId: first?.id ?? 0, quantity: 2 }]);

    // The message, then the link to the promotion's page (FER-093).
    await expect(page.getByTestId("store-promotion-nudge")).toHaveText(
      "Agregá un artículo más y aprovechá la promo de 3 x $ 600 Ver la promo"
    );
    await expect(page.getByTestId("store-cart-discount")).toHaveCount(0);
    await expect(page.getByTestId("store-checkout-total")).toHaveText(
      "Total$ 500"
    );
  });

  test("three mixed articles are charged $ 600, and the order and the admin keep the saving", async ({
    authenticatedPage,
    db,
    page,
  }) => {
    const { articles, orders, phone } = await setup({ db });
    const [first, second] = articles;

    await openCheckoutWith(page, [
      { productId: first?.id ?? 0, quantity: 2 },
      { productId: second?.id ?? 0, quantity: 1 },
    ]);
    await expect(page.getByTestId("store-cart-discount")).toHaveText(
      "Promo 3 x $ 600−$ 150"
    );
    await expect(page.getByTestId("store-checkout-total")).toHaveText(
      "Total$ 600"
    );
    await expect(page.getByTestId("store-promotion-nudge")).toHaveCount(0);

    // Enabled only once React owns the form: a value typed before is lost.
    await expect(page.getByTestId("store-checkout-submit")).toBeEnabled();
    await page.getByLabel("Tu nombre").fill("Ana Prueba");
    await page.getByLabel("Tu celular").fill(phone.local);
    await completeRpcAction(
      page,
      ORDER_CREATE,
      async () => {
        const storePage = new StorePage(page);
        const dialog = await storePage.askToConfirmOrder();
        await expect(
          dialog.getByTestId("store-checkout-confirm-saving")
        ).toHaveText("Ahorrás$ 150");
        await dialog.getByTestId("store-checkout-confirm-submit").click();
      },
      // What the shopper saw goes with the order.
      { input: { expectedTotalAmount: 60_000 } }
    );

    const [placed] = await orders();
    await expect(page).toHaveURL(`/orders/${placed?.token ?? ""}`);
    const order = page.getByTestId("store-order-page");
    await expect(order.getByTestId("store-cart-discount")).toHaveText(
      "Promo 3 x $ 600−$ 150"
    );
    await expect(order.getByTestId("store-order-total")).toHaveText(
      "Total$ 600"
    );

    await authenticatedPage.goto(`/admin/orders/${String(placed?.id ?? 0)}`);
    await expect(
      authenticatedPage.getByTestId("order-promotions").getByRole("listitem")
    ).toContainText("Promo 3 x $ 600");
    await expect(authenticatedPage.getByTestId("order-total")).toHaveText(
      "Total$ 600"
    );
  });
});

test.describe("A promotion's page (FER-093)", () => {
  test("shows a running promotion's name, rule, lead, articles and terms", async ({
    db,
    page,
  }) => {
    const { articles, combo } = await setup({ db });

    const response = await page.goto(`/promos/${combo.slug}`);

    expect(response?.status()).toBe(200);
    const shown = page.getByTestId("store-promotion");
    await expect(shown.getByRole("heading", { level: 1 })).toHaveText(
      combo.slug.replace("combo-", "Combo ")
    );
    await expect(shown.getByTestId("store-promotion-rule")).toHaveText(
      "3 x $ 600"
    );
    await expect(shown.getByTestId("store-promotion-description")).toHaveText(
      "Llevá tres anillos por $ 600."
    );
    await expect(
      shown.getByTestId("store-promotion-grid").getByRole("listitem")
    ).toHaveCount(articles.length);
    await expect(
      shown.getByTestId("store-promotion-terms").locator("p")
    ).toHaveText(["Válido en la feria.", "No acumulable con otras promos."]);
  });

  test("a paused promotion has no page: a real 404", async ({ db, page }) => {
    const tag = uniqueTag();
    const paused = await db.seed.createPromotion({
      nameEs: `Pausada ${tag}`,
      slug: `pausada-${tag}`,
    });

    const response = await page.goto(`/promos/${paused.slug}`);

    expect(response?.status()).toBe(404);
  });

  test("the cart's message leads to the promotion's page, in place", async ({
    db,
    page,
  }) => {
    const { articles, combo } = await setup({ db });
    const [first] = articles;
    await openCheckoutWith(page, [{ productId: first?.id ?? 0, quantity: 2 }]);
    const link = page
      .getByTestId("store-promotion-nudge")
      .getByRole("link", { name: "Ver la promo" });
    await expect(link).toHaveAttribute("href", `/promos/${combo.slug}`);

    await expectInPlace(page, async () => {
      await link.click();
      await expect(page).toHaveURL(`/promos/${combo.slug}`);
      await expect(page.getByTestId("store-promotion")).toBeVisible();
    });
  });
});

/** The space a formatted price keeps between the currency and the amount. */
const NBSP = "\u00A0";

/** A JPEG's size, read off its frame header (baseline or progressive). */
function readJpegSize(body: Buffer) {
  expect([...body.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  let at = 2;

  while (at + 9 < body.length) {
    const marker = body[at + 1];

    if (marker === 0xc0 || marker === 0xc2) {
      return {
        height: body.readUInt16BE(at + 5),
        width: body.readUInt16BE(at + 7),
      };
    }

    at += 2 + body.readUInt16BE(at + 2);
  }

  throw new Error("The JPEG has no frame header");
}

test.describe("A promotion for chats, search engines and assistants (FER-099)", () => {
  /** The card a promotion's page names, read as a chat reads it. */
  async function shareCard(page: Page, path: string) {
    const storePage = new StorePage(page);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const meta = async (key: string) => await storePage.readMeta(key);
    const address = new URL((await meta("og:image")) ?? "", page.url());
    // A Spanish card's address keeps its `/es`, which answers a redirect
    // to the same card first (FER-087): a chat follows it.
    const card = await page.request.get(`${address.pathname}${address.search}`);
    const body = await card.body();

    return {
      alt: await meta("og:image:alt"),
      body,
      pathname: address.pathname,
      status: card.status(),
      twitter: {
        alt: await meta("twitter:image:alt"),
        card: await meta("twitter:card"),
        image: await meta("twitter:image"),
      },
      type: card.headers()["content-type"],
      url: address.href,
    };
  }

  for (const [locale, prefix, rule, store] of [
    ["es", "", `3 x $${NBSP}600`, "en"],
    ["en", "/en", `3 for UYU${NBSP}600`, "at"],
  ] as const) {
    test(`in ${locale}, a link to a promotion without a cover shares a card of its own, a JPEG of 1200 by 630 that names it, never the brand's`, async ({
      db,
      page,
    }) => {
      const { combo } = await setup({ db });
      const name = combo.slug.replace("combo-", "Combo ");

      const card = await shareCard(page, `${prefix}/promos/${combo.slug}`);

      expect(card.pathname).toMatch(
        new RegExp(
          String.raw`^/${locale}/promos/${combo.slug}/opengraph-image`,
          "u"
        )
      );
      expect(card.alt).toBe(`${name}: ${rule} ${store} ${STORE_SETTINGS.name}`);
      // Chats that read Twitter's tags get the same card and words.
      expect(card.twitter).toEqual({
        alt: card.alt,
        card: "summary_large_image",
        image: card.url,
      });
      expect([card.status, card.type]).toEqual([200, "image/jpeg"]);
      expect(readJpegSize(card.body)).toEqual({ height: 630, width: 1200 });
      // WhatsApp shows no image for a heavy card (FER-049).
      expect(card.body.byteLength).toBeLessThan(300 * 1024);
    });
  }

  test("its card draws its articles' photos: heavier than the card of a promotion whose articles have none", async ({
    db,
    page,
  }) => {
    const { category, combo } = await setup({ db });
    const tag = uniqueTag();
    const bare = await Promise.all(
      ["Anillo sin foto", "Anillo sin foto dos", "Anillo sin foto tres"].map(
        async (title) =>
          await db.seed.createArticle({
            categoryId: category.id,
            images: 0,
            priceAmount: 25_000,
            title,
          })
      )
    );
    const plain = await db.seed.createPromotion({
      isActive: true,
      nameEs: `Combo ${tag}`,
      productIds: bare.map((article) => article.id),
      slug: `combo-${tag}`,
    });

    const withPhotos = await shareCard(page, `/promos/${combo.slug}`);
    const words = await shareCard(page, `/promos/${plain.slug}`);

    expect([words.status, words.type]).toEqual([200, "image/jpeg"]);
    expect(withPhotos.body.byteLength).toBeGreaterThan(
      words.body.byteLength * 1.3
    );
  });

  test("tells search engines it is a collection of the store's site, shown by its articles' photos, from the store behind it", async ({
    db,
    page,
  }) => {
    const { combo } = await setup({ db });
    const storePage = new StorePage(page);

    await page.goto(`/promos/${combo.slug}`);
    const blocks = await storePage.readStructuredData();

    const [collection] = blocks.flat();
    expect(collection).toMatchObject({
      "@type": "CollectionPage",
      description: "Llevá tres anillos por $ 600.",
      image: ["ring-1", "ring-1", "ring-1"].map((photo) =>
        expect.stringMatching(
          new RegExp(String.raw`^https?://[^/]+/seed/${photo}\.jpg$`, "u")
        )
      ),
      isPartOf: {
        "@type": "WebSite",
        name: STORE_SETTINGS.name,
        url: expect.stringMatching(/^https?:\/\/[^/]+\/$/u),
      },
      name: combo.slug.replace("combo-", "Combo "),
    });
    expect(blocks.flat()).toContainEqual(
      expect.objectContaining({
        "@type": "Organization",
        name: STORE_SETTINGS.name,
      })
    );
  });

  for (const [locale, prefix, heading, about] of [
    ["es", "", "## Promociones", "Llevá tres anillos por $ 600."],
    [
      "en",
      "/en",
      "## Promotions",
      // No lead in English: what it is, said by its rule in English.
      `3 for UYU 600 at ${STORE_SETTINGS.name}: take 3 articles of the promotion for UYU 600.`,
    ],
  ] as const) {
    test(`in ${locale}, llms.txt says on one line what a running promotion is, and lists no paused one`, async ({
      db,
      request,
    }) => {
      const { combo } = await setup({ db });
      const tag = uniqueTag();
      const paused = await db.seed.createPromotion({
        descriptionEs: "Pausada.",
        nameEs: `Pausada ${tag}`,
        slug: `pausada-${tag}`,
      });

      const response = await request.get(`${prefix}/llms.txt`);
      const body = await response.text();

      expect(response.status()).toBe(200);
      expect(body).toContain(`${heading}\n`);
      // Its link, on the site's origin, then what it is: one whole line.
      const name = combo.slug.replace("combo-", "Combo ");
      const line =
        body.split("\n").find((entry) => entry.startsWith(`- [${name}](`)) ??
        "";
      const link = /\]\((?<href>[^)]+)\)/u.exec(line)?.groups?.href ?? "";
      expect(new URL(link).pathname).toBe(`${prefix}/promos/${combo.slug}`);
      expect(line).toBe(`- [${name}](${link}): ${about}`);
      expect(body).not.toContain(paused.slug);
    });
  }
});

test.describe("A promotion's mark on its articles (FER-092)", () => {
  /** The marks of the cards the category's page shows. */
  function marks(page: Page) {
    return page
      .getByTestId("store-catalog-grid")
      .filter({ visible: true })
      .getByTestId("store-article-card-promotion");
  }

  for (const { article, card, language, prefix } of [
    {
      article: "3 x $ 600 · Ver la promo",
      card: "En promo: 3 x $ 600",
      language: "Spanish",
      prefix: "",
    },
    {
      article: "3 for UYU 600 · See the deal",
      card: "On offer: 3 for UYU 600",
      language: "English",
      prefix: "/en",
    },
  ]) {
    test(`in ${language}, a running promotion's articles carry its rule in their category and lead from their page to the promotion's`, async ({
      db,
      page,
    }) => {
      const { articles, category, combo } = await setup({ db });
      const [first] = articles;

      await page.goto(`${prefix}/${category.slug}`);

      await expect(marks(page)).toHaveText([card, card, card]);

      await page.goto(`${prefix}/productos/${first?.slug ?? ""}`);
      const link = page.getByTestId("store-article-promotion");
      await expect(link).toHaveText(article);
      await expect(link).toHaveAttribute(
        "href",
        `${prefix}/promos/${combo.slug}`
      );

      await link.click();
      await expect(page).toHaveURL(`${prefix}/promos/${combo.slug}`);
      await expect(page.getByTestId("store-promotion")).toBeVisible();
    });
  }

  test("a paused promotion marks nothing, in the catalog or on the article's page", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const ring = await db.seed.createArticle({
      categoryId: rings.id,
      priceAmount: 25_000,
      title: "Anillo pausado",
    });
    await db.seed.createPromotion({
      nameEs: `Pausada ${tag}`,
      productIds: [ring.id],
      slug: `pausada-${tag}`,
    });

    await page.goto(`/${rings.slug}`);
    await expect(
      page
        .getByTestId("store-catalog-grid")
        .filter({ visible: true })
        .getByRole("heading", { level: 2 })
    ).toHaveText(["Anillo pausado"]);
    await expect(marks(page)).toHaveCount(0);

    await page.goto(`/productos/${ring.slug}`);
    await expect(page.getByTestId("store-article")).toBeVisible();
    await expect(page.getByTestId("store-article-promotion")).toHaveCount(0);
  });

  test("the colors picked in the promotion's editor, a navy fill and white words, show on its marks and its pill, each mark flush with its photo's right edge and a little below its top", async ({
    authenticatedPage,
    db,
    page,
  }) => {
    const { articles, category, combo } = await setup({ db });
    const [first] = articles;
    await page.goto(`/${category.slug}`);
    // The store's lime with its ink, until the promotion picks others.
    await expect(marks(page)).toHaveCount(3);
    await expect(marks(page).first()).toHaveCSS("background-color", LIME);
    await expect(marks(page).first()).toHaveCSS("color", INK);

    const promotions = new AdminPromotionsPage(authenticatedPage);
    await promotions.goto(`/admin/promotions/${String(combo.id)}`);
    const form = promotions.form();
    const background = form.getByLabel("Color de fondo");
    const words = form.getByLabel("Color de la letra");
    const preview = form.getByTestId("promotion-form-mark");
    // Picked once React owns the fields, which the preview then shows; black
    // first, so a value set before then is never the one left unread.
    await expect(async () => {
      await background.fill("#000000");
      await background.fill(NAVY_HEX);
      await words.fill("#000000");
      await words.fill(WHITE_HEX);
      await expect(preview).toHaveCSS("background-color", NAVY, {
        timeout: 1000,
      });
      await expect(preview).toHaveCSS("color", WHITE, { timeout: 1000 });
    }).toPass();
    await promotions.save({ markColor: NAVY_HEX, markTextColor: WHITE_HEX });

    // The page seen before takes it: the save dropped the store's cache.
    await page.reload();
    const tile = page
      .getByTestId("store-catalog-grid")
      .filter({ visible: true })
      .getByTestId("store-article-card-tile")
      .first();
    const mark = tile.getByTestId("store-article-card-promotion");
    await expect(mark).toHaveCSS("background-color", NAVY);
    await expect(mark).toHaveCSS("color", WHITE);
    const [markBox, tileBox] = await Promise.all([
      mark.boundingBox(),
      tile.boundingBox(),
    ]);
    // Its right edge is the photo's, and 8 to 12 px of the photo above it.
    const below = (markBox?.y ?? Number.NaN) - (tileBox?.y ?? Number.NaN);
    expect(below).toBeGreaterThanOrEqual(8);
    expect(below).toBeLessThanOrEqual(12);
    expect((markBox?.x ?? 0) + (markBox?.width ?? 0)).toBeCloseTo(
      (tileBox?.x ?? Number.NaN) + (tileBox?.width ?? 0),
      0
    );

    await page.goto(`/productos/${first?.slug ?? ""}`);
    const pill = page.getByTestId("store-article-promotion");
    await expect(pill).toHaveCSS("background-color", NAVY);
    await expect(pill).toHaveCSS("color", WHITE);
  });
});

test.describe("Suggestions to complete a promotion in the cart (FER-094)", () => {
  test("one article short, the checkout offers the rest of the promotion, the cart's category first and never one it holds, and adding one completes the combo", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const earrings = await db.seed.createCategory({
      nameEs: `Aros ${tag}`,
      slug: `aros-${tag}`,
    });
    const [held, ...others] = await Promise.all(
      ["Anillo sello", "Anillo perla", "Anillo liso"].map(
        async (title) =>
          await db.seed.createArticle({
            categoryId: rings.id,
            priceAmount: 25_000,
            title,
          })
      )
    );
    const earring = await db.seed.createArticle({
      categoryId: earrings.id,
      priceAmount: 25_000,
      title: "Aro perla",
    });
    await db.seed.createPromotion({
      isActive: true,
      nameEs: `Combo ${tag}`,
      productIds: [earring.id, held?.id ?? 0, ...others.map((ring) => ring.id)],
      slug: `combo-${tag}`,
    });

    await openCheckoutWith(page, [{ productId: held?.id ?? 0, quantity: 2 }]);

    const row = page.getByTestId("store-promotion-suggestions");
    await expect(
      row.getByRole("heading", {
        name: "Completá la promo 3 x $ 600 con uno de estos:",
      })
    ).toBeVisible();
    const names = row.getByTestId("store-promotion-suggestion-name");
    await expect(names).toHaveCount(3);
    // The rings first, in the store's order of the day; the earring last.
    expect((await names.allTextContents()).slice(0, 2)).toEqual(
      expect.arrayContaining(["Anillo liso", "Anillo perla"])
    );
    await expect(names.last()).toHaveText("Aro perla");

    await row.getByRole("button", { name: "Agregar: Aro perla" }).click();

    await expect(page.getByTestId("store-checkout-total")).toHaveText(
      "Total$ 600"
    );
    await expect(page.getByTestId("store-promotion-nudge")).toHaveCount(0);
    await expect(row).toHaveCount(0);
    // Its words, and the invisible mark that makes a repeat news to a
    // screen reader.
    await expect(
      page.getByTestId("store-promotion-suggestions-status")
    ).toHaveText(/^Agregaste Aro perla al carrito\.\u2060?$/u);
  });

  test("on a phone, the row of suggestions scrolls on its own and never pushes the checkout past the screen's edge", async ({
    db,
    page,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const [held, ...others] = await Promise.all(
      [
        "Anillo sello",
        "Anillo perla",
        "Anillo liso",
        "Anillo halo",
        "Anillo flor",
      ].map(
        async (title) =>
          await db.seed.createArticle({
            categoryId: rings.id,
            priceAmount: 25_000,
            title,
          })
      )
    );
    await db.seed.createPromotion({
      isActive: true,
      nameEs: `Combo ${tag}`,
      productIds: [held?.id ?? 0, ...others.map((ring) => ring.id)],
      slug: `combo-${tag}`,
    });
    await page.setViewportSize({ height: 800, width: 360 });

    await openCheckoutWith(page, [{ productId: held?.id ?? 0, quantity: 2 }]);

    // Four cards are wider than the phone: the row scrolls, the page not.
    await expect(page.getByTestId("store-promotion-suggestion")).toHaveCount(4);
    await new StorePage(page).expectNoHorizontalScroll();
  });
});
