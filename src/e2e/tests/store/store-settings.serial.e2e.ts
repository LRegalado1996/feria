import {
  expect,
  STORE_SETTINGS,
  STORE_TEXTS,
  test,
  uniqueTag,
} from "../../fixtures";
import { StorePage } from "../../page-objects/store.page";

// The store's settings are one row every spec reads (FER-038), so a spec that
// changes them, or tries to, runs alone in the serial project, before the
// parallel one. `storeEdit` writes the run's settings (`STORE_SETTINGS`) back
// when each test ends.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Editing the store", () => {
  // FER-080. The contact page says only what the store loaded.
  test("the contact page of a store with no contact data says so and offers the catalog, with no empty tile; once the data is back, so are its tiles", async ({
    page,
    storeEdit,
  }) => {
    const contact = page.getByTestId("store-contact");
    // Visited first, so the page as it was is what the cache holds.
    await page.goto("/contacto");
    await expect(
      contact.getByRole("link", { name: /WhatsApp/u })
    ).toBeVisible();

    await storeEdit.update({
      instagramUrl: null,
      tiktokUrl: null,
      translations: [
        { ...STORE_TEXTS.es, location: null },
        { ...STORE_TEXTS.en, location: null },
      ],
      whatsappNumber: null,
    });
    await page.goto("/contacto");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Contacto"
    );
    await expect(contact.getByTestId("store-contact-lead")).toHaveText(
      "Todavía no cargamos nuestros datos de contacto. Mientras tanto, mirá el catálogo y hacé tu pedido desde acá."
    );
    await expect(contact.getByRole("region")).toHaveCount(1);
    await expect(
      contact
        .getByRole("region", { name: "Comprá en 3 pasos" })
        .getByRole("link", { name: "Ver el catálogo" })
    ).toHaveAttribute("href", "/productos");
    await expect(contact.getByRole("link", { name: /WhatsApp/u })).toHaveCount(
      0
    );
    await new StorePage(page).expectNoHorizontalScroll();

    // Only where it is: that tile and how to buy, with the usual line.
    await storeEdit.update({
      instagramUrl: null,
      tiktokUrl: null,
      whatsappNumber: null,
    });
    await page.goto("/contacto");

    await expect(contact.getByRole("region")).toHaveCount(2);
    await expect(
      contact.getByRole("region", { name: "Dónde encontrarnos" })
    ).toContainText(STORE_TEXTS.es.location);
    await expect(contact.getByTestId("store-contact-lead")).toHaveText(
      "Escribinos, pasá por el puesto o seguinos en las redes."
    );
  });

  test("the policy pages of a store with no WhatsApp keep every sentence, without the number and without a gap (FER-103)", async ({
    page,
    storeEdit,
  }) => {
    const closing = page.getByTestId("store-policy-closing");
    // Visited first, so the page as it was is what the cache holds.
    await page.goto("/politicas/envios");
    await expect(closing.getByRole("link")).toHaveText(
      "099 123 456 (se abre en otra pestaña)"
    );

    await storeEdit.update({ whatsappNumber: null });
    await page.goto("/politicas/envios");

    await expect(closing).toHaveText(
      "¿Dudas con tu envío? Escribinos por WhatsApp."
    );
    await expect(closing.getByRole("link")).toHaveCount(0);

    await page.goto("/politicas/terminos");
    await expect(page.getByTestId("store-policy-text")).toContainText(
      "Nos encontrás en este sitio, por WhatsApp y en la página de contacto."
    );
  });

  test("an edit through the API reaches the cached storefront at once: name, texts and links", async ({
    page,
    storeEdit,
  }) => {
    const storePage = new StorePage(page);
    // Visited first, so the store as it was is what the cache holds.
    await storePage.goto();
    await expect(storePage.getHeading(1)).toHaveText(STORE_SETTINGS.name);

    await storeEdit.update({
      instagramUrl: null,
      name: "Puesto Editado",
      tiktokUrl: "https://tiktok.com/@puesto-editado",
      translations: [{ ...STORE_TEXTS.es, tagline: "Texto nuevo" }],
      whatsappNumber: null,
    });
    await storePage.goto();

    await expect(storePage.getHeading(1)).toHaveText("Puesto Editado");
    await expect(page).toHaveTitle("Puesto Editado");
    // The tagline describes the home's share card (its name is the h1).
    await expect
      .poll(async () => await storePage.readMeta("og:description"))
      .toBe("Texto nuevo");
    const footer = storePage.getFooter();
    // The footer tells Pepe's story, never the tagline (FER-044); the
    // store's name signs its copyright.
    await expect(footer).toContainText("© Puesto Editado");
    await expect(footer).not.toContainText("Texto nuevo");
    await expect(
      footer.getByRole("link", { name: "TikTok de Puesto Editado" })
    ).toHaveAttribute("href", "https://tiktok.com/@puesto-editado");
    await expect(footer.getByRole("link", { name: /Instagram/u })).toHaveCount(
      0
    );
    await expect(footer.getByRole("link", { name: /WhatsApp/u })).toHaveCount(
      0
    );

    // A second edit, of a page cached as the first left it: no texts at all.
    await storeEdit.update({ translations: [] });
    await storePage.goto();

    await expect(storePage.getHeading(1)).toHaveText(STORE_SETTINGS.name);
    await expect(
      footer.getByRole("link", { name: `Instagram de ${STORE_SETTINGS.name}` })
    ).toHaveAttribute("href", STORE_SETTINGS.instagramUrl);
    await expect
      .poll(async () => await storePage.readMeta("description"))
      .toBeNull();
    await expect(footer).not.toContainText("Texto nuevo");
  });

  test("a currency sent with an edit is dropped: the store keeps selling in pesos", async ({
    db,
    page,
    storeEdit,
  }) => {
    const tag = uniqueTag();
    const rings = await db.seed.createCategory({
      nameEs: `Anillos ${tag}`,
      slug: `anillos-${tag}`,
    });
    const ring = await db.seed.createArticle({
      categoryId: rings.id,
      priceAmount: 120_000,
      title: "Anillo de plata",
    });

    // Accepted, as an edit of the rest: the API drops what it does not keep.
    expect(
      await storeEdit.send({ ...STORE_SETTINGS, currencyCode: "USD" })
    ).toBe(200);
    await page.goto(`/productos/${ring.slug}`);

    await expect(
      page.getByTestId("store-article").getByText("$ 1.200", { exact: true })
    ).toBeVisible();
    await expect(
      db.drizzle.query.store.findFirst({ columns: { currencyCode: true } })
    ).resolves.toEqual({ currencyCode: "UYU" });
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { height: 812, width: 375 } });

    test("the home fits a phone without scrolling sideways, a long name included", async ({
      page,
      storeEdit,
    }) => {
      const name = "Bisutería-Internacional-Montevideo y compañía";
      await storeEdit.update({ name });
      const storePage = new StorePage(page);

      await storePage.goto();

      await expect(storePage.getHeading(1)).toHaveText(name);
      await storePage.expectNoHorizontalScroll();
    });
  });

  test("the API refuses settings it cannot keep, and the store keeps its own", async ({
    page,
    storeEdit,
  }) => {
    const refused = [
      ["a blank name", { name: "   " }],
      [
        "an Instagram link that is not https",
        { instagramUrl: "http://instagram.com/x" },
      ],
      [
        "an Instagram link to another site",
        { instagramUrl: "https://evil.example/x" },
      ],
      ["a WhatsApp number in local form", { whatsappNumber: "099 123 456" }],
      [
        "a language twice",
        {
          translations: [
            STORE_TEXTS.es,
            { ...STORE_TEXTS.es, tagline: "Otra" },
          ],
        },
      ],
    ] as const;

    for (const [what, change] of refused) {
      await test.step(what, async () => {
        expect(await storeEdit.send({ ...STORE_SETTINGS, ...change })).toBe(
          400
        );
      });
    }

    const storePage = new StorePage(page);
    await storePage.goto();

    await expect(storePage.getHeading(1)).toHaveText(STORE_SETTINGS.name);
    await expect
      .poll(async () => await storePage.readMeta("og:description"))
      .toBe(STORE_TEXTS.es.tagline);
  });

  test("a signed-out caller cannot edit the store", async ({
    db,
    page,
    // Asked for its teardown alone: were the refusal to fail, the edit it
    // let through is undone before anything else reads the store.
    storeEdit: _restoresTheSettings,
  }) => {
    // The page's own request context, signed out like the page (above).
    const response = await page.request.post("/api/orpc/store/update", {
      data: { json: { ...STORE_SETTINGS, name: "Taken Over" } },
    });

    expect(response.status()).toBe(401);
    await expect(
      db.drizzle.query.store.findFirst({ columns: { name: true } })
    ).resolves.toEqual({ name: STORE_SETTINGS.name });
  });
});
