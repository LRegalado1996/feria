import {
  collectionRefSchema,
  createCollectionSchema,
  reorderCollectionsSchema,
  updateCollectionSchema,
} from "@/lib/schemas/collection";
import { adminProcedure } from "@/server/api/orpc";
import { discardBlobs, readBlobStore } from "@/server/api/utils/blob-store";
import { writeToCatalog } from "@/server/api/utils/write-to-store";
import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  reorderCollections,
  updateCollection,
} from "@/server/services/collection";

/**
 * The store's lists of articles (FER-095, "Listas"), for the admin: every
 * query is on the store `adminProcedure` puts in the context, and every
 * write re-checks the caller's login inside its transaction. A list is
 * part of what a shopper sees (its page, FER-096; its rows, FER-097), so
 * every write drops the cached catalog (`writeToCatalog`).
 */
export const collectionRouter = {
  list: adminProcedure
    .handler(
      async ({ context }) =>
        await listCollections(context.db, { storeId: context.store.id })
    )
    .route({
      method: "GET",
      path: "/admin/lists",
      summary: "List the store's lists in their order, with their counts",
      tags: ["lists"],
    }),

  get: adminProcedure
    .input(collectionRefSchema)
    .handler(
      async ({ context, input }) =>
        await getCollection(context.db, {
          id: input.id,
          storeId: context.store.id,
        })
    )
    .route({
      method: "GET",
      path: "/admin/lists/{id}",
      summary: "Read a list whole: its texts, cover and articles in order",
      tags: ["lists"],
    }),

  create: adminProcedure
    .input(createCollectionSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await createCollection(tx, { storeId, values: input })
        )
    )
    .route({
      method: "POST",
      path: "/admin/lists",
      summary: "Create a draft list from its name, at the end of the lists",
      tags: ["lists"],
    }),

  update: adminProcedure
    .input(updateCollectionSchema)
    .handler(async ({ context, input }) => {
      const { discardedImageUrls, ...updated } = await writeToCatalog(
        context,
        async (tx, storeId) =>
          await updateCollection(tx, {
            blobStore: readBlobStore(),
            storeId,
            values: input,
          })
      );
      // A replaced or removed cover's files go once it is saved (FER-011).
      discardBlobs(context.db, discardedImageUrls);

      return updated;
    })
    .route({
      method: "PUT",
      path: "/admin/lists/{id}",
      summary: "Save a list's texts, address, cover and articles in order",
      tags: ["lists"],
    }),

  delete: adminProcedure
    .input(collectionRefSchema)
    .handler(async ({ context, input }) => {
      const { discardedImageUrls, ...deleted } = await writeToCatalog(
        context,
        async (tx, storeId) =>
          await deleteCollection(tx, { id: input.id, storeId })
      );
      // Its cover's files go with it (FER-011).
      discardBlobs(context.db, discardedImageUrls);

      return deleted;
    })
    .route({
      method: "DELETE",
      path: "/admin/lists/{id}",
      summary: "Delete a list; its articles stay in the store",
      tags: ["lists"],
    }),

  reorder: adminProcedure
    .input(reorderCollectionsSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await reorderCollections(tx, { ids: input.ids, storeId })
        )
    )
    .route({
      method: "PUT",
      path: "/admin/lists/order",
      summary: "Put the store's lists in a new order",
      tags: ["lists"],
    }),
};
