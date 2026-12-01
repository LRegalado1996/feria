import sharp from "sharp";

/** Sharp text and a clean photo at about a tenth of the PNG's weight. */
export const CARD_JPEG_QUALITY = 82;

/**
 * A share card's PNG as a JPEG (FER-049). The card's renderer only writes
 * PNG, and a card with a photo weighs 600 to 800 KB that way: WhatsApp
 * shows no image for a card that heavy (the one that showed weighed 585 KB,
 * the ones that did not over 800), while the same card as a JPEG is about
 * 60 KB. A PNG's transparent pixels would turn black in a JPEG, so the card
 * is flattened on `background` first, the card's own.
 */
export async function cardJpeg(
  png: ArrayBuffer,
  background: string
): Promise<Buffer> {
  return await sharp(png)
    .flatten({ background })
    .jpeg({ mozjpeg: true, quality: CARD_JPEG_QUALITY })
    .toBuffer();
}

/**
 * The longest side a photo keeps on a card that draws several (FER-099):
 * past the largest tile, 600 × 630, so the renderer only ever shrinks it.
 */
export const CARD_PHOTO_SIDE = 800;

/**
 * A photo (a data address, as `sharePhotoSource` hands it over) made small
 * for a card that draws several (FER-099): an uploaded photo is up to
 * 2400 px a side and about 1 MB, which the renderer would decode whole,
 * four times over. Turned upright as its camera said, at most
 * `CARD_PHOTO_SIDE` a side, never enlarged, transparent pixels on
 * `background` (the tile it is drawn on), as a JPEG data address.
 */
export async function cardPhoto(
  source: string,
  background: string
): Promise<string> {
  const bytes = Buffer.from(source.slice(source.indexOf(",") + 1), "base64");
  const jpeg = await sharp(bytes)
    .rotate()
    .resize(CARD_PHOTO_SIDE, CARD_PHOTO_SIDE, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background })
    .jpeg({ mozjpeg: true, quality: CARD_JPEG_QUALITY })
    .toBuffer();

  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
