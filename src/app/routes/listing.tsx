import { Avatar, Badge, Banner, Button, Card, EmptyState, HStack, InfoTip, Item, Layout, Link, MetadataList, MetadataListItem, Skeleton, Text, Timestamp, useToast, VStack } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { tintOf } from "../../../theme/brand-css";
import { liveAt } from "../../domain/launch/calendar";
import { type ListedProduct, ListedRow } from "../components/listed";
import { Page } from "../components/page";
import { ProductLogo } from "../components/product-logo";
import { VoteButton, type VoteState } from "../components/vote-button";
import type { Me } from "../context";
import { cssUrl } from "../lib/css-url";
import { labelOf } from "../lib/labels";
import { formatPtDay } from "../lib/time";
import { castVote, takeBackVote } from "../lib/vote-client";

export interface Plan { name: string; amount_minor: number; currency: string; billing_period: "once" | "month" | "year" }
const planLine = (p: Plan) => `${p.amount_minor % 100 === 0 ? p.amount_minor / 100 : (p.amount_minor / 100).toFixed(2)} ${p.currency}${p.billing_period === "once" ? "" : ` a ${p.billing_period}`}`;

export interface ListingData {
  id: string; maker_id: string | null; origin: string; name: string; tagline: string; website_url: string | null; app_store_url: string | null; logo_url: string | null;
  category: string; kind: string; platforms: string[]; picture_url?: string | null; description?: string | null; pricing_model: string; free_trial_days: number | null; refunds: string | null; pricing_url: string | null;
  plans: Plan[] | null;
  offer: { text: string; ends_on: string } | null;
  source_repo: string | null; stars_frozen: number | null;
  price_check: { status: string; last_checked_at: string | null; changed_on: string | null; found: Plan[] | null };
}
export interface MentionData { id: string; source: string; author?: string | null; title?: string | null; url: string; posted_at: string }
export interface ListingLaunch { id: string; day: string; state: string }
export interface ListingLoaderData {
  me: Me | null;
  maker?: { name: string; avatar_url: string | null } | null;
  /** Listed products of the same category. */
  similar?: ListedProduct[];
  listing: ListingData | null;
  mentions: MentionData[];
  launch: ListingLaunch | null;
  voted: boolean;
  /** Set once the day is revealed. */
  result: { rank: number; score: number } | null;
  now: number;
  lockAt: string | null;
}

export type ListingState = "default" | "voted" | "already_voted" | "locked" | "revealed" | "unclaimed" | "loading" | "not_found";

export interface ListingViewProps extends Omit<ListingLoaderData, "now" | "lockAt"> {
  state: ListingState;
  onVote?: () => void | Promise<void>;
  onTakeBack?: () => void | Promise<void>;
  /** The launch waits for its day: say when the vote opens, because Makers share this page before it. */
  opensSoon?: boolean;
  /** A page-level problem from a vote attempt (Banner, never a Toast). */
  voteError?: string | null;
}

/** The host of a link, so a person sees where it really goes (injection abuse case). */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
const safeHref = (url: string | null): string | undefined => (url && /^https?:\/\//i.test(url) ? url : undefined);

/** "owner/name" for a repo link on a code host, else the address as it is. */
export function repoLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
    return path.split("/").length >= 2 ? path.split("/").slice(0, 2).join("/") : u.hostname;
  } catch {
    return url;
  }
}

function RealLink({ url, label }: { url: string; label?: string }) {
  const href = safeHref(url);
  return href ? (
    <Link href={href} rel="noopener noreferrer nofollow ugc">
      {label && label !== hostOf(url) ? `${label} (${hostOf(url)})` : hostOf(url)}
    </Link>
  ) : (
    <Text>{url}</Text>
  );
}

function PriceFacts({ l }: { l: ListingData }) {
  const pc = l.price_check;
  return (
    <MetadataList>
      <MetadataListItem label="Pricing">{l.maker_id === null && l.pricing_model === "quote" ? "Not checked yet" : labelOf(l.pricing_model)}</MetadataListItem>
      {l.plans?.map((p) => (
        <MetadataListItem key={p.name} label={p.name}>
          {planLine(p)}
        </MetadataListItem>
      ))}
      {l.free_trial_days ? <MetadataListItem label="Free trial">{l.free_trial_days} days</MetadataListItem> : null}
      {l.refunds ? <MetadataListItem label="Refunds">{l.refunds}</MetadataListItem> : null}
      {l.offer ? (
        <MetadataListItem label="Launch offer">
          {l.offer.text} (until <Timestamp value={l.offer.ends_on} format="date" />)
        </MetadataListItem>
      ) : null}
      {pc.status === "changed" ? (
        <MetadataListItem label="Price check">
          <HStack gap={2} wrap="wrap">
            <Badge label="Price changed" variant="warning" />
            <Text>
              Found {pc.found?.length ? pc.found.map((f) => `${f.name} ${planLine(f)}`).join(", ") : "a different price"}
              {pc.changed_on ? <>, changed <Timestamp value={pc.changed_on} format="date" /></> : null}
              {pc.last_checked_at ? <>, last checked <Timestamp value={pc.last_checked_at} format="date" /></> : null}
            </Text>
          </HStack>
        </MetadataListItem>
      ) : pc.status === "not_checked" ? (
        <MetadataListItem label="Price check">
          <HStack gap={2} wrap="wrap">
            <Badge label="Not checked" variant="neutral" />
            <InfoTip content="Voto could not read the pricing page twice in a row, so the price may be out of date." label="Why is the price not checked" />
          </HStack>
        </MetadataListItem>
      ) : pc.last_checked_at ? (
        <MetadataListItem label="Price check">
          Checked <Timestamp value={pc.last_checked_at} format="date" />
        </MetadataListItem>
      ) : null}
    </MetadataList>
  );
}

function Mentions({ items }: { items: MentionData[] }) {
  if (!items.length) return <p className="voto-sub">No outside mentions yet. Posts on other sites that name this product will show here. They never change a launch's place.</p>;
  return (
    <VStack gap={2}>
      {items.map((m) => (
        <Item
          key={m.id}
          density="compact"
          startContent={<Avatar name={m.author ?? m.source} size="sm" tooltip={false} />}
          label={<RealLink url={m.url} label={m.title ?? m.source} />}
          description={
            <Text color="secondary" size="sm">
              {m.source}
              {m.author ? ` · ${m.author}` : ""} · <Timestamp value={m.posted_at} format="date" />
            </Text>
          }
        />
      ))}
    </VStack>
  );
}

function Similar({ products, category }: { products: ListedProduct[]; category: string }) {
  return (
    <VStack gap={3}>
      <h2 className="voto-h2">{category === "other" ? "More products" : `More in ${labelOf(category)}`}</h2>
      <div className="voto-rows">
        {products.map((p) => <ListedRow key={p.id} product={p} />)}
      </div>
    </VStack>
  );
}

/** The picture and the description beside the facts; a listing with neither shows the facts alone, side by side. */
function ProductFacts({ l, maker }: { l: ListingData; maker: ListingLoaderData["maker"] }) {
  const facts = (
    <>
              {maker ? (
                <div className="voto-fact">
                  <h2 className="voto-name">Made by</h2>
                  <HStack gap={3} vAlign="center">
                    <Avatar src={maker.avatar_url ?? undefined} name={maker.name} size={48} tooltip={false} />
                    <Text weight="semibold">{maker.name}</Text>
                  </HStack>
                </div>
              ) : null}
              <div className="voto-fact">
                <h2 className="voto-name">Links</h2>
                <MetadataList>
                  {l.website_url ? <MetadataListItem label="Website"><RealLink url={l.website_url} /></MetadataListItem> : null}
                  {l.app_store_url ? <MetadataListItem label="App Store"><RealLink url={l.app_store_url} /></MetadataListItem> : null}
                  {l.pricing_url ? <MetadataListItem label="Pricing page"><RealLink url={l.pricing_url} /></MetadataListItem> : null}
                  {l.source_repo ? <MetadataListItem label="Source repo"><RealLink url={l.source_repo} label={repoLabel(l.source_repo)} /></MetadataListItem> : null}
                  {l.source_repo && l.stars_frozen !== null ? <MetadataListItem label="Ranker stars"><Text>{l.stars_frozen} at 00:01 PT on the launch day</Text></MetadataListItem> : null}
                </MetadataList>
              </div>
              <div className="voto-fact">
                <h2 className="voto-name">Price</h2>
                <PriceFacts l={l} />
              </div>
    </>
  );
  if (!l.picture_url && !l.description) return <div className="voto-facts">{facts}</div>;
  return (
    <div className="voto-story">
      <VStack gap={6}>
        {l.picture_url ? <div className="voto-picture" role="img" aria-label={`Picture of ${l.name}`} data-tint={tintOf(l.name)} style={{ backgroundImage: cssUrl(l.picture_url) }} /> : null}
        {l.description ? (
          <VStack gap={2}>
            <h2 className="voto-h2">What it does</h2>
            <p className="voto-about">{l.description}</p>
          </VStack>
        ) : null}
      </VStack>
      <aside className="voto-side">{facts}</aside>
    </div>
  );
}

function voteStateOf(v: ListingViewProps): VoteState {
  if (!v.me) return "signed_out";
  if (v.state === "locked" || v.state === "revealed") return "locked";
  return v.voted ? "voted" : "vote";
}

function listingBanner(v: ListingViewProps, listingId: string, unclaimed: boolean) {
  if (v.voteError) return <Banner status="error" title={v.voteError} />;
  if (unclaimed)
    return <Banner status="info" title="Nobody has claimed this listing yet." description="It can be read but it does not launch and takes no votes until its owner proves they run the website." endContent={<Button label="Claim this listing" href={`/claim/${listingId}`} />} />;
  if (v.opensSoon && v.launch) return <Banner status="info" title={`Voting opens on ${formatPtDay(v.launch.day)} at 00:01 Pacific Time.`} description="Come back that day to vote for this launch." />;
  if (v.state === "locked") return <Banner status="warning" title="Votes for today locked at 22:00 Pacific Time." description="Results open after the day ends at 24:00 PT." />;
  if (v.state === "already_voted") return <Banner status="info" title="You already voted for this launch." description="Your vote is sealed. You can take it back until 22:00 PT." />;
  if (v.state === "voted") return <Banner status="info" title="Vote sealed." description="Your vote opens with all others after the day ends." />;
  return undefined;
}

export function ListingView(v: ListingViewProps) {
  const l = v.listing;
  if (v.state === "loading")
    return (
      <Page me={v.me}>
        <Layout contentWidth={1120} padding={6} content={<VStack gap={3}><Skeleton height={32} width={240} /><Skeleton height={120} /><Skeleton height={120} /></VStack>} />
      </Page>
    );
  if (v.state === "not_found" || !l)
    return (
      <Page me={v.me}>
        <Layout contentWidth={1120} padding={6} content={<EmptyState title="We could not find this listing" description="It may have been removed or the link is wrong." actions={<Button label="Back to today" href="/" />} />} />
      </Page>
    );
  const unclaimed = v.state === "unclaimed" || l.maker_id === null;
  const reportPath = v.launch ? `/listings/${l.id}/report?launch=${v.launch.id}` : `/listings/${l.id}/report`; // with the launch, organized votes can be reported (AC-24)
  const banner = listingBanner(v, l.id, unclaimed);
  const site = l.website_url ? safeHref(l.website_url) : null;
  return (
    <Page
      me={v.me}
      banner={banner}
      hero={
        <div className="voto-product voto-cover-band" data-tint={tintOf(l.name)}>
          <div className="voto-inner voto-product-grid">
            <span className="voto-product-logo"><ProductLogo src={l.logo_url} name={l.name} size={128} /></span>
            <div className="voto-product-text">
              <h1 className="voto-title">{l.name}</h1>
              {l.tagline ? <p className="voto-lead">{l.tagline}</p> : null}
              <p className="voto-line">{[v.launch ? `Launch day ${formatPtDay(v.launch.day)}` : "", labelOf(l.category), l.platforms.map(labelOf).join(", ")].filter(Boolean).join(" · ")}</p>
              <div className="voto-hero-actions">
                {!unclaimed && v.launch?.state === "live" && v.state !== "revealed" ? (
                  <VoteButton state={voteStateOf(v)} signInHref={`/sign-in?next=${encodeURIComponent(`/listings/${l.id}`)}`} onVote={v.onVote} onTakeBack={v.onTakeBack} size="lg" />
                ) : null}
                {site ? <Button label="Visit website" variant="secondary" size="lg" href={site} rel="noopener noreferrer nofollow ugc" /> : null}
                <Button label="Report" variant="ghost" size="lg" href={v.me ? reportPath : `/sign-in?next=${encodeURIComponent(reportPath)}`} />
              </div>
            </div>
          </div>
        </div>
      }
    >
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={8}>
            {v.state === "revealed" && v.result ? (
              <Card padding={4} variant="muted">
                <HStack gap={3} wrap="wrap" vAlign="center">
                  <Badge label={`Rank ${v.result.rank}`} variant="info" />
                  <Text weight="semibold" hasTabularNumbers>Score {v.result.score}</Text>
                </HStack>
              </Card>
            ) : null}
            <ProductFacts l={l} maker={v.maker} />
            {v.similar?.length ? <Similar products={v.similar} category={l.category} /> : null}
            <VStack gap={3}>
              <h2 className="voto-h2">Mentions elsewhere</h2>
              <Mentions items={v.mentions} />
            </VStack>
          </VStack>
        }
      />
    </Page>
  );
}

export function stateOf(d: ListingLoaderData, voteJustCast: boolean, already: boolean): ListingState {
  if (!d.listing) return "not_found";
  if (d.listing.maker_id === null) return "unclaimed";
  if (d.result) return "revealed";
  if (d.lockAt && d.now >= Date.parse(d.lockAt)) return "locked";
  if (already) return "already_voted";
  return d.voted || voteJustCast ? "voted" : "default";
}

export default function ListingRoute() {
  const data = useLoaderData() as ListingLoaderData;
  const toast = useToast();
  const [voted, setVoted] = useState(data.voted);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [already, setAlready] = useState(false);
  const launchId = data.launch?.id ?? "";
  const base = { ...data, voted } as ListingLoaderData;
  const state = locked ? "locked" : stateOf(base, false, already);
  const apply = (out: Awaited<ReturnType<typeof castVote>>, on: boolean) => {
    if (out.kind === "voted") {
      setError(null);
      setAlready(false);
      setVoted(on);
      if (on) toast({ body: "Vote sealed. Your vote opens with all others after the day ends." });
    } else if (out.kind === "signed_out") window.location.assign(`/sign-in?next=${encodeURIComponent(`/listings/${data.listing?.id}`)}`);
    else if (out.kind === "locked") setLocked(true);
    else setError(out.message);
  };
  return (
    <ListingView
      {...data}
      voted={voted}
      state={state}
      voteError={error}
      opensSoon={data.launch?.state === "scheduled" && data.now < liveAt(data.launch.day)}
      onVote={async () => {
        if (voted) return setAlready(true);
        apply(await castVote(launchId), true);
      }}
      onTakeBack={async () => apply(await takeBackVote(launchId), false)}
    />
  );
}
