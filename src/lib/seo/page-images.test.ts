import { describe, expect, test, vi } from "vitest";

import { pageImages, SHARE_PHOTOS_MAX, sharePhotos } from "./page-images";

const ORIGIN = "https://lrmarket.example";

function makeArticle(
  url: string | null,
  isAvailable = true
): { cover: { url: string } | null; isAvailable: boolean } {
  return { cover: url === null ? null : { url }, isAvailable };
}

describe("sharePhotos", () => {
  test("takes the first photo of each article on sale, in their order, skipping the sold out and those without one", () => {
    expect(
      sharePhotos([
        makeArticle("/a.jpg"),
        makeArticle("/agotado.jpg", false),
        makeArticle(null),
        makeArticle("/b.jpg"),
      ])
    ).toEqual(["/a.jpg", "/b.jpg"]);
  });

  test("takes at most four: a square of them", () => {
    const articles = ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"].map(
      (url) => makeArticle(url)
    );

    expect(SHARE_PHOTOS_MAX).toBe(4);
    expect(sharePhotos(articles)).toEqual([
      "/1.jpg",
      "/2.jpg",
      "/3.jpg",
      "/4.jpg",
    ]);
  });

  test("a page with none to show has no photos", () => {
    expect(sharePhotos([makeArticle(null)])).toEqual([]);
  });
});

describe("pageImages", () => {
  test("a page's cover shows it alone, at its address on the site", () => {
    vi.stubEnv("BETTER_AUTH_URL", ORIGIN);

    expect(
      pageImages({
        articles: [makeArticle("/a.jpg")],
        cover: { computer: { url: "/cover.jpg" } },
      })
    ).toEqual([`${ORIGIN}/cover.jpg`]);
  });

  test("without a cover, its articles' photos do, one in the Blob store kept at its own address", () => {
    vi.stubEnv("BETTER_AUTH_URL", ORIGIN);

    expect(
      pageImages({
        articles: [
          makeArticle("/a.jpg"),
          makeArticle("https://store.example/b.webp"),
        ],
        cover: null,
      })
    ).toEqual([`${ORIGIN}/a.jpg`, "https://store.example/b.webp"]);
  });
});
