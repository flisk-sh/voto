import type { Deps } from "../app/deps";

export type NoticeKind = "ban" | "rejection" | "appeal_outcome" | "report_outcome" | "price_changed";
type Kind = NoticeKind;

/** An in-app notice always; an email for the few important kinds. A failed email leaves `emailed_at` empty (ADR-0012). */
export async function notify(deps: Deps, to: { id: string; email: string | null }, kind: Kind, subjectId: string | null, body: string, subject = "Voto"): Promise<void> {
  const now = deps.now();
  const notice = await deps.repos.notices.add({ account_id: to.id, kind, subject_id: subjectId, body }, now);
  if (kind === "report_outcome" || !to.email) return;
  const res = await deps.sendMail({ to: to.email, kind, subject, body });
  if (res.sent) await deps.repos.notices.markEmailed(notice.id, now);
}
