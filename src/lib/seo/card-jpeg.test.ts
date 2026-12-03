import path from "node:path";

import sharp from "sharp";
import { describe, expect, test } from "vitest";

import {
  CARD_JPEG_QUALITY,
  CARD_PHOTO_SIDE,
  cardJpeg,
  cardPhoto,
} from "./card-jpeg";

/**
 * A card-sized PNG: one of the seed's photos, as heavy as a card with a
 * photo is, or a fully transparent one.
 */
async function setup({
  transparent = false,
}: {
  transparent?: boolean;
} = {}) {
  const width = 1200;
  const height = 630;
  const source = transparent
    ? sharp({
        create: {
          background: { alpha: 0, b: 0, g: 0, r: 0 },
          channels: 4,
          height,
          width,
        },
      })
    : sharp(path.join(process.cwd(), "public/seed/ring-3.jpg")).resize(
        width,
        height
      );
  const png = await source.png().toBuffer();
  // The route hands over an ArrayBuffer of exactly the PNG's bytes.
  const bytes = new Uint8Array(png).buffer;

  return { bytes, height, png, width };
}

describe("cardJpeg", () => {
  test("answers a JPEG of the card's own size, far lighter than its PNG", async () => {
    const { bytes, height, png, width } = await setup();

    const jpeg = await cardJpeg(bytes, "white");
    const read = await sharp(jpeg).metadata();

    expect([read.format, read.width, read.height]).toEqual([
      "jpeg",
      width,
      height,
    ]);
    // A photo as PNG weighs many times its JPEG.
    expect(jpeg.byteLength).toBeLessThan(png.byteLength / 4);
  });

  test("flattens a transparent PNG on the background given, never the black a JPEG would give it", async () => {
    const { bytes } = await setup({ transparent: true });

    const jpeg = await cardJpeg(bytes, "red");
    const { data } = await sharp(jpeg)
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Red within a JPEG's rounding, neither black nor white.
    expect(data[0]).toBeGreaterThan(240);
    expect(Math.max(data[1] ?? 255, data[2] ?? 255)).toBeLessThan(20);
  });

  test("keeps a quality that reads sharp text: 82", () => {
    expect(CARD_JPEG_QUALITY).toBe(82);
  });
});

/** A photo as `sharePhotoSource` hands it over: a data address. */
function dataAddress(bytes: Buffer, type: string): string {
  return `data:${type};base64,${bytes.toString("base64")}`;
}

/** The JPEG a data address holds, read back with its size. */
async function readBack(address: string) {
  const prefix = "data:image/jpeg;base64,";
  const bytes = Buffer.from(address.slice(prefix.length), "base64");
  const { data, info } = await sharp(bytes)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const metadata = await sharp(bytes).metadata();

  return {
    data,
    format: metadata.format,
    height: info.height,
    prefix: address.slice(0, prefix.length),
    width: info.width,
  };
}

/** A photo of `width` by `height`: the seed's ring, or a flat color. */
async function photo({
  alpha = 1,
  height,
  orientation,
  type = "image/jpeg",
  width,
}: {
  alpha?: number;
  height: number;
  orientation?: number;
  type?: "image/jpeg" | "image/png";
  width: number;
}) {
  const source =
    type === "image/png"
      ? sharp({
          create: {
            background: { alpha, b: 0, g: 0, r: 0 },
            channels: 4,
            height,
            width,
          },
        }).png()
      : sharp(path.join(process.cwd(), "public/seed/ring-3.jpg"))
          .resize(width, height, { fit: "fill" })
          .jpeg();
  const bytes = await (
    orientation === undefined ? source : source.withMetadata({ orientation })
  ).toBuffer();

  return dataAddress(bytes, type);
}

describe("cardPhoto", () => {
  test("shrinks an uploaded photo to at most 800 a side, keeping its shape, as a JPEG data address", async () => {
    const source = await photo({ height: 1600, width: 2400 });

    const small = await readBack(await cardPhoto(source, "white"));

    expect(CARD_PHOTO_SIDE).toBe(800);
    expect([small.prefix, small.format, small.width, small.height]).toEqual([
      "data:image/jpeg;base64,",
      "jpeg",
      800,
      533,
    ]);
  });

  test("never enlarges a photo smaller than that", async () => {
    const source = await photo({ height: 200, width: 300 });

    const kept = await readBack(await cardPhoto(source, "white"));

    expect([kept.width, kept.height]).toEqual([300, 200]);
  });

  test("turns a photo upright as its camera said: one taken sideways is drawn tall", async () => {
    // Stored 400 wide and 200 high, marked as turned a quarter clockwise.
    const source = await photo({ height: 200, orientation: 6, width: 400 });

    const upright = await readBack(await cardPhoto(source, "white"));

    expect([upright.width, upright.height]).toEqual([200, 400]);
  });

  test("draws a transparent photo on the tile it goes on, never the black a JPEG would give it", async () => {
    const source = await photo({
      alpha: 0,
      height: 40,
      type: "image/png",
      width: 40,
    });

    const flat = await readBack(await cardPhoto(source, "red"));

    // Red within a JPEG's rounding, neither black nor white.
    expect(flat.data[0]).toBeGreaterThan(240);
    expect(Math.max(flat.data[1] ?? 255, flat.data[2] ?? 255)).toBeLessThan(20);
  });

  test("refuses bytes that are no photo, for its caller to leave it out", async () => {
    await expect(
      cardPhoto(dataAddress(Buffer.from("not a photo"), "image/jpeg"), "white")
    ).rejects.toThrow(/unsupported image format/u);
  });
});
