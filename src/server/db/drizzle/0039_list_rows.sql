ALTER TABLE "page_section" DROP CONSTRAINT "page_section_kind";--> statement-breakpoint
ALTER TABLE "page_section" ADD COLUMN "collectionId" integer;--> statement-breakpoint
ALTER TABLE "page_section" ADD CONSTRAINT "page_section_store_collection_fk" FOREIGN KEY ("storeId","collectionId") REFERENCES "public"."collection"("storeId","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_section_storeId_collectionId_index" ON "page_section" USING btree ("storeId","collectionId");--> statement-breakpoint
ALTER TABLE "page_section" ADD CONSTRAINT "page_section_pageId_collectionId_unique" UNIQUE("pageId","collectionId");--> statement-breakpoint
ALTER TABLE "page_section" ADD CONSTRAINT "page_section_collection_target" CHECK (("page_section"."kind" = 'collection') = ("page_section"."collectionId" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "page_section" ADD CONSTRAINT "page_section_kind" CHECK ("page_section"."kind" IN ('category', 'best_sellers', 'featured', 'banner', 'spotlight', 'how_to_buy', 'collection'));