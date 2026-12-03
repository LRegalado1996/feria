import {
  BadgePercent,
  ChartColumn,
  Folder,
  Funnel,
  Files,
  KeyRound,
  LayoutList,
  type LucideIcon,
  Settings,
  ShoppingBag,
  Tag,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/app/_components/atoms/button";
import { StoreLogo } from "@/app/_components/atoms/store-logo";
import { AdminFrame } from "@/app/_components/molecules/admin-frame";
import { AdminMenu } from "@/app/_components/molecules/admin-menu";
import { AdminNav } from "@/app/_components/molecules/admin-nav";
import { LocaleToggle } from "@/app/_components/molecules/locale-toggle";
import { OrdersPendingBadge } from "@/app/_components/molecules/orders-pending-badge";
import { SignOutButton } from "@/app/_components/molecules/sign-out-button";
import { ThemeToggle } from "@/app/_components/molecules/theme-toggle";
import type { Dictionary } from "@/content";
import {
  ADMIN_SECTIONS,
  ADMIN_SIGN_IN,
  type AdminSection,
  adminSectionPath,
  changePasswordPath,
} from "@/lib/admin/paths";
import type { Locale } from "@/lib/i18n/config";

/** Each section's icon in the navigation, for the eye only. */
const SECTION_ICONS = {
  categories: Folder,
  filters: Funnel,
  lists: LayoutList,
  pages: Files,
  metrics: ChartColumn,
  orders: ShoppingBag,
  products: Tag,
  promotions: BadgePercent,
  settings: Settings,
  users: Users,
} satisfies Record<AdminSection, LucideIcon>;

export interface AdminShellProps {
  children: ReactNode;
  dictionary: Dictionary["admin"];
  locale: Locale;
  /** Who is signed in (`admin.me`), shown at the foot of the sections. */
  login: { email: string; name: string };
  /** The section the page belongs to, marked in the navigation. */
  section: AdminSection;
}

/**
 * The admin's chrome (FER-013, FER-040): the full logo, the sections with
 * their icons and the orders' count, and the signed-in login with the
 * language, the theme, changing its password (FER-015) and sign-out. From
 * `md` up it is a sidebar the height of the window, beside the page on a
 * grey canvas (`molecules/admin-frame`, with the skip link and the main
 * landmark); on a phone the same content opens as a panel from the menu
 * button in the page's top bar
 * (`molecules/admin-page`). The same list for every login, since every
 * login is an admin (FER-038). Rendered by each page after it has checked
 * the session: the navigation is never the authorization, the page and the
 * procedures are.
 */
function AdminShell({
  children,
  dictionary,
  locale,
  login,
  section,
}: AdminShellProps) {
  const sidebar = (
    <AdminSidebar
      dictionary={dictionary}
      locale={locale}
      login={login}
      section={section}
    />
  );

  return (
    <AdminMenu panel={sidebar}>
      <AdminFrame data-testid="admin-shell" sidebar={sidebar}>
        {children}
      </AdminFrame>
    </AdminMenu>
  );
}

/**
 * What the sidebar and the phone's panel both show: the logo, the sections,
 * then the login and its controls at the foot. In the phone's panel the logo
 * and the foot stay where they are and the sections scroll between them, so
 * sign-out and the language never leave a short screen, however many
 * sections there are (FER-095 brought the tenth). The sections keep two
 * whole rows: on a screen too short even for that (a phone turned sideways)
 * the column scrolls too, and a swipe that ends the sections' own scroll
 * carries on into it, down to sign-out. From `md` up the sidebar's column
 * scrolls as one.
 */
function AdminSidebar({
  dictionary,
  locale,
  login,
  section: current,
}: Omit<AdminShellProps, "children">) {
  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-y-auto"
      data-slot="admin-sidebar"
    >
      {/* The full logo at its minimum size, with a quarter of its height
          clear on every side (docs/brand/brand.md). */}
      <div className="shrink-0 p-6">
        <StoreLogo className="h-24" variant="full" />
      </div>
      {/* Grows to put the login at the foot. On a phone it shrinks to two
          whole rows (28.5: two of 44 px, the gap between them and the box's
          padding) and scrolls on its own; from md up it never shrinks below
          its links, and the column scrolls instead. Never
          `overscroll-contain`: it would hold a swipe at the sections' end,
          with sign-out out of reach below. */}
      <AdminNav
        className="min-h-28.5 flex-1 overflow-y-auto p-3 md:min-h-auto md:overflow-visible"
        items={ADMIN_SECTIONS.map((section) => ({
          // The orders still to pack, wherever in the admin the staff is:
          // the orders screen is where a new one is announced.
          badge:
            section === "orders" ? (
              <OrdersPendingBadge
                className="shrink-0"
                label={dictionary.storeSections[section]}
              />
            ) : undefined,
          current: section === current,
          href: adminSectionPath(section, locale),
          icon: SECTION_ICONS[section],
          label: dictionary.storeSections[section],
        }))}
        label={dictionary.shell.navigation}
      />
      {/* On a phone sign-out sits beside the login, so the menu's pinned
          foot stays short and leaves the sections room on a short screen
          (375 x 720); from md it is a row of its own under the language
          and the theme. The order in the page stays the same at every
          width. */}
      <div
        className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-sidebar-border p-3 md:grid-cols-1"
        data-testid="admin-account"
      >
        <div className="min-w-0 px-3 py-1">
          <p className="sr-only">{dictionary.shell.signedInAs}</p>
          <p className="truncate text-sm font-medium">{login.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {login.email}
          </p>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-2 pl-3 md:col-span-1">
          <LocaleToggle />
          <div className="flex items-center gap-1">
            {/* An icon beside the theme, not a row of its own: the phone's
                menu's pinned foot stays short, leaving the sections room.
                Named like the theme toggle and with no tooltip: a tooltip
                takes the first Escape, which must close the phone's menu.
                Back to this section once the new password is saved
                (FER-015). */}
            <Button asChild size="icon-sm" variant="ghost">
              <Link
                aria-label={dictionary.shell.changePassword}
                data-testid="admin-change-password-link"
                href={changePasswordPath(
                  adminSectionPath(current, locale),
                  locale
                )}
              >
                <KeyRound aria-hidden="true" />
              </Link>
            </Button>
            <ThemeToggle />
          </div>
        </div>
        <SignOutButton
          className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto md:w-full md:justify-start"
          redirectTo={ADMIN_SIGN_IN}
        />
      </div>
    </div>
  );
}

export { AdminShell };
