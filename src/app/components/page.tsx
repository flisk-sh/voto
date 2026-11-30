import { AppShell, Button, HStack, Layout, Text, TopNav, TopNavHeading, TopNavItem, VStack } from "@astryxdesign/core";
import type { ReactNode } from "react";
import { useContext } from "react";
import type { Me } from "../context";
import { DeviceHint } from "./device";
import { LockIcon } from "./icons";

export interface PageProps {
  me: Me | null;
  /** A page-level block (vote lock, ban, locked listing, read-the-page ask) goes in this slot as a Banner, at the top of the page column. */
  banner?: ReactNode;
  /** The link of the page being shown, marked as selected in the top navigation. */
  current?: string;
  children?: ReactNode;
}

const LINKS = [
  { href: "/", label: "Today" },
  { href: "/submit", label: "Submit" },
];

function navLinks(me: Me | null) {
  return [...LINKS, ...(me ? [{ href: "/me/launches", label: "My launches" }] : []), ...(me?.is_moderator ? [{ href: "/mod", label: "Review queue" }] : [])];
}

/** The page frame of every screen, Astryx only: TopNav on desktop, the mobile menu below 640 px (design-system, Platform posture). */
export function Page({ me, banner, current, children }: PageProps) {
  const phone = useContext(DeviceHint);
  const links = navLinks(me);
  const who = me ? (
    <Button label={me.unread_notices > 0 ? `${me.account.display_name} (${me.unread_notices} new)` : me.account.display_name} href="/me/notice" variant="ghost" />
  ) : (
    <Button label="Sign in" href="/sign-in" variant="secondary" />
  );
  return (
    <AppShell
      topNav={
        <TopNav
          label="Main"
          heading={<TopNavHeading logo={<LockIcon />} logoLabel="Voto" heading="voto" headingHref="/" />}
          startContent={links.map((l) => (
            <TopNavItem key={l.href} href={l.href} label={l.label} isSelected={l.href === current} />
          ))}
          endContent={
            <HStack gap={2}>
              {who}
              <Button label="Launch a product" href="/submit" variant="primary" />
            </HStack>
          }
        />
      }
      mobileNav={{
        breakpoint: "sm",
        defaultIsMobile: phone,
        content: (
          <VStack gap={2}>
            {links.map((l) => (
              <TopNavItem key={l.href} href={l.href} label={l.label} isSelected={l.href === current} />
            ))}
            {me ? null : <Button label="Sign in" href="/sign-in" variant="secondary" />}
          </VStack>
        ),
      }}
    >
      <main>
        {banner ? <Layout contentWidth={1120} padding={6} content={banner} /> : null}
        {children}
      </main>
    </AppShell>
  );
}

export function PageNote({ children }: { children: ReactNode }) {
  return <Text color="secondary" size="sm">{children}</Text>;
}
