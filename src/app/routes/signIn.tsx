import { Banner, Button, Card, Divider, Heading, Layout, Spinner, Text, VStack } from "@astryxdesign/core";
import { useEffect, useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";
import { clearLoginState, exchangeLoginToken, loginStateMatches, providerHref, readLoginToken, returnAddress, startLogin, withoutLoginToken } from "../lib/login-handoff";

export type SignInState = "default" | "redirecting" | "error";
export interface SignInData { me: Me | null; next: string; error: boolean; loginBase: string; returnTo: string; providers?: ("github" | "google")[] }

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

export function SignInView({ state, data, onChoose }: { state: SignInState; data: Pick<SignInData, "loginBase" | "returnTo" | "providers"> & { next?: string }; onChoose?: (provider: "github" | "google") => void }) {
  const providers = data.providers ?? ["github", "google"];
  const words = signInWords(data.next);
  const choose = (provider: "github" | "google") => (onChoose ? (e: { preventDefault?: () => void }) => { e.preventDefault?.(); onChoose(provider); } : undefined);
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
                {state === "error" ? <Banner status="error" title="Sign-in did not finish." description="Try again with GitHub or Google." /> : null}
                {state === "redirecting" ? (
                  <VStack gap={2} hAlign="stretch">
                    <Spinner label="Sending you to the sign-in page" />
                    <Button label="Taking you to sign in" isLoading isDisabled />
                  </VStack>
                ) : (
                  <VStack gap={2} hAlign="stretch">
                    {providers.includes("github") ? <Button label="Continue with GitHub" href={providerHref(data, "github")} onClick={choose("github")} variant="primary" /> : null}
                    {providers.includes("google") ? <Button label="Continue with Google" href={providerHref(data, "google")} onClick={choose("google")} variant="secondary" /> : null}
                  </VStack>
                )}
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
  const [state, setState] = useState<SignInState>(d.error ? "error" : "default");
  useEffect(() => {
    const token = readLoginToken(window.location);
    if (!token) return;
    const mine = loginStateMatches(window.location.search, document.cookie); // this browser pressed a provider button a moment ago (R11)
    window.history.replaceState(null, "", withoutLoginToken(new URL(window.location.href))); // out of the address bar, history and any later Referer
    clearLoginState(document);
    if (!mine) return setState("error"); // a link somebody else made: never trade its token
    setState("redirecting");
    void exchangeLoginToken(token).then((out) => {
      if (out.kind === "ok") window.location.replace(d.next);
      else if (out.kind === "banned") window.location.replace("/me/notice");
      else setState("error");
    });
  }, [d.next]);
  return (
    <SignInView
      state={state}
      data={d}
      onChoose={(provider) => {
        // the address of the button is fixed in the server page; this press adds the one-time state to `return_to` and goes on
        const stateValue = startLogin(document);
        window.location.assign(providerHref({ loginBase: d.loginBase, returnTo: returnAddress(window.location.origin, d.next, stateValue) }, provider));
      }}
    />
  );
}
