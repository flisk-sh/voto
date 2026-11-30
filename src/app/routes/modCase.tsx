import { Badge, Banner, Button, Card, CheckboxInput, FieldStatus, Heading, HStack, InfoTip, Layout, Link, MetadataList, MetadataListItem, RadioList, RadioListItem, Table, Text, TextArea, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";
import { formatPt } from "../lib/time";
import type { CaseItem } from "./modQueue";

export interface VoteRow extends Record<string, unknown> { voter_id: string; cast_at: string; provider: string; provider_age_days: number; voto_active_days: number; turnstile_ok: boolean; is_self: boolean; trust: number; reason: string; cluster_id: string | null }
export type VotesView = { kind: "sealed" } | { kind: "expired" } | { kind: "table"; rows: VoteRow[]; /** Cursor of the next page of votes, or null when every vote is shown. */ next?: string | null };
export interface CaseListing { id: string; name: string; tagline: string; website_url: string | null; category: string }
export interface ModCaseLoaderData {
  me: Me;
  denied: boolean;
  c: CaseItem & { decision: string | null; decision_reason: string | null };
  listing: CaseListing | null;
  votes: VotesView | null;
  day: { day: string; state: string } | null;
}

export type ModCaseState = "flagged_submission" | "report" | "appeal" | "relaunch_request" | "ban_review" | "denied";
export type Decision = "approved" | "rejected" | "upheld" | "dismissed";

export interface ModCaseViewProps {
  state: ModCaseState;
  me: Me | null;
  c: ModCaseLoaderData["c"] | null;
  listing: CaseListing | null;
  votes?: VotesView | null;
  day?: { day: string; state: string } | null;
  reason?: string;
  onReasonChange?: (v: string) => void;
  pick?: string;
  onPick?: (v: string) => void;
  evidence?: string;
  onEvidenceChange?: (v: string) => void;
  onDecide?: (d: Decision) => void | Promise<void>;
  onBan?: () => void | Promise<void>;
  onRescore?: () => void | Promise<void>;
  /** Voter ids the Moderator picked for the correction (AC-22). */
  picked?: string[];
  onTogglePick?: (voterId: string) => void;
  /** Load the next page of votes (a launch can have many more than one page: review lap 2, R10). */
  onLoadMore?: () => void | Promise<void>;
  loadingMore?: boolean;
  /** Pick every vote shown that has one of these reasons or none (all shown). */
  onPickAllShown?: () => void;
  /** The note every Visitor reads on the corrected results; separate from the reason only the case's people read (R24). Empty = a fixed default. */
  correctionNote?: string;
  onCorrectionNoteChange?: (v: string) => void;
  rescoreReason?: "automated" | "coordinated";
  onRescoreReasonChange?: (r: "automated" | "coordinated") => void;
  /** Field-level problems from the server, by field name. */
  problems?: Record<string, string>;
  /** Another Moderator decided first. */
  conflict?: boolean;
}

const REASON_TEXT: Record<string, string> = {
  counted: "Counted", self: "Own launch", automated: "Automated", coordinated: "Coordinated group", low_trust: "Low trust",
};

/** The body of the correction call for the votes a Moderator picked. */
export function handPickedCorrection(launchId: string, voterIds: string[], reason: "automated" | "coordinated", note: string) {
  return {
    zeroed: [{ launch_id: launchId, voter_ids: voterIds, reason }],
    correction_note: note.trim() || (reason === "coordinated" ? "Votes a Moderator proved were organized were removed." : "Votes a Moderator proved were automated were removed."),
  };
}

function VotesSection({ votes, picked, onTogglePick, canPick, onLoadMore, loadingMore, onPickAllShown }: { votes: VotesView; picked?: string[]; onTogglePick?: (id: string) => void; canPick?: boolean; onLoadMore?: () => void | Promise<void>; loadingMore?: boolean; onPickAllShown?: () => void }) {
  if (votes.kind === "sealed") return <Banner status="info" title="The day is still sealed." description="Per-vote detail opens to Moderators after the reveal." />;
  if (votes.kind === "expired") return <Banner status="warning" title="Vote detail is kept for 30 days after the launch day." description="This launch is past that, so the detail is gone." />;
  return (
    <VStack gap={2}>
      <HStack gap={1} wrap="wrap"><Heading level={3}>Votes</Heading><InfoTip content="Trust is how much each vote counts, from 0 to 1. Reason is the main reason a vote counted less." label="About trust and reason" /></HStack>
      <Table
        data={votes.rows}
        idKey="voter_id"
        columns={[
          ...(canPick
            ? [{ key: "pick", header: "Zero", renderCell: (r: VoteRow) => <CheckboxInput label={`Select vote ${r.voter_id.slice(0, 8)}`} isLabelHidden value={(picked ?? []).includes(r.voter_id)} onChange={() => onTogglePick?.(r.voter_id)} /> }]
            : []),
          { key: "voter_id", header: "Account", renderCell: (r) => <Text size="sm">{r.voter_id.slice(0, 8)}</Text> },
          { key: "cast_at", header: "Cast", renderCell: (r) => formatPt(r.cast_at) },
          { key: "provider", header: "Login", renderCell: (r) => `${r.provider}, ${r.provider_age_days} days old` },
          { key: "voto_active_days", header: "Active on Voto", renderCell: (r) => `${r.voto_active_days} days` },
          { key: "turnstile_ok", header: "Browser check", renderCell: (r) => (r.turnstile_ok ? "passed" : "failed") },
          { key: "trust", header: "Trust", renderCell: (r) => r.trust.toFixed(2) },
          { key: "reason", header: "Reason", renderCell: (r) => <Badge label={REASON_TEXT[r.reason] ?? r.reason} variant={r.reason === "counted" ? "success" : "warning"} /> },
          { key: "cluster_id", header: "Group", renderCell: (r) => r.cluster_id ?? "none" },
        ]}
      />
      <HStack gap={2} wrap="wrap">
        <Text size="sm" color="secondary">{votes.next ? `Showing ${votes.rows.length} votes, more are waiting.` : `Showing all ${votes.rows.length} votes.`}</Text>
        {votes.next ? <Button label="Show more votes" variant="secondary" isLoading={loadingMore} onClick={() => onLoadMore?.()} /> : null}
        {canPick && votes.rows.length ? <Button label={`Select all ${votes.rows.length} shown`} variant="secondary" onClick={() => onPickAllShown?.()} /> : null}
      </HStack>
    </VStack>
  );
}

export function ModCaseView(v: ModCaseViewProps) {
  if (v.state === "denied" || !v.c)
    return (
      <Page me={v.me}>
        <Layout contentWidth={1120} padding={6} content={<Card padding={4}><VStack gap={3}><Heading level={2}>You do not have access to this page.</Heading><Button label="Back to today" href="/" /></VStack></Card>} />
      </Page>
    );
  const decided = v.conflict || v.c.state === "decided";
  const p = v.problems ?? {};
  const reasonField = (
    <TextArea label="Reason" description="The person is told this." value={v.reason ?? ""} onChange={v.onReasonChange} maxLength={1000} rows={4} isRequired isDisabled={decided} status={p.decision_reason ? { type: "error", message: p.decision_reason } : undefined} />
  );
  const finalDay = v.day?.state === "final";
  const banner = decided ? (
    <Banner status="info" title={v.conflict ? "Another Moderator decided this case first." : `This case was decided: ${v.c.decision ?? "closed"}.`} endContent={<Link href="/mod">Back to the queue</Link>} />
  ) : undefined;
  return (
    <Page me={v.me} banner={banner}>
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <Heading level={1}>Case: {v.state.replace("_", " ")}</Heading>
            <Card padding={4}>
              <VStack gap={2}>
                <MetadataList>
                  {v.listing ? <MetadataListItem label="Listing"><Link href={`/listings/${v.listing.id}`}>{v.listing.name}</Link></MetadataListItem> : null}
                  {v.listing ? <MetadataListItem label="Tagline">{v.listing.tagline}</MetadataListItem> : null}
                  {v.c.report_reason ? <MetadataListItem label="Reported as">{v.c.report_reason.replace("_", " ")}</MetadataListItem> : null}
                  <MetadataListItem label="Opened">{formatPt(v.c.created_at)}</MetadataListItem>
                </MetadataList>
                {v.c.note ? <Text>{v.c.note}</Text> : null}
              </VStack>
            </Card>

            {v.state === "flagged_submission" ? (
              <Card padding={4}><VStack gap={3}>{reasonField}<HStack gap={2} wrap="wrap"><Button label="Approve" variant="primary" isDisabled={decided} onClick={() => v.onDecide?.("approved")} /><Button label="Reject" variant="secondary" isDisabled={decided} onClick={() => v.onDecide?.("rejected")} /></HStack></VStack></Card>
            ) : null}

            {v.state === "report" ? (
              <Card padding={4}>
                <VStack gap={3}>
                  <RadioList label="What do you decide?" value={v.pick ?? ""} onChange={(x) => v.onPick?.(x)} isDisabled={decided}>
                    <RadioListItem value="dismissed" label="Dismiss" description="The report is not right." />
                    <RadioListItem value="approved" label="Fix or remove the listing" description="The reporter is told it was handled." />
                  </RadioList>
                  {reasonField}
                  <Button label="Send decision" variant="primary" isDisabled={decided || !v.pick} onClick={() => v.onDecide?.(v.pick as Decision)} />
                </VStack>
              </Card>
            ) : null}

            {v.state === "appeal" ? (
              <Card padding={4}><VStack gap={3}>{reasonField}<HStack gap={2} wrap="wrap"><Button label="Uphold the appeal" variant="primary" isDisabled={decided} onClick={() => v.onDecide?.("upheld")} /><Button label="Close the appeal" variant="secondary" isDisabled={decided} onClick={() => v.onDecide?.("dismissed")} /></HStack></VStack></Card>
            ) : null}

            {v.state === "relaunch_request" ? (
              <Card padding={4}><VStack gap={3}><Text>Allow a relaunch only after a material change.</Text>{reasonField}<HStack gap={2} wrap="wrap"><Button label="Allow the relaunch" variant="primary" isDisabled={decided} onClick={() => v.onDecide?.("approved")} /><Button label="Refuse" variant="secondary" isDisabled={decided} onClick={() => v.onDecide?.("rejected")} /></HStack></VStack></Card>
            ) : null}

            {v.state === "ban_review" ? (
              <>
                {v.votes ? <VotesSection votes={v.votes} picked={v.picked} onTogglePick={v.onTogglePick} canPick={!finalDay} onLoadMore={v.onLoadMore} loadingMore={v.loadingMore} onPickAllShown={v.onPickAllShown} /> : null}
                <Card padding={4}>
                  <VStack gap={3}>
                    <Heading level={3}>Ban the Maker</Heading>
                    <Text color="secondary">A ban needs recorded evidence that the Maker organized the votes. The launch is removed from its day; other listings stay.</Text>
                    <TextArea label="Evidence" value={v.evidence ?? ""} onChange={v.onEvidenceChange} maxLength={5000} rows={4} isRequired isDisabled={decided} status={p.evidence ? { type: "error", message: p.evidence } : undefined} />
                    {p.evidence ? <FieldStatus type="error" message={p.evidence} /> : null}
                    <Button label="Ban with this evidence" variant="primary" isDisabled={decided || v.votes?.kind !== "table"} onClick={v.onBan} />
                  </VStack>
                </Card>
                <Card padding={4}>
                  <VStack gap={3}>
                    <Heading level={3}>Re-score the day</Heading>
                    {finalDay ? <Banner status="warning" title="The correction window is closed." description="A day is final 3 days after the reveal, so it cannot be re-scored." /> : <Text color="secondary">Tick the votes you have proven are automated or organized. They are set to zero, the ranks are updated and Visitors see that the results were corrected.</Text>}
                    <RadioList label="Why are they set to zero?" value={v.rescoreReason ?? "coordinated"} onChange={(x) => v.onRescoreReasonChange?.(x as "automated" | "coordinated")} isDisabled={finalDay}>
                      <RadioListItem value="coordinated" label="Organized votes" description="A group voted together." />
                      <RadioListItem value="automated" label="Automation" description="A script or bot voted." />
                    </RadioList>
                    <TextArea label="Public note (optional)" description="Everyone who opens the results reads this. Leave it empty for a standard sentence. Do not write names or evidence here." value={v.correctionNote ?? ""} onChange={v.onCorrectionNoteChange} maxLength={500} rows={3} isDisabled={finalDay} status={p.correction_note ? { type: "error", message: p.correction_note } : undefined} />
                    <Text size="sm" color="secondary">{(v.picked ?? []).length} selected</Text>
                    <Button label="Re-score without the selected votes" variant="secondary" isDisabled={finalDay || v.votes?.kind !== "table" || !(v.picked ?? []).length} onClick={v.onRescore} />
                  </VStack>
                </Card>
                <Card padding={4}><VStack gap={3}>{reasonField}<Button label="Dismiss the review" variant="secondary" isDisabled={decided} onClick={() => v.onDecide?.("dismissed")} /></VStack></Card>
              </>
            ) : null}
          </VStack>
        }
      />
    </Page>
  );
}

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { res, json: (await res.json().catch(() => ({}))) as { code?: string; details?: { fields?: Record<string, string> } } };
};

export default function ModCaseRoute() {
  const d = useLoaderData() as ModCaseLoaderData;
  const [reason, setReason] = useState("");
  const [pick, setPick] = useState("");
  const [evidence, setEvidence] = useState("");
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);
  const [day, setDay] = useState(d.day);
  const [picked, setPicked] = useState<string[]>([]);
  const [votes, setVotes] = useState(d.votes);
  const [loadingMore, setLoadingMore] = useState(false);
  const [correctionNote, setCorrectionNote] = useState("");
  const [rescoreReason, setRescoreReason] = useState<"automated" | "coordinated">("coordinated");
  const handle = async (r: { res: Response; json: { code?: string; details?: { fields?: Record<string, string> } } }) => {
    if (r.res.ok) return window.location.assign("/mod");
    if (r.json.code === "case.already_decided") return setConflict(true);
    if (r.json.code === "ban.evidence_required") return setProblems({ evidence: "Write down the evidence that the Maker organized the votes." });
    if (r.json.code === "day.final") return setDay({ day: day?.day ?? "", state: "final" });
    setProblems(r.json.details?.fields ?? {});
  };
  return (
    <ModCaseView
      state={d.denied ? "denied" : (d.c.kind as ModCaseState)}
      me={d.me}
      c={d.c}
      listing={d.listing}
      votes={votes}
      loadingMore={loadingMore}
      onLoadMore={async () => {
        if (votes?.kind !== "table" || !votes.next || !d.c.launch_id) return;
        setLoadingMore(true);
        const res = await fetch(`/api/v1/mod/launches/${d.c.launch_id}/votes?limit=100&after=${encodeURIComponent(votes.next)}`);
        setLoadingMore(false);
        if (!res.ok) return setProblems({ decision_reason: "More votes could not be loaded. Try again." });
        const page = (await res.json()) as { items: VoteRow[]; next_cursor: string | null };
        setVotes({ kind: "table", rows: [...votes.rows, ...page.items], next: page.next_cursor });
      }}
      onPickAllShown={() => votes?.kind === "table" && setPicked([...new Set([...picked, ...votes.rows.map((r) => r.voter_id)])])}
      day={day}
      reason={reason}
      onReasonChange={setReason}
      pick={pick}
      onPick={setPick}
      evidence={evidence}
      onEvidenceChange={setEvidence}
      problems={problems}
      conflict={conflict}
      onDecide={async (decision) => handle(await post(`/api/v1/mod/cases/${d.c.id}/decision`, { decision, decision_reason: reason }))}
      onBan={async () => handle(await post("/api/v1/mod/bans", { case_id: d.c.id, launch_id: d.c.launch_id, evidence }))}
      picked={picked}
      onTogglePick={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
      correctionNote={correctionNote}
      onCorrectionNoteChange={setCorrectionNote}
      rescoreReason={rescoreReason}
      onRescoreReasonChange={setRescoreReason}
      onRescore={async () => {
        if (votes?.kind !== "table" || !d.day || !d.c.launch_id) return;
        if (!picked.length) return setProblems({ correction_note: "Tick the votes to set to zero." });
        await handle(await post(`/api/v1/mod/days/${d.day.day}/corrections`, handPickedCorrection(d.c.launch_id, picked, rescoreReason, correctionNote)));
      }}
    />
  );
}
