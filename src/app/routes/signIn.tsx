import { Banner, Button, Card, Heading, Spinner, Text, VStack } from "@astryxdesign/core";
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


export function SignInView({ state, data, onChoose }: { state: SignInState; data: Pick<SignInData, "loginBase" | "returnTo" | "providers">; onChoose?: (provider: "github" | "google") => void }) {
  return (
    <Page me={null}>
      <VStack gap={4}>
        <Card padding={6} maxWidth={420}>
          <VStack gap={3}>
            <Heading level={1}>Sign in to vote</Heading>
            {state === "error" ? <Banner status="error" title="Sign-in did not finish." description="Try again with GitHub or Google." /> : null}
            {state === "redirecting" ? (
              <VStack gap={2}>
                <Spinner label="Sending you to the sign-in page" />
                <Button label="Taking you to sign in" isLoading isDisabled />
              </VStack>
            ) : (
              <VStack gap={2}>
                {(data.providers ?? ["github", "google"]).includes("github") ? <Button label="Continue with GitHub" href={providerHref(data, "github")} onClick={onChoose ? (e: { preventDefault?: () => void }) => { e.preventDefault?.(); onChoose("github"); } : undefined} variant="primary" /> : null}
                {(data.providers ?? ["github", "google"]).includes("google") ? <Button label="Continue with Google" href={providerHref(data, "google")} onClick={onChoose ? (e: { preventDefault?: () => void }) => { e.preventDefault?.(); onChoose("google"); } : undefined} /> : null}
              </VStack>
            )}
            <Text color="secondary">You come back to what you were doing.</Text>
          </VStack>
        </Card>
      </VStack>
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
