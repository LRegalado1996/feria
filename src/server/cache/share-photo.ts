import { cacheLife } from "next/cache";

import { captureExceptionWithScope } from "@/lib/sentry";
import { cardPhoto } from "@/lib/seo/card-jpeg";
import { sharePhotoSource } from "@/lib/seo/share-photo";
import { readBlobStore } from "@/server/api/utils/blob-store";

type BlobStoreKey = Parameters<typeof sharePhotoSource>[1]["blobStore"];

/**
 * The Blob store's host and folder, the token left out: what a cached read
 * is keyed by.
 */
function blobStoreKey(): BlobStoreKey {
  const store = readBlobStore();

  return store ? { host: store.host, namespace: store.namespace } : null;
}

/**
 * What an article's share card draws for its photo (FER-049,
 * `sharePhotoSource`), cached across requests. The card is static output
 * (`opengraph-image.tsx`, a metadata route): under Cache Components a fetch
 * no cache holds stops its prerender and the card answers 500, as it did in
 * production on 2026-11-25. Cached here, the photo is part of the static
 * card. An uploaded photo's address never changes its bytes, so an hour is
 * a safety net for a failed fetch, which caches the plain block until then.
 * The Blob store's token stays out of the cache key: only its host and
 * folder are passed.
 */
export async function readSharePhoto(
  url: string,
  origin: string
): Promise<string | null> {
  return await readCachedSharePhoto(url, blobStoreKey(), origin);
}

async function readCachedSharePhoto(
  url: string,
  blobStore: BlobStoreKey,
  origin: string
): Promise<string | null> {
  "use cache";
  cacheLife("hours");

  return await sharePhotoSource(url, { blobStore, origin });
}

/**
 * A photo for a card that draws several (FER-099: a promotion's), fetched
 * as `readSharePhoto` fetches one and made small (`cardPhoto`) on
 * `background`, the tile it is drawn on, cached across requests for an
 * hour: only the small photo is kept. A photo that cannot be fetched is
 * `null`, as there, but kept a minute: a card fetches several at once, and
 * a slow fetch is likely to answer the next time. One that cannot be made
 * small is `null` for the hour, reported, and the card leaves it out.
 */
export async function readCardPhoto(
  url: string,
  origin: string,
  background: string
): Promise<string | null> {
  return await readCachedCardPhoto(url, blobStoreKey(), origin, background);
}

async function readCachedCardPhoto(
  url: string,
  blobStore: BlobStoreKey,
  origin: string,
  background: string
): Promise<string | null> {
  "use cache";
  const source = await sharePhotoSource(url, { blobStore, origin });

  if (source === null) {
    cacheLife("minutes");

    return null;
  }

  cacheLife("hours");

  try {
    return await cardPhoto(source, background);
  } catch (error) {
    captureExceptionWithScope(error, { action: "ShareCard.shrink_photo" });

    return null;
  }
}
