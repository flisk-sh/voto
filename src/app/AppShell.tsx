import { AppShell as AstryxShell, Link, Text } from "@astryxdesign/core";
import type { ReactNode } from "react";

export function VotoShell({ children, title }: { children?: ReactNode; title?: string }) {
  return (
    <AstryxShell>
      <header>
        <Link href="/">voto</Link>
        {title ? <Text>{title}</Text> : null}
      </header>
      <main>{children}</main>
    </AstryxShell>
  );
}
