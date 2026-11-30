// Today's Worker requests and D1 rows read, for the owner alerts (sad section 7). Needs an OPTIONAL read-only Cloudflare analytics
// token, which is a secret the owner creates at deploy time (review ASK 1); without it there is no source and the owner is told the
// alerts are off. The query shape follows Cloudflare's GraphQL Analytics docs; it has not been run against the live API.
export interface Usage { requests: number | null; d1_reads: number | null }

const QUERY = `query Usage($account: String!, $from: Time!, $to: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    workersInvocationsAdaptive(limit: 1, filter: { datetime_geq: $from, datetime_leq: $to }) { sum { requests } }
    d1AnalyticsAdaptiveGroups(limit: 1, filter: { datetime_geq: $from, datetime_leq: $to }) { sum { rowsRead } }
  } }
}`;

/** The start of the UTC day: the free plan counts requests per UTC day. */
const utcDayStart = (now: number) => `${new Date(now).toISOString().slice(0, 10)}T00:00:00Z`;

/** The usage query broke: a refused token, an error answer or an answer without the numbers. The caller tells the owner (review lap 2, R29). */
export class UsageQueryError extends Error {}

export async function cloudflareUsage(o: { token: string; accountId: string; now: number; f?: typeof fetch }): Promise<Usage> {
  let res: Response;
  try {
    res = await (o.f ?? fetch)("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { authorization: `Bearer ${o.token}`, "content-type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { account: o.accountId, from: utcDayStart(o.now), to: new Date(o.now).toISOString() } }),
    });
  } catch {
    throw new UsageQueryError("the request to Cloudflare did not go through");
  }
  if (!res.ok) throw new UsageQueryError(`Cloudflare answered ${res.status}`);
  let body: any;
  try {
    body = await res.json();
  } catch {
    throw new UsageQueryError("Cloudflare's answer was not JSON");
  }
  if (Array.isArray(body?.errors) && body.errors.length) throw new UsageQueryError(`Cloudflare reported: ${String(body.errors[0]?.message ?? "an error").slice(0, 200)}`);
  const acct = body?.data?.viewer?.accounts?.[0];
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  const usage = { requests: num(acct?.workersInvocationsAdaptive?.[0]?.sum?.requests), d1_reads: num(acct?.d1AnalyticsAdaptiveGroups?.[0]?.sum?.rowsRead) };
  // an account with no traffic yet answers empty lists; an answer with no account at all is a wrong account id or token
  if (!acct) throw new UsageQueryError("Cloudflare's answer had no account (check CF_ACCOUNT_ID and the token's access)");
  return usage;
}

/** A usage source when both the token and the account id are set; otherwise none (the owner is told the alerts are off). */
export function usageSource(env: { CF_ANALYTICS_TOKEN?: string; CF_ACCOUNT_ID?: string }, now: () => number = Date.now): (() => Promise<Usage>) | undefined {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) return undefined;
  const { CF_ANALYTICS_TOKEN: token, CF_ACCOUNT_ID: accountId } = env;
  return () => cloudflareUsage({ token, accountId, now: now() });
}
