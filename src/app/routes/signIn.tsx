import { Banner, Button, Card, Divider, Heading, Layout, Text, VStack } from "@astryxdesign/core";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";

export type SignInState = "default" | "error";
export interface SignInData { me: Me | null; next: string; error: boolean }

/** Where the sign-in button goes: this Worker's /auth/start, which sends the person to login.flisk.si and remembers where to come back to. */
export const startHref = (next: string | undefined) => `/auth/start?next=${encodeURIComponent(safeNext(next ?? "/"))}`;

/**
 * Only a path on this site is a safe place to come back to. Browsers read a backslash or a tab as part of a path separator, so
 * "/\\evil.example" and "/%09/evil.example" leave the site; anything with control characters, backslashes or a doubled slash
 * (also once decoded) is refused.
 */
export function safeNext(raw: string | null): string {
  if (!raw || raw.length > 2048 || !raw.startsWith("/") || !plainPath(raw)) return "/";
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return "/";
  }
  if (/^\/[\\/]/.test(decoded) || !plainPath(decoded.split(/[?#]/)[0] ?? "")) return "/";
  try {
    return new URL(raw, "https://voto.invalid").origin === "https://voto.invalid" ? raw : "/";
  } catch {
    return "/";
  }
}

/** No backslash, space or control character (code under 33, or DEL) anywhere in the text. */
function plainPath(text: string): boolean {
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (ch === "\\" || code <= 32 || code === 127) return false;
  }
  return true;
}


/** What the card asks for, from where the person was going: launching a product, their own pages, or (the default) voting. */
export function signInWords(next: string | undefined): { title: string; text: string } {
  const path = (next ?? "/").split(/[?#]/)[0] ?? "/";
  if (path.startsWith("/submit")) return { title: "Sign in to launch your product", text: "Launching is free. No password to remember." };
  if (path.startsWith("/me") || path.startsWith("/mod") || path.startsWith("/claim")) return { title: "Sign in to continue", text: "No password to remember." };
  return { title: "Sign in to vote", text: "One account, one vote a day. No password to remember." };
}

export function SignInView({ state, data }: { state: SignInState; data: { next?: string } }) {
  const words = signInWords(data.next);
  return (
    <Page me={null}>
      <Layout
        contentWidth={460}
        padding={6}
        content={
          <VStack gap={4} hAlign="center" paddingBlock={10}>
            <Card padding={8} width="100%">
              <VStack gap={4} hAlign="stretch">
                <VStack gap={1} hAlign="center">
                  <Heading level={1} justify="center">{words.title}</Heading>
                  <Text color="secondary" size="sm" justify="center">{words.text}</Text>
                </VStack>
                {state === "error" ? <Banner status="error" title="Sign-in did not finish." description="Try again with GitHub." /> : null}
                <VStack gap={2} hAlign="stretch">
                  <Button label="Continue with GitHub" href={startHref(data.next)} variant="primary" />
                </VStack>
                <Divider />
                <Text color="secondary" size="sm" justify="center">You come back to what you were doing.</Text>
              </VStack>
            </Card>
          </VStack>
        }
      />
    </Page>
  );
}

export default function SignInRoute() {
  const d = useLoaderData() as SignInData;
  return <SignInView state={d.error ? "error" : "default"} data={d} />;
}
