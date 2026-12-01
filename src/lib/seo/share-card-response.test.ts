import { describe, expect, test, vi } from "vitest";

import { encodeShareCard, shareCardResponse } from "./share-card-response";

const { captureExceptionWithScope, cardJpeg } = vi.hoisted(() => ({
  captureExceptionWithScope:
    vi.fn<(error: unknown, scope: { action: string }) => string | null>(),
  // The encoder has its own tests (`card-jpeg.test.ts`): here it answers
  // bytes of its own, so what reaches the card is told apart from the PNG.
  cardJpeg: vi.fn(
    async (_png: ArrayBuffer, _background: string): Promise<Buffer> =>
      await Promise.resolve(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7]))
  ),
}));

vi.mock("@/lib/seo/card-jpeg", () => ({ cardJpeg }));
vi.mock("@/lib/sentry", () => ({ captureExceptionWithScope }));

const PNG = [0x89, 0x50, 0x4e, 0x47];
const CACHED = "public, immutable, no-transform, max-age=31536000";

/**
 * What the renderer answers: a four-byte PNG, cached as it says, or not;
 * and an encoder that works, or one that fails with `failure`.
 */
function setup({
  cacheControl = CACHED,
  encodes = true,
}: { cacheControl?: string | null; encodes?: boolean } = {}) {
  const failure = new Error("The encoder is not there");

  if (!encodes) {
    cardJpeg.mockRejectedValueOnce(failure);
  }

  return {
    drawn: new Response(new Uint8Array(PNG), {
      headers: cacheControl === null ? {} : { "cache-control": cacheControl },
    }),
    failure,
  };
}

describe("encodeShareCard", () => {
  test("hands the encoder the renderer's whole PNG and the card's background, and keeps its JPEG and caching header", async () => {
    const { drawn } = setup();

    const card = await encodeShareCard(drawn, "#262a1d");

    expect(card).toEqual({
      base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7]).toString("base64"),
      cacheControl: CACHED,
      type: "image/jpeg",
    });
    const [png, background] = cardJpeg.mock.calls[0] ?? [];
    expect(background).toBe("#262a1d");
    expect([...new Uint8Array(png ?? new ArrayBuffer(0))]).toEqual(PNG);
    expect(captureExceptionWithScope).not.toHaveBeenCalled();
  });

  test("an encoder that fails keeps the PNG, so a link still has its card, and is reported", async () => {
    const { drawn, failure } = setup({ encodes: false });

    const card = await encodeShareCard(drawn, "#262a1d");

    expect(card).toEqual({
      base64: Buffer.from(PNG).toString("base64"),
      cacheControl: CACHED,
      type: "image/png",
    });
    expect(captureExceptionWithScope).toHaveBeenCalledExactlyOnceWith(failure, {
      action: "ShareCard.encode_jpeg",
    });
  });

  test("a renderer that names no caching keeps none", async () => {
    const { drawn } = setup({ cacheControl: null });

    await expect(encodeShareCard(drawn, "#ffffff")).resolves.toMatchObject({
      cacheControl: null,
    });
  });
});

describe("shareCardResponse", () => {
  test("answers the card's bytes, of its type, cached as the renderer said", async () => {
    const response = shareCardResponse({
      base64: Buffer.from([0xff, 0xd8, 0xff, 9]).toString("base64"),
      cacheControl: CACHED,
      type: "image/jpeg",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe(CACHED);
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([
      0xff, 0xd8, 0xff, 9,
    ]);
  });

  test("names no caching of its own when the renderer named none", () => {
    const response = shareCardResponse({
      base64: Buffer.from(PNG).toString("base64"),
      cacheControl: null,
      type: "image/png",
    });

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.has("cache-control")).toBe(false);
  });
});
