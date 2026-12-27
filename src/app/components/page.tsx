import { AppShell, Avatar, Badge, Button, DropdownMenu, DropdownMenuDivider, DropdownMenuItem, HStack, Layout, MobileNav, Text, TopNav, TopNavHeading, TopNavItem, VStack } from "@astryxdesign/core";
import type { ReactNode } from "react";
import { useContext } from "react";
import type { Me } from "../context";
import { DeviceHint } from "./device";

export interface PageProps {
  me: Me | null;
  /** A page-level block (vote lock, ban, locked listing, read-the-page ask) goes in this slot as a Banner, at the top of the page column. */
  banner?: ReactNode;
  /** The link of the page being shown, marked as selected in the top navigation. */
  current?: string;
  /** A band across the full width of the page, above the page column (the board, a product's page). */
  hero?: ReactNode;
  children?: ReactNode;
}

/** Submitting has its own button ("Launch a product") in the bar and in the phone menu, so it is not a link here too. */
const LINKS = [
  { href: "/", label: "Today" },
  { href: "/guide", label: "Guide" },
];

/** Opens the account picker of login.flisk.si. The person stays signed in until the other sign-in is complete. */
const SWITCH = "/auth/start?switch=1";

function navLinks(me: Me | null) {
  return [...LINKS, ...(me ? [{ href: "/me/launches", label: "My launches" }] : []), ...(me?.is_moderator ? [{ href: "/mod", label: "Review queue" }] : [])];
}

/** Ends the session on the server (the cookie is HttpOnly, so only the server can clear it), then starts over on the board. */
export async function signOut(go: (to: string) => void = (to) => window.location.assign(to)): Promise<void> {
  await fetch("/api/v1/session", { method: "DELETE", credentials: "same-origin" }).catch(() => null);
  go("/");
}

/** The page frame of every screen, Astryx only: TopNav on desktop, the mobile menu below 640 px (design-system, Platform posture). */
export function Page({ me, banner, current, hero, children }: PageProps) {
  const phone = useContext(DeviceHint);
  const links = navLinks(me);
  const who = me ? (
    <HStack gap={2} vAlign="center">
      {/* The shared Flisk bar reads the GitHub login from this element to draw its profile menu (flisk.si assets/bar.js, ACCOUNT)
          and sends data-flisk-as back as ?as= with its Log out, so an old tab signs nobody else out (src/worker.ts). */}
      <span data-flisk-login="" data-account={me.account.id} data-flisk-as={me.account.id} hidden>{me.account.display_name}</span>
      {me.unread_notices > 0 ? <Badge label={`${me.unread_notices} new`} variant="warning" /> : null}
      <DropdownMenu
        button={{ label: me.account.display_name, variant: "ghost", icon: <Avatar src={me.account.avatar_url ?? undefined} name={me.account.display_name} size="sm" /> }}
        alignment="end"
        menuWidth={220}
      >
        <DropdownMenuItem label="Notices" description={me.unread_notices > 0 ? `${me.unread_notices} new` : undefined} href="/me/notice" />
        <DropdownMenuItem label="My launches" href="/me/launches" />
        <DropdownMenuDivider />
        <DropdownMenuItem label="Switch account" href={SWITCH} />
        <DropdownMenuItem label="Sign out" onClick={() => void signOut()} />
      </DropdownMenu>
    </HStack>
  ) : (
    <Button label="Sign in" href="/sign-in" variant="secondary" />
  );
  return (
    <AppShell
      variant="wash"
      topNav={
        <TopNav
          label="Main"
          heading={<TopNavHeading logo={<img src="/icon.svg" width={24} height={24} alt="" loading="lazy" />} logoLabel="Voto" heading="voto" headingHref="/" />}
          startContent={links.map((l) => (
            <TopNavItem key={l.href} href={l.href} label={l.label} isSelected={l.href === current} />
          ))}
          endContent={
            <HStack gap={2}>
              {who}
              {phone ? null : <Button label="Launch a product" href="/submit" variant="primary" />}
            </HStack>
          }
        />
      }
      mobileNav={{
        breakpoint: "sm",
        defaultIsMobile: phone,
        // Wrapped in MobileNav: loose content is drawn in the page flow, under main, instead of inside the drawer (dogfood ISSUE-002).
        content: (
          <MobileNav header="Menu" label="Menu">
          <VStack gap={2}>
            {links.map((l) => (
              <TopNavItem key={l.href} href={l.href} label={l.label} isSelected={l.href === current} />
            ))}
            <Button label="Launch a product" href="/submit" variant="primary" />
            {me ? <Button label="Switch account" href={SWITCH} variant="secondary" /> : null}
            {me ? <Button label="Sign out" variant="secondary" onClick={() => void signOut()} /> : null}
          </VStack>
          </MobileNav>
        ),
      }}
    >
      <main>
        {hero}
        {/* The page inset: Layout's own padding does not apply to a plain content node, so the space around every page lives here. */}
        <VStack gap={5} paddingBlockStart={8} paddingBlockEnd={10} paddingInline={6}>
          {banner ? <Layout contentWidth={1120} content={banner} /> : null}
          {children}
        </VStack>
      </main>
    </AppShell>
  );
}

export function PageNote({ children }: { children: ReactNode }) {
  return <Text color="secondary" size="sm">{children}</Text>;
}
