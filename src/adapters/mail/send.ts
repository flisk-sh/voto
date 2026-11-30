// Email to Makers for the few important notices (ADR-0012). Failure leaves the in-app notice intact.
import type { FetchFn } from "../fetcher/guarded-fetch";
export type MailKind = "ban" | "rejection" | "price_changed" | "appeal_outcome" | "ops_alert";
const SENDABLE: MailKind[] = ["ban", "rejection", "price_changed", "appeal_outcome", "ops_alert"];
export const DEFAULT_ENDPOINT = "https://api.resend.com/emails"; // swap the provider here; one module (ADR-0012)

export async function sendMail(
  m: { to: string; kind: MailKind; subject: string; body: string },
  deps: { key: string; from: string; endpoint?: string; fetch?: FetchFn },
): Promise<{ sent: boolean }> {
  if (!deps.key || !SENDABLE.includes(m.kind)) return { sent: false };
  try {
    const res = await (deps.fetch ?? fetch)(deps.endpoint ?? DEFAULT_ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${deps.key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: deps.from, to: [m.to], subject: m.subject, text: m.body }),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}
