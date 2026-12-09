import type { Metadata } from "next";

import {
  type PolicyPageProps,
  PolicyPageView,
  policyMetadata,
} from "../policy-page";

// Like the contact page, the page waits for the store before anything is
// sent: its whole content is text a crawler that runs no script must find
// in the HTML (docs/agents/nextjs.md § Store pages). This tells Next's
// instant-navigation check that the wait is intended.
export const instant = false;

export async function generateMetadata({
  params,
}: PolicyPageProps): Promise<Metadata> {
  return await policyMetadata("terms", params);
}

/** The terms and conditions the store sells under: `/politicas/terminos` (FER-103). */
export default async function TermsPage({ params }: PolicyPageProps) {
  return await PolicyPageView({ params, policy: "terms" });
}
