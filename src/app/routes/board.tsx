import { Badge, Banner, Button, HStack, Layout, Link, SegmentedControl, SegmentedControlItem, Skeleton, Text, Token, useToast, VStack } from "@astryxdesign/core";
import { useEffect, useMemo, useState } from "react";
import { useLoaderData } from "react-router";
import type { PartnerCard } from "../../adapters/ads/client";
import { addDays } from "../../domain/launch/calendar";
import { BallotBox } from "../components/ballot-box";
import { DayClock } from "../components/day-clock";
import { PlusIcon } from "../components/icons";
import { LaunchCard } from "../components/launch-card";
import type { LaunchCardData } from "../components/launch-row";
import { Listed, type ListedProduct } from "../components/listed";
import { Page } from "../components/page";
import { Partner } from "../components/partner";
import { HowRankingWorks } from "../components/rules";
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
  const logos = (v.listed ?? []).flatMap((p) => (p.logo_url ? [p.logo_url] : []));
  return (
    <Page
      me={v.me}
      banner={lockedBanner ?? errorBanner}
      current="/"
      hero={
        <div className="voto-hero">
          <div className="voto-inner voto-hero-grid">
            <div className="voto-hero-text">
              <h1 className="voto-title">Launch your product.<br />Every vote matters.</h1>
              <p className="voto-lead">Get a whole day on the front page. People vote for what they like, and the winners are shown when the day ends.</p>
              <div className="voto-hero-actions">
                <Button label="Launch your product" href="/submit" variant="primary" size="lg" />
                {v.me ? <Token label={`My votes: ${v.voted.length}`} color="orange" /> : <Button label="Sign in to vote" href="/sign-in" variant="secondary" size="lg" />}
              </div>
              {v.board ? <DayClock endsAt={v.board.next_day_starts_at} locked={v.locked} /> : null}
            </div>
            <BallotBox logos={logos} />
          </div>
        </div>
      }
    >
      <Layout
        contentWidth={1120}
        padding={6}
        content={
          <div className="voto-page">
            <VStack gap={5}>
              <HStack gap={4} wrap="wrap" justify="between" vAlign="end">
                <VStack gap={2}>
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <h2 className="voto-h2">Today's launches</h2>
                    {v.locked ? <Badge label="Votes locked" variant="warning" /> : v.board?.launches.length ? <Badge label="Voting is open" variant="success" /> : null}
                  </HStack>
                  <p className="voto-sub">{v.board ? `${formatPtDay(v.board.day)}, Pacific Time.` : null}{v.board?.launches.length ? " The order is shuffled for you and stays the same all day." : null}</p>
                </VStack>
                {yesterday ? (
                  <HStack gap={4} wrap="wrap" vAlign="center">
                    <Link href={yesterday}>See yesterday's results</Link>
                    <SegmentedControl label="Today or past day" value="today" onChange={(x) => x === "past" && window.location.assign(yesterday)}>
                      <SegmentedControlItem value="today" label="Today" />
                      <SegmentedControlItem value="past" label="Past day" />
                    </SegmentedControl>
                  </HStack>
                ) : null}
              </HStack>
              <BoardBody {...v} />
            </VStack>
            {v.listed?.length ? <Listed products={v.listed} deferRows={v.deferRows} /> : null}
            <HowRankingWorks />
            {v.partner ? <Partner card={v.partner} /> : null}
          </div>
        }
      />
    </Page>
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
      <div className="voto-empty">
        <VStack gap={1}>
          <h3 className="voto-name">No launches yet today</h3>
          <p className="voto-line">The next launch day starts at 00:01 Pacific Time. Pick a day for yours now.</p>
        </VStack>
        <Button label="Submit your product" href="/submit" variant="primary" size="lg" />
      </div>
    );
  const board = v.board;
  if (v.deferRows)
    return (
      <VStack gap={2}>
        <VStack gap={3} aria-busy="true">
          <Text color="secondary">Loading today's launches</Text>
          <Skeleton height={280} />
        </VStack>
        <noscript dangerouslySetInnerHTML={{ __html: plainLaunchList(board.launches) }} />
        <HStack gap={1} wrap="wrap">
          <Text color="secondary" size="sm">Next launch day starts</Text>
          <Text color="secondary" size="sm"><PtTime at={board.next_day_starts_at} /></Text>
        </HStack>
      </VStack>
    );
  return (
    <VStack gap={5}>
      <div className="voto-grid">
        {(v.launches ?? board.launches).map((l) => (
          <LaunchCard
            key={l.launch_id}
            launch={l}
            vote={
              <VoteButton
                state={voteState(v, l.launch_id)}
                signInHref={`/sign-in?next=${encodeURIComponent(`/?vote=${l.launch_id}`)}`}
                onVote={() => v.onVote?.(l.launch_id)}
                onTakeBack={() => v.onTakeBack?.(l.launch_id)}
              />
            }
          />
        ))}
        <div className="voto-launch voto-open-place">
          <div className="voto-open" aria-hidden="true"><PlusIcon /></div>
          <div>
            <h3 className="voto-name"><a href="/submit">Your product</a></h3>
            <p className="voto-line">Pick a day and launch it here.</p>
          </div>
        </div>
      </div>
      <p className="voto-meta">Next launch day starts <PtTime at={board.next_day_starts_at} /></p>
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
