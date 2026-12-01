import { captureExceptionWithScope } from "@/lib/sentry";
import { cardJpeg } from "@/lib/seo/card-jpeg";

/**
 * A drawn share card as a cached function keeps it: its bytes as base64
 * (a cache holds plain values), its type and the renderer's caching header.
 */
export interface EncodedShareCard {
  base64: string;
  cacheControl: string | null;
  type: string;
}

/**
 * A card the renderer drew (`next/og`'s `ImageResponse`, a `Response`), as
 * the JPEG a chat shows (FER-049): the PNG it draws is too heavy for
 * WhatsApp, so it is flattened on `background`, the card's own, and encoded
 * (`cardJpeg`). If the encoder fails the PNG is kept, reported, so a link
 * still has its card. Every share card that draws a photo answers through
 * here: an article's and a promotion's (FER-099).
 */
export async function encodeShareCard(
  drawn: Pick<Response, "arrayBuffer" | "headers">,
  background: string
): Promise<EncodedShareCard> {
  const png = await drawn.arrayBuffer();
  const cacheControl = drawn.headers.get("cache-control");

  try {
    const jpeg = await cardJpeg(png, background);

    return {
      base64: jpeg.toString("base64"),
      cacheControl,
      type: "image/jpeg",
    };
  } catch (error) {
    captureExceptionWithScope(error, { action: "ShareCard.encode_jpeg" });

    return {
      base64: Buffer.from(png).toString("base64"),
      cacheControl,
      type: "image/png",
    };
  }
}

/** The response a card's address answers: its bytes, as cached. */
export function shareCardResponse(card: EncodedShareCard): Response {
  return new Response(Buffer.from(card.base64, "base64"), {
    headers: {
      "content-type": card.type,
      ...(card.cacheControl ? { "cache-control": card.cacheControl } : {}),
    },
  });
}
