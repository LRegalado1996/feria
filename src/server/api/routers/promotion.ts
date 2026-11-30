import {
  addPromotionCategorySchema,
  addPromotionProductsSchema,
  articlePromotionsRefSchema,
  createPromotionSchema,
  promotionRefSchema,
  removePromotionProductSchema,
  setArticlePromotionsSchema,
  updatePromotionSchema,
} from "@/lib/schemas/promotion";
import { businessDay } from "@/lib/utils/format";
import { adminProcedure } from "@/server/api/orpc";
import { discardBlobs, readBlobStore } from "@/server/api/utils/blob-store";
import { writeToCatalog } from "@/server/api/utils/write-to-store";
import {
  addPromotionCategory,
  addPromotionProducts,
  createPromotion,
  deletePromotion,
  getPromotion,
  listArticlePromotions,
  listPromotions,
  removePromotionProduct,
  setArticlePromotions,
  updatePromotion,
} from "@/server/services/promotion";

/**
 * The store's promotions (FER-090), for the admin: every query is on the
 * store `adminProcedure` puts in the context, and every write re-checks the
 * caller's login inside its transaction. A promotion is part of what a
 * shopper sees of an article (its price in the cart, its mark), so every
 * write drops the cached catalog (`writeToCatalog`). Where a promotion
 * stands is read against today's business day in the store's time zone.
 */
export const promotionRouter = {
  list: adminProcedure
    .handler(
      async ({ context }) =>
        await listPromotions(context.db, {
          storeId: context.store.id,
          today: businessDay(new Date()),
        })
    )
    .route({
      method: "GET",
      path: "/admin/promotions",
      summary: "List the store's promotions with their article counts",
      tags: ["promotions"],
    }),

  get: adminProcedure
    .input(promotionRefSchema)
    .handler(
      async ({ context, input }) =>
        await getPromotion(context.db, {
          id: input.id,
          storeId: context.store.id,
          today: businessDay(new Date()),
        })
    )
    .route({
      method: "GET",
      path: "/admin/promotions/{id}",
      summary: "Read a promotion whole: its rule, days, texts and articles",
      tags: ["promotions"],
    }),

  create: adminProcedure
    .input(createPromotionSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await createPromotion(tx, { storeId, values: input })
        )
    )
    .route({
      method: "POST",
      path: "/admin/promotions",
      summary: "Create a paused promotion from its name and rule",
      tags: ["promotions"],
    }),

  update: adminProcedure
    .input(updatePromotionSchema)
    .handler(async ({ context, input }) => {
      const { discardedImageUrls, ...updated } = await writeToCatalog(
        context,
        async (tx, storeId) =>
          await updatePromotion(tx, {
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
      path: "/admin/promotions/{id}",
      summary: "Save a promotion's rule, days, address, texts and cover",
      tags: ["promotions"],
    }),

  delete: adminProcedure
    .input(promotionRefSchema)
    .handler(async ({ context, input }) => {
      const { discardedImageUrls, ...deleted } = await writeToCatalog(
        context,
        async (tx, storeId) =>
          await deletePromotion(tx, { id: input.id, storeId })
      );
      // Its cover's files go with it (FER-011).
      discardBlobs(context.db, discardedImageUrls);

      return deleted;
    })
    .route({
      method: "DELETE",
      path: "/admin/promotions/{id}",
      summary: "Delete a promotion; the orders it priced keep their prices",
      tags: ["promotions"],
    }),

  addArticles: adminProcedure
    .input(addPromotionProductsSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await addPromotionProducts(tx, {
              id: input.id,
              productIds: input.productIds,
              storeId,
            })
        )
    )
    .route({
      method: "POST",
      path: "/admin/promotions/{id}/articles",
      summary: "Add articles to a promotion",
      tags: ["promotions"],
    }),

  addCategory: adminProcedure
    .input(addPromotionCategorySchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await addPromotionCategory(tx, {
              categoryId: input.categoryId,
              id: input.id,
              storeId,
            })
        )
    )
    .route({
      method: "POST",
      path: "/admin/promotions/{id}/categories",
      summary: "Add every article a category holds now to a promotion",
      tags: ["promotions"],
    }),

  removeArticle: adminProcedure
    .input(removePromotionProductSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await removePromotionProduct(tx, {
              id: input.id,
              productId: input.productId,
              storeId,
            })
        )
    )
    .route({
      method: "DELETE",
      path: "/admin/promotions/{id}/articles/{productId}",
      summary: "Take an article out of a promotion",
      tags: ["promotions"],
    }),

  forArticle: adminProcedure
    .input(articlePromotionsRefSchema)
    .handler(
      async ({ context, input }) =>
        await listArticlePromotions(context.db, {
          productId: input.productId,
          storeId: context.store.id,
          today: businessDay(new Date()),
        })
    )
    .route({
      method: "GET",
      path: "/admin/products/{productId}/promotions",
      summary: "List the store's promotions and whether an article is in each",
      tags: ["promotions"],
    }),

  setForArticle: adminProcedure
    .input(setArticlePromotionsSchema)
    .handler(
      async ({ context, input }) =>
        await writeToCatalog(
          context,
          async (tx, storeId) =>
            await setArticlePromotions(tx, {
              productId: input.productId,
              promotionIds: input.promotionIds,
              storeId,
            })
        )
    )
    .route({
      method: "PUT",
      path: "/admin/products/{productId}/promotions",
      summary: "Put an article in exactly the promotions named",
      tags: ["promotions"],
    }),
};
