import { Badge, Banner, Button, Card, EmptyState, Grid, Heading, HStack, Layout, Link, SegmentedControl, SegmentedControlItem, Skeleton, Text, Token, useToast, VStack } from "@astryxdesign/core";
import { useEffect, useMemo, useState } from "react";
import { useLoaderData } from "react-router";
import type { PartnerCard } from "../../adapters/ads/client";
import { addDays } from "../../domain/launch/calendar";
import { DayClock } from "../components/day-clock";
import { type LaunchCardData, LaunchRow } from "../components/launch-row";
import { Listed, type ListedProduct } from "../components/listed";
import { Page } from "../components/page";
import { Partner } from "../components/partner";
import { VoteButton, type VoteState } from "../components/vote-button";
import type { Me } from "../context";
import { loadOverlay } from "../lib/session-client";
import { shuffleFor, shuffleSeed } from "../lib/shuffle";
import { formatPtDay, PtTime } from "../lib/time";
import { castVote, takeBackVote, type VoteOutcome } from "../lib/vote-client";
import { applyVoteAnswer } from "../lib/vote-state";

export interface BoardData { day: string; sealed: boolean; vote_lock_at: string; next_day_starts_at: string; launches: LaunchCardData[] }
export interface BoardLoaderData { me: Me | null; board: BoardData | null; voted: string[]; now: number; partner?: PartnerCard | null; listed?: ListedProduct[] }

export type BoardState = "default" | "loading" | "empty" | "error";

export interface BoardViewProps {
  state: BoardState;
  me: Me | null;
  board: BoardData | null;
  voted: string[];
  /** Votes lock at 22:00 PT: true once the lock time has passed. */
  locked: boolean;
  /** The launches in the order to show: the fixed daily order on the server, shuffled in the browser. */
  launches?: LaunchCardData[];
  onVote?: (launchId: string) => void | Promise<void>;
  onTakeBack?: (launchId: string) => void | Promise<void>;
  /** A page-level message for a vote that failed (shown as a Banner, never a Toast). */
  voteError?: string | null;
  /**
   * The server sends a light page: no rows, the launch list travels as data and the browser draws the rows after it takes the page
   * over (review lap 2, R5, user decision ASK 6). Rows rendered on the server cost about 0.4 ms of CPU each, and a cache miss is an
   * ordinary request on a 10 ms budget. Without script the page carries a plain list of the same launches.
   */
  deferRows?: boolean;
  /** One card from the exchange, under the board and never in it (ADR-0015). */
  partner?: PartnerCard | null;
  /** Products Voto listed itself, under the launches and never among them (ADR-0016). */
  listed?: ListedProduct[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** The launches as a plain list of links, for a browser that runs no script (built by hand: no component tree to render). */
export function plainLaunchList(launches: LaunchCardData[]): string {
  return `<ul>${launches.map((l) => `<li><a href="/listings/${esc(l.listing_id)}">${esc(l.name)}</a>: ${esc(l.tagline)} (${esc(l.price_summary)}; ${esc(l.category)}; ${l.platforms.map(esc).join(", ")})</li>`).join("")}</ul><p><a href="/sign-in">Sign in</a> with script on to vote.</p>`;
}

function voteState(v: BoardViewProps, id: string): VoteState {
  if (!v.me) return "signed_out";
  if (v.locked) return "locked";
  return v.voted.includes(id) ? "voted" : "vote";
}

export function BoardView(v: BoardViewProps) {
  const lockedBanner = v.locked ? <Banner status="warning" title="Votes for today locked at 22:00 Pacific Time." description="Results open after the day ends at 24:00 PT." /> : undefined;
  const errorBanner = v.voteError ? <Banner status="error" title={v.voteError} /> : undefined;
  const yesterday = v.board ? `/days/${addDays(v.board.day, -1)}` : null;
  return (
    <Page me={v.me} banner={lockedBanner ?? errorBanner} current="/">
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={6}>
            <div className="voto-hero">
              <div className="voto-hero-grid">
                <VStack gap={4}>
                  <VStack gap={2}>
                    <HStack gap={3} vAlign="center" wrap="wrap">
                      <Heading level={1} type="display-3">Today's launches</Heading>
                      <Badge label={v.locked ? "Votes locked" : "Sealed"} variant={v.locked ? "warning" : "info"} />
                    </HStack>
                    <Text color="secondary">{v.board ? `${formatPtDay(v.board.day)} (Pacific Time). Votes are sealed until the day ends.` : "Votes are sealed until the day ends."}</Text>
                  </VStack>
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <Button label="Launch your product" href="/submit" variant="primary" />
                    {v.me ? <Token label={`My votes: ${v.voted.length}`} color="orange" /> : <span className="voto-wide"><Button label="Sign in to vote" href="/sign-in" variant="secondary" /></span>}
                  </HStack>
                </VStack>
                {v.board ? <DayClock endsAt={v.board.next_day_starts_at} locked={v.locked} /> : null}
              </div>
            </div>
            {yesterday ? (
              <HStack gap={4} wrap="wrap" justify="between" vAlign="center">
                <SegmentedControl label="Today or past day" value="today" onChange={(x) => x === "past" && window.location.assign(yesterday)}>
                  <SegmentedControlItem value="today" label="Today" />
                  <SegmentedControlItem value="past" label="Past day" />
                </SegmentedControl>
                <Link href={yesterday}>See yesterday's results</Link>
              </HStack>
            ) : null}
            <VStack gap={3}>
              <BoardBody {...v} />
              {v.board?.launches.length ? <Text color="secondary" size="sm">Shown in an order shuffled for you. It stays the same all day.</Text> : null}
            </VStack>
            {v.listed?.length ? <Listed products={v.listed} deferRows={v.deferRows} /> : null}
            <HowRankingWorks />
            {v.partner ? <Partner card={v.partner} /> : null}
          </VStack>
        }
      />
    </Page>
  );
}

const RULES = [
  { title: "Sealed all day.", text: "Nobody sees counts or ranks until the day ends, makers included." },
  { title: "Your own order.", text: "Everyone gets a different shuffle, so no slot is worth buying." },
  { title: "Opened at the end.", text: "After the day ends, results open with every vote counted by how much it can be trusted." },
];
function HowRankingWorks() {
  return (
    <VStack gap={3}>
      <Heading level={2}>How ranking works</Heading>
      <Grid columns={{ minWidth: 240, max: 3 }} gap={3}>
        {RULES.map((r, i) => (
          <Card key={r.title} padding={5}>
            <VStack gap={2}>
              <HStack><Token label={`${i + 1}`} color="orange" /></HStack>
              <Heading level={3}>{r.title}</Heading>
              <Text color="secondary">{r.text}</Text>
            </VStack>
          </Card>
        ))}
      </Grid>
    </VStack>
  );
}

function BoardBody(v: BoardViewProps) {
  if (v.state === "loading")
    return (
      <VStack gap={3} aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={72} index={i} />
        ))}
      </VStack>
    );
  if (v.state === "error" || !v.board)
    return (
      <VStack gap={3}>
        <Banner status="error" title="The board could not be loaded." description="Please try again in a moment." />
        <Button label="Try again" href="/" />
      </VStack>
    );
  if (v.state === "empty" || v.board.launches.length === 0)
    return (
      <Card padding={6}>
        <EmptyState
          title="No launches yet today"
          description="The next launch day starts at 00:01 Pacific Time. Come back then to see what launches."
          actions={<Button label="Submit your product" href="/submit" variant="secondary" />}
          isCompact
        />
      </Card>
    );
  const board = v.board;
  if (v.deferRows)
    return (
      <VStack gap={2}>
        <VStack gap={3} aria-busy="true">
          <Text color="secondary">Loading today's launches</Text>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={72} index={i} />
          ))}
        </VStack>
        <noscript dangerouslySetInnerHTML={{ __html: plainLaunchList(board.launches) }} />
        <HStack gap={1} wrap="wrap">
          <Text color="secondary" size="sm">Next launch day starts</Text>
          <Text color="secondary" size="sm"><PtTime at={board.next_day_starts_at} /></Text>
        </HStack>
      </VStack>
    );
  return (
    <VStack gap={2}>
      <VStack gap={3}>
        {(v.launches ?? board.launches).map((l) => (
          <LaunchRow
            key={l.launch_id}
            launch={l}
            trailing={
              <VoteButton
                state={voteState(v, l.launch_id)}
                signInHref={`/sign-in?next=${encodeURIComponent(`/?vote=${l.launch_id}`)}`}
                onVote={() => v.onVote?.(l.launch_id)}
                onTakeBack={() => v.onTakeBack?.(l.launch_id)}
              />
            }
          />
        ))}
      </VStack>
      <HStack gap={1} wrap="wrap">
        <Text color="secondary" size="sm">Next launch day starts</Text>
        <Text color="secondary" size="sm"><PtTime at={board.next_day_starts_at} /></Text>
      </HStack>
    </VStack>
  );
}

const PERSON_KEY = "voto-person";
function personId(me: Me | null): string {
  if (me) return me.account.id;
  try {
    let id = window.localStorage.getItem(PERSON_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem(PERSON_KEY, id);
    }
    return id;
  } catch {
    return "visitor";
  }
}

/** The route component: the server renders one page for everybody; in the browser it shuffles the order for this person (AC-01) and adds their own name and votes. */
const boardStateOf = (board: { launches: unknown[] } | null | undefined): "default" | "empty" | "error" => {
  if (!board) return "error";
  return board.launches.length ? "default" : "empty";
};
/** The day's own shuffle once the browser has its seed; the server order until then. */
const shownOrder = <T,>(launches: T[], seed: string | null | undefined): T[] => (seed ? shuffleFor(seed, launches) : launches);

export default function BoardRoute() {
  const data = useLoaderData() as BoardLoaderData;
  const toast = useToast();
  const [me, setMe] = useState<Me | null>(data.me);
  const [voted, setVoted] = useState(data.voted);
  const [locked, setLocked] = useState(data.board ? data.now >= Date.parse(data.board.vote_lock_at) : false);
  const [error, setError] = useState<string | null>(null);
  const [seed, setSeed] = useState<string | null>(null);
  const [ready, setReady] = useState(false); // false on the server and on the first browser render, so the two match
  useEffect(() => setReady(true), []);
  const day = data.board?.day ?? "";
  useEffect(() => {
    if (data.board) setLocked(Date.now() >= Date.parse(data.board.vote_lock_at));
    let live = true;
    void loadOverlay(day).then(async (o) => {
      if (!live) return;
      setMe(o.me);
      setVoted(o.voted);
      setSeed(shuffleSeed(personId(o.me), day));
      // back from sign-in with a vote the person had chosen: finish it (AC-06)
      const want = new URLSearchParams(window.location.search).get("vote");
      if (want && o.me && data.board?.launches.some((l) => l.launch_id === want)) {
        window.history.replaceState(null, "", "/");
        if (!o.voted.includes(want)) apply(want, await castVote(want), true);
      }
    });
    return () => {
      live = false;
    };
  }, [day]);
  const launches = useMemo(() => shownOrder(data.board?.launches ?? [], seed), [data.board, seed]);

  function apply(id: string, out: VoteOutcome, on: boolean) {
    const next = applyVoteAnswer({ voted, locked, error }, id, out, on);
    setVoted((v) => applyVoteAnswer({ voted: v, locked, error }, id, out, on).view.voted); // the list as it is now, not as it was when the call began
    setLocked(next.view.locked);
    setError(next.view.error);
    if (next.effect.kind === "toast") toast({ body: next.effect.body });
    else if (next.effect.kind === "go") window.location.assign(next.effect.to);
  }
  return (
    <BoardView
      state={boardStateOf(data.board)}
      me={me}
      board={data.board}
      voted={voted}
      locked={locked}
      launches={launches}
      deferRows={!ready}
      partner={data.partner}
      listed={data.listed}
      voteError={error}
      onVote={async (id) => apply(id, await castVote(id), true)}
      onTakeBack={async (id) => apply(id, await takeBackVote(id), false)}
    />
  );
}
