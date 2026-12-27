import { Badge, Banner, Button, Card, EmptyState, FormLayout, Heading, HStack, Item, Layout, Link, List, StatusDot, Text, TextArea, Timestamp, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import type { Me } from "../context";

export interface NoticeData { id: string; kind: string; subject_id: string | null; body: string; read_at: string | null; created_at: string }
export interface NoticeLoaderData { me: Me; notices: NoticeData[]; banned: boolean; appealOpen: boolean; /** Launches removed after an approved report, each of which can be appealed. */ removed?: { launch_id: string; name: string }[] }
export type NoticeState = "default" | "appeal_sent" | "appeal_open" | "notices" | "empty";

const KIND: Record<string, { label: string; variant: "error" | "warning" | "info" | "success" | "neutral" }> = {
  ban: { label: "Account banned", variant: "error" }, rejection: { label: "Not approved", variant: "warning" }, price_changed: { label: "Price changed", variant: "warning" },
  appeal_outcome: { label: "Appeal", variant: "info" }, report_outcome: { label: "Report", variant: "info" }, claimed: { label: "Claimed", variant: "success" },
};
export const noticeStateOf = (d: Pick<NoticeLoaderData, "banned" | "appealOpen" | "notices">, sent = false): NoticeState => {
  if (!d.banned) return d.notices.length ? "notices" : "empty";
  if (sent) return "appeal_sent";
  return d.appealOpen ? "appeal_open" : "default";
};

export interface NoticeViewProps {
  state: NoticeState;
  me: Me | null;
  notices: NoticeData[];
  appeal?: string;
  onAppealChange?: (v: string) => void;
  onAppeal?: () => void | Promise<void>;
  appealError?: string | null;
  removed?: { launch_id: string; name: string }[];
  onAppealLaunch?: (launchId: string) => void | Promise<void>;
}

/** SCR-14. A banned account sees why and can appeal once; everyone else sees their notices (AC-11b, AC-18, AC-19, AC-24). */
export function NoticeView(v: NoticeViewProps) {
  const ban = v.notices.find((n) => n.kind === "ban");
  const banned = v.state === "default" || v.state === "appeal_sent" || v.state === "appeal_open";
  const banner =
    v.state === "appeal_sent" ? <Banner status="success" title="Your appeal was sent." description="A Moderator will look at it. You will read the outcome here." />
    : v.state === "appeal_open" ? <Banner status="info" title="Your appeal is waiting for a Moderator." description="One appeal at a time. You will read the outcome here." />
    : v.state === "default" ? <Banner status="error" title="Your account is banned." description="You cannot sign in to vote or submit. You can appeal below." />
    : undefined;
  return (
    <Page me={v.me} banner={banner}>
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <Heading level={1}>{banned ? "Your account" : "Notices"}</Heading>
            {banned && ban ? (
              <Card padding={4}>
                <VStack gap={2}>
                  <Heading level={3}>Why</Heading>
                  <Text>{ban.body}</Text>
                </VStack>
              </Card>
            ) : null}
            {v.state === "default" ? (
              <Card padding={4}>
                <FormLayout>
                  <Heading level={3}>Appeal the ban</Heading>
                  <TextArea label="Tell us what happened" value={v.appeal ?? ""} onChange={v.onAppealChange} maxLength={2000} rows={5} isRequired status={v.appealError ? { type: "error", message: v.appealError } : undefined} />
                  <Button label="Send appeal" variant="primary" onClick={v.onAppeal} />
                </FormLayout>
              </Card>
            ) : null}
            {v.removed?.length ? (
              <Card padding={4}>
                <FormLayout>
                  <Heading level={3}>Appeal a removed launch</Heading>
                  <Text color="secondary">A Moderator removed {v.removed.length === 1 ? "this launch" : "these launches"} after a report. If it was a mistake, tell us what happened.</Text>
                  <TextArea label="Tell us what happened" value={v.appeal ?? ""} onChange={v.onAppealChange} maxLength={2000} rows={4} isRequired status={v.appealError ? { type: "error", message: v.appealError } : undefined} />
                  {v.removed.map((r) => <Button key={r.launch_id} label={`Appeal: ${r.name}`} variant="secondary" onClick={() => v.onAppealLaunch?.(r.launch_id)} />)}
                </FormLayout>
              </Card>
            ) : null}
            {v.state === "empty" && !v.removed?.length ? <EmptyState title="No notices" description="Decisions about your launches and reports show up here." /> : null}
            {v.state === "notices" ? (
              <List>
                {v.notices.map((n) => (
                  <Item
                    key={n.id}
                    startContent={
                      <HStack gap={2} vAlign="center">
                        {n.read_at ? null : <StatusDot variant="accent" label="Unread" />}
                        <Badge label={(KIND[n.kind] ?? { label: n.kind }).label} variant={(KIND[n.kind] ?? { variant: "neutral" }).variant as "neutral"} />
                      </HStack>
                    }
                    label={n.body}
                    description={<><Timestamp value={n.created_at} format="date_time" timezoneID="America/Los_Angeles" isTimezoneShown hasTooltip={false} />{n.kind === "price_changed" && n.subject_id ? <> · <Link href={`/submit/form?listing=${n.subject_id}&price=1`}>Update the price</Link></> : null}{n.kind === "rejection" ? <> · <Link href="/me/launches">My launches</Link></> : null}</>}
                  />
                ))}
              </List>
            ) : null}
          </VStack>
        }
      />
    </Page>
  );
}

export default function NoticeRoute() {
  const d = useLoaderData() as NoticeLoaderData;
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <NoticeView
      state={noticeStateOf(d, sent)}
      me={d.me}
      notices={d.notices}
      appeal={note}
      onAppealChange={setNote}
      appealError={error}
      removed={d.removed}
      onAppealLaunch={async (launchId) => {
        if (!note.trim()) return setError("Explain your appeal in a few words.");
        const res = await fetch("/api/v1/me/appeals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ launch_id: launchId, note: note.trim() }) });
        if (res.ok) window.location.reload();
        else setError(res.status === 409 ? "An appeal is already waiting for a Moderator." : "The appeal could not be sent. Please try again.");
      }}
      onAppeal={async () => {
        if (!note.trim()) return setError("Explain your appeal in a few words.");
        const res = await fetch("/api/v1/me/appeals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note: note.trim() }) });
        if (res.ok || res.status === 409) setSent(res.ok);
        else setError("The appeal could not be sent. Please try again.");
      }}
    />
  );
}
