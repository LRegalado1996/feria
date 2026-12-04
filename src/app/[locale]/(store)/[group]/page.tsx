import type { Metadata } from "next";

import {
  type CatalogPageProps,
  CatalogPageView,
  catalogMetadata,
} from "../catalog-page";
import {
  CollectionPageView,
  collectionPageMetadata,
  resolveCollectionPage,
} from "../collection-page-view";
import {
  resolveStorePage,
  StorePageView,
  storePageMetadata,
} from "../store-page-view";

// Read before anything is sent, like every catalog page. Its shell still
// goes out first, so the statuses (an unknown address's 404, a draft's for
// the public, the home's 307, a category's 308 to its page under its group)
// come from the proxy, which knows the store's addresses (FER-069); the
// checks below stay for the seconds it can be behind (docs/agents/nextjs.md
// § Store pages).
export const instant = false;

type GroupPageProps = CatalogPageProps & {
  params: Promise<{ group: string; locale: string }>;
};

/**
 * A page of the store's (FER-060), a list's (FER-096), a group's or a
 * category's: its title, texts and share card. Pages, lists, groups and
 * categories share the address space, each address being one of them at
 * most; they are asked in that order, as the proxy does.
 */
export async function generateMetadata(
  props: GroupPageProps
): Promise<Metadata> {
  const page = await resolveStorePage(props);

  if (page) {
    return storePageMetadata(page);
  }

  const list = await resolveCollectionPage(props);

  return list ? collectionPageMetadata(list) : await catalogMetadata(props);
}

/**
 * A page built from sections (FER-060), a published list of articles
 * (FER-096), a group with every article of its categories (`/bijouterie`),
 * or a category in no group (`/burbujeros`) (FER-043).
 */
export default async function GroupPage(props: GroupPageProps) {
  const page = await resolveStorePage(props);

  if (page) {
    return await StorePageView(page);
  }

  const list = await resolveCollectionPage(props);

  return list ? await CollectionPageView(list) : await CatalogPageView(props);
}
