import { ImageOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { STORE_CARD_SIZES } from "@/app/_components/molecules/store-article-card";
import { cn } from "@/lib/utils";

export interface StoreCollectionCardProps {
  className?: string;
  /** The heading level the card's name takes in the page's outline. */
  headingLevel?: "h2" | "h3";
  /** The list's page, built by the caller with `localizePath()`. */
  href: string;
  /** Its picture, or `null` when the list has none to show. */
  image: { url: string } | null;
  name: string;
  /**
   * The language the name is in, when it may differ from the page's (a
   * list with no English name on an English page).
   */
  nameLang?: string;
  /** What the tile says without a picture ("Sin foto"). */
  noImage: string;
  /** The picture's widths for the browser to pick from. */
  sizes?: string;
}

/**
 * A list of the store's, suggested at the end of another's page (FER-096,
 * "Seguí recorriendo"): its picture cropped square on the grey tile, as an
 * article's card (`molecules/store-article-card`), and its name in the
 * display face under it. The picture says nothing the name does not, so it
 * is decoration (`alt=""`). The whole card is one link to the list's page,
 * named by the list: the name is the anchor and its hit area is stretched
 * over the card.
 */
function StoreCollectionCard({
  className,
  headingLevel: Heading = "h3",
  href,
  image,
  name,
  nameLang,
  noImage,
  sizes = STORE_CARD_SIZES.row,
}: StoreCollectionCardProps) {
  return (
    <article
      className={cn(
        // The ring is drawn inside the card: a row clips what sticks out.
        "group relative flex min-w-0 flex-col text-store-foreground has-[a:focus-visible]:outline-3 has-[a:focus-visible]:-outline-offset-3 has-[a:focus-visible]:outline-store-foreground",
        className
      )}
      data-slot="store-collection-card"
    >
      <div
        className="relative aspect-square overflow-hidden bg-store-surface"
        data-slot="store-collection-card-tile"
      >
        {image ? (
          <Image
            alt=""
            className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-103"
            fill
            sizes={sizes}
            src={image.url}
          />
        ) : (
          <div
            className="flex size-full flex-col items-center justify-center gap-2 text-sm text-store-muted"
            data-slot="store-collection-card-no-image"
          >
            <ImageOff aria-hidden="true" className="size-12" />
            {noImage}
          </div>
        )}
      </div>
      <Heading className="mt-3 font-display text-xs leading-tight font-extrabold wrap-anywhere uppercase group-hover:underline group-hover:underline-offset-4">
        <Link
          // The focus ring is drawn on the card, which is what the link covers.
          className="outline-none after:absolute after:inset-0"
          href={href}
          lang={nameLang}
        >
          {name}
        </Link>
      </Heading>
    </article>
  );
}

export { StoreCollectionCard };
