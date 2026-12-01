import { describe, expect, test, vi } from "vitest";

import { readCardPhoto, readSharePhoto } from "./share-photo";

const {
  cacheLife,
  captureExceptionWithScope,
  cardPhoto,
  readBlobStore,
  sharePhotoSource,
} = vi.hoisted(() => ({
  cacheLife: vi.fn<(profile: string) => void>(),
  captureExceptionWithScope:
    vi.fn<(error: unknown, scope: { action: string }) => string | null>(),
  // The shrinking has its own tests (`card-jpeg.test.ts`): here it answers
  // a photo of its own, so what the card gets is told apart.
  cardPhoto: vi.fn(
    async (_source: string, _background: string): Promise<string> =>
      await Promise.resolve("data:image/jpeg;base64,c21hbGw=")
  ),
  readBlobStore: vi.fn(
    (): { host: string; namespace: "production"; token: string } | null => null
  ),
  sharePhotoSource: vi.fn(
    async (_url: string, _options: unknown): Promise<string | null> =>
      await Promise.resolve("data:image/webp;base64,AA==")
  ),
}));

// Outside a Next render `"use cache"` is a plain string: the function runs.
vi.mock("next/cache", () => ({ cacheLife }));
vi.mock("@/server/api/utils/blob-store", () => ({ readBlobStore }));
vi.mock("@/lib/seo/share-photo", () => ({ sharePhotoSource }));
vi.mock("@/lib/seo/card-jpeg", () => ({ cardPhoto }));
vi.mock("@/lib/sentry", () => ({ captureExceptionWithScope }));

const HOST = "store123.public.blob.vercel-storage.com";
const PHOTO = `https://${HOST}/production/product/a.webp`;
const ORIGIN = "https://market.example.com";
const TILE = "#f3f3f2";

/** The deployment with its Blob store, or without one. */
function setup({ withStore = true }: { withStore?: boolean } = {}) {
  readBlobStore.mockReturnValueOnce(
    withStore
      ? {
          host: HOST,
          namespace: "production",
          token: "vercel_blob_rw_store123_secret",
        }
      : null
  );
}

describe("readSharePhoto", () => {
  test("answers what the card draws, cached for an hour, the Blob store's token left out of the cache key", async () => {
    setup();

    await expect(readSharePhoto(PHOTO, ORIGIN)).resolves.toBe(
      "data:image/webp;base64,AA=="
    );
    expect(sharePhotoSource).toHaveBeenCalledExactlyOnceWith(PHOTO, {
      blobStore: { host: HOST, namespace: "production" },
      origin: ORIGIN,
    });
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith("hours");
  });

  test("without a Blob store, asks with none", async () => {
    setup({ withStore: false });

    await readSharePhoto(PHOTO, ORIGIN);

    expect(sharePhotoSource).toHaveBeenCalledExactlyOnceWith(PHOTO, {
      blobStore: null,
      origin: ORIGIN,
    });
  });
});

describe("readCardPhoto (FER-099)", () => {
  test("fetches the photo as a share card does and answers it made small on the tile's color, cached for an hour, the token left out of the key", async () => {
    setup();

    await expect(readCardPhoto(PHOTO, ORIGIN, TILE)).resolves.toBe(
      "data:image/jpeg;base64,c21hbGw="
    );
    expect(sharePhotoSource).toHaveBeenCalledExactlyOnceWith(PHOTO, {
      blobStore: { host: HOST, namespace: "production" },
      origin: ORIGIN,
    });
    expect(cardPhoto).toHaveBeenCalledExactlyOnceWith(
      "data:image/webp;base64,AA==",
      TILE
    );
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith("hours");
  });

  test("without a Blob store, asks with none", async () => {
    setup({ withStore: false });

    await readCardPhoto(PHOTO, ORIGIN, TILE);

    expect(sharePhotoSource).toHaveBeenCalledExactlyOnceWith(PHOTO, {
      blobStore: null,
      origin: ORIGIN,
    });
  });

  test("a photo that cannot be fetched is none, and nothing is made small", async () => {
    setup();
    sharePhotoSource.mockResolvedValueOnce(null);

    await expect(readCardPhoto(PHOTO, ORIGIN, TILE)).resolves.toBeNull();
    expect(cardPhoto).not.toHaveBeenCalled();
    expect(captureExceptionWithScope).not.toHaveBeenCalled();
  });

  test("a photo that cannot be made small is none too, reported, for the card to leave it out", async () => {
    setup();
    const failure = new Error("Input buffer contains unsupported image format");
    cardPhoto.mockRejectedValueOnce(failure);

    await expect(readCardPhoto(PHOTO, ORIGIN, TILE)).resolves.toBeNull();
    expect(captureExceptionWithScope).toHaveBeenCalledExactlyOnceWith(failure, {
      action: "ShareCard.shrink_photo",
    });
  });
});
