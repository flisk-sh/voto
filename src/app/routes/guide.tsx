import { Button, useClipboard } from "@astryxdesign/core";
import { type ReactNode, useEffect, useState } from "react";
import { useLoaderData } from "react-router";
import { GUIDE_CSS } from "../../../theme/guide-css";
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD } from "../../domain/launch/rules";
import { Page } from "../components/page";
import type { Me } from "../context";
import { type BadgeText, badgeSvg } from "../lib/badge-svg";

export interface GuideLoaderData { me: Me | null }

// The text of the guide. Every number and rule in it is checked against the code in test/app/guide.test.tsx: a rule that changes must change here too.

// Running text is plain HTML: the theme styles it (its prose rules), and one Astryx component per sentence would cost more CPU than the free plan gives a page.
const P = ({ children }: { children: ReactNode }) => <p>{children}</p>;
const Small = ({ children }: { children: ReactNode }) => <p className="guide-small">{children}</p>;
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;
const A = ({ href, children }: { href: string; children: ReactNode }) => <a className="guide-link" href={href}>{children}</a>;
const H3 = ({ children }: { children: ReactNode }) => <h3 className="voto-name guide-h3">{children}</h3>;

function Points({ items, numbered }: { items: { key: string; body: ReactNode }[]; numbered?: boolean }) {
  const Tag = numbered ? "ol" : "ul";
  return <Tag className="guide-list">{items.map((i) => <li key={i.key}>{i.body}</li>)}</Tag>;
}

/** A small table; `heads` maps each row's keys to its column titles, and the first column names the row. On a phone it scrolls inside its own box. */
function Facts({ label, heads, rows }: { label: string; heads: Record<string, string>; rows: Record<string, string>[] }) {
  const [first, ...rest] = Object.keys(heads);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls must be reachable with the keyboard
    <section aria-label={label} tabIndex={0} className="guide-table">
      <table>
        <thead><tr>{Object.entries(heads).map(([k, h]) => <th key={k} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[first!]}>
              <th scope="row">{r[first!]}</th>
              {rest.map((k) => <td key={k}>{r[k]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** A message to copy and fill in. It is prose, so it wraps between words and keeps its line breaks. */
function Message({ title, text }: { title: string; text: string }) {
  const { copy, isCopied } = useClipboard({ announce: "Message copied." });
  return (
    <div className="guide-message">
      <div><B>{title}</B><Button label={isCopied ? "Copied" : "Copy"} aria-label={`Copy: ${title}`} size="sm" variant="secondary" onClick={() => void copy(text)} /></div>
      <p>{text}</p>
    </div>
  );
}

const Figure = ({ caption, children }: { caption: ReactNode; children: ReactNode }) => <figure className="guide-figure">{children}<figcaption>{caption}</figcaption></figure>;

/** Hours from 08:00 to 22:00 in each place, as hours of the Pacific launch day (test/app/guide.test.tsx works them out again). */
export const AWAKE: { place: string; zone: string; hours: [from: number, to: number][] }[] = [
  { place: "San Francisco", zone: "America/Los_Angeles", hours: [[8, 22]] },
  { place: "New York", zone: "America/New_York", hours: [[5, 19]] },
  { place: "Berlin", zone: "Europe/Berlin", hours: [[0, 13], [23, 24]] },
  { place: "Bangalore", zone: "Asia/Kolkata", hours: [[0, 8.5], [18.5, 24]] },
];
const percent = (hours: number) => `${(hours / 24) * 100}%`;
const DayFigure = () => (
  <Figure caption="Your launch day in Pacific Time, in winter. Each bar shows when people in that city are up, from 8 in the morning to 10 at night. The striped part is after the votes lock.">
    <div className="guide-day">
      {AWAKE.map((a) => (
        <div key={a.place}>
          <span>{a.place}</span>
          <div className="guide-bar">{a.hours.map(([from, to]) => <i key={from} style={{ left: percent(from), width: percent(to - from) }} />)}<em style={{ left: percent(22) }} /></div>
        </div>
      ))}
      <div className="guide-hours"><span /><div><b style={{ left: 0 }}>00:01 live</b><b style={{ left: "50%", translate: "-50%" }}>12:00</b><b style={{ right: percent(2) }}>22:00 lock</b></div></div>
    </div>
  </Figure>
);

type Dot = "full" | "small" | "none";
const dots = (full: number, small: number, none: number): Dot[] => [...Array<Dot>(full).fill("full"), ...Array<Dot>(small).fill("small"), ...Array<Dot>(none).fill("none")];
const VOTES = [{ name: "Product A", votes: dots(2, 6, 4) }, { name: "Product B", votes: dots(6, 1, 0) }];
/** A question first and the answer on a press: a guess makes the rule easier to remember. It opens without a script. */
const TrustFigure = () => (
  <Figure caption={<>Each circle is one vote. <span className="guide-key" data-dot="full">Established account</span> <span className="guide-key" data-dot="small">New account</span> <span className="guide-key" data-dot="none">Bot</span></>}>
    <div className="guide-votes">
      {VOTES.map((v) => (
        <div key={v.name}>
          <b>{v.name}: {v.votes.length} votes</b>
          <div>{v.votes.map((d, i) => <i key={`${v.name}-${i + 1}`} data-dot={d} />)}</div>
        </div>
      ))}
    </div>
    <details>
      <summary>Which one ranks higher? Guess, then press here.</summary>
      <p><B>Product B, with 7 votes against 12.</B> Six of its votes come from established accounts and count in full. Most of A's votes come from new accounts, which count a little, and from bots, which count nothing. The exact weights are not public.</p>
    </details>
  </Figure>
);

const CARD_PARTS = [
  { key: "logo", body: <><B>Logo.</B> Square, and clear when it is small.</> },
  { key: "name", body: <><B>Name.</B> Exactly as on your website.</> },
  { key: "tagline", body: <><B>Tagline.</B> The line that does most of the work.</> },
  { key: "price", body: <><B>Price.</B> The lowest plan, next to the category.</> },
];
const CardFigure = () => (
  <Figure caption="The four things people see on the front page. Crumb is made up.">
    <div className="guide-card">
      <div>
        <div className="voto-cover" data-tint="orange"><span>C</span><sup>1</sup></div>
        <p className="guide-card-name">Crumb<sup>2</sup></p>
        <p>Plan a week of dinners from what is in your fridge<sup>3</sup></p>
        <p className="voto-meta">Free plan, paid from 4 USD a month · productivity<sup>4</sup></p>
      </div>
      <Points numbered items={CARD_PARTS} />
    </div>
  </Figure>
);

const BADGES: { when: string; text: BadgeText }[] = [
  { when: "Before your day", text: { small: "Launching on Voto", big: "Mar 9, 2027" } },
  { when: "On your day", text: { small: "Launching today on" } },
  { when: "After the results", text: { small: "On Voto, Mar 9, 2027", big: "Rank #4" } },
  { when: "If you win an award", text: { small: "Voto award, Mar 9, 2027", big: "#1 of the day", award: true } },
];
const BADGE_PICTURES = BADGES.map((b) => ({ when: b.when, alt: `Badge: ${b.text.small} ${b.text.big ?? "Voto"}`, src: `data:image/svg+xml,${encodeURIComponent(badgeSvg(b.text))}` }));
const BadgeFigure = () => (
  <Figure caption="One piece of code, four pictures. The badge changes by itself.">
    <div className="guide-badges">{BADGE_PICTURES.map((b) => <div key={b.when}><img src={b.src} alt={b.alt} width={220} height={48} /><span>{b.when}</span></div>)}</div>
  </Figure>
);

const DONE_KEY = "voto-guide-done";
/** The checklist keeps its ticks in this browser only. */
function Checklist({ groups }: { groups: { title: string; items: string[] }[] }) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(DONE_KEY) ?? "[]");
      if (Array.isArray(saved)) setDone(saved.filter((x) => typeof x === "string"));
    } catch { /* storage is off or holds something else: the list starts empty */ }
  }, []);
  const toggle = (item: string) => {
    const next = done.includes(item) ? done.filter((x) => x !== item) : [...done, item];
    setDone(next);
    try { window.localStorage.setItem(DONE_KEY, JSON.stringify(next)); } catch { /* the ticks last until the page closes */ }
  };
  return (
    <div className="guide-check">
      {groups.map((g) => (
        <fieldset key={g.title}>
          <legend>{g.title}</legend>
          {g.items.map((i) => <label key={i}><input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} /><span>{i}</span></label>)}
        </fieldset>
      ))}
    </div>
  );
}

/** Launch day in four places, for the usual part of the year (the note under the table covers the weeks when the clocks disagree). */
export const TIMES = [
  { id: "Goes live", pt: "00:01", ny: "03:01", london: "08:01", cet: "09:01" },
  { id: "Votes lock", pt: "22:00", ny: "01:00 next day", london: "06:00 next day", cet: "07:00 next day" },
  { id: "Day ends", pt: "24:00", ny: "03:00 next day", london: "08:00 next day", cet: "09:00 next day" },
];

const TAGLINES = [
  { id: "The future of email is here", good: "Clears newsletters out of your inbox in one click", why: "Says what it does" },
  { id: "AI-powered finance platform", good: "Turns receipt photos into a tax-ready spreadsheet", why: "Shows the before and after" },
  { id: "The best tool for busy teams", good: "Shared to-do lists for families with teenagers", why: "Says who it is for" },
];

const RESULT_LINES = [
  { id: "Automated", what: "Votes that looked like they came from a script or a bot.", todo: "If you never bought or scripted votes, nothing. They added nothing and took nothing away." },
  { id: "Coordinated groups", what: "Votes from accounts that seemed to act together.", todo: "Next time, share more widely instead of asking one group to vote at the same moment." },
  { id: "Low-trust accounts", what: "Votes from accounts too new or too quiet to count in full.", todo: "Reach people who already use GitHub and Voto, not friends who sign up only for you." },
];

/** What makers ask before anything else. Each has its own address (/guide#badge), so an email can link to one answer. */
export const QUESTIONS: { id: string; q: string; a: ReactNode }[] = [
  { id: "what-is-voto", q: "What is Voto?", a: <>A launch board. Your product gets one whole day on the front page, people vote for what they like, and the ranking opens when the day ends.</> },
  { id: "cost", q: "Does it cost anything?", a: <><B>No.</B> Launching is free, and no place on the board is for sale.</> },
  { id: "badge", q: "Do I have to put a badge on my website?", a: <><B>No, the badge is optional.</B> It does not change your score or your rank. It only tells your own visitors that you are launching.</> },
  { id: "what-to-do", q: "What do I have to do?", a: <>Sign in with GitHub, paste a link to your product, check the form that Voto fills in, and pick a day. You change nothing on your website, unless Voto <A href="#already-listed">already lists your product</A>.</> },
  { id: "github", q: "Do I need GitHub, or open source?", a: <>You need a GitHub account to sign in, and so do your voters. The product can be anything people use or buy: an app, a website, hardware or a service.</> },
  { id: "already-listed", q: "Why is my product already on Voto?", a: <>Voto lists some products itself, from their public pages. Only you can launch yours. You <A href="#claim">claim it</A> with a small code on your website, which proves that it is yours. If you do not want it on Voto, press Report on its page and tell the Moderators.</> },
  { id: "when", q: "When can I launch?", a: <>On any day from {MIN_DAYS_AHEAD} to {MAX_DAYS_AHEAD} days ahead. You can move the day until two days before it.</> },
  { id: "the-day", q: "What happens on the day?", a: <>Your product goes live at 00:01 Pacific Time, and people can vote until 22:00. Nobody sees counts or ranks during the day, not even you. After midnight the ranking opens for everyone. The <A href="#pick-your-day">times in your city are here</A>.</> },
  { id: "email", q: "Does Voto get my email address?", a: <><B>No.</B> GitHub signs you in and Voto never sees your address. So it cannot write to you either: news about your launch waits on the site, under Notices.</> },
  { id: "launched-before", q: "I already launched somewhere else. Is that a problem?", a: <><B>No.</B> You can even paste your Product Hunt page to fill in the form. On Voto itself, a product launches once.</> },
  { id: "audience", q: "Do I have to bring votes?", a: <>No, but tell the people you have. Voto is new and still small, so do not expect a crowd that is waiting for you. The board shows everyone a different order, so a small launch is not pushed to the bottom.</> },
  { id: "what-you-get", q: "What do I get from it?", a: <>A day on the front page, a page for your product that stays online, a public rank, and a private report about your votes. Links from Voto are marked “nofollow”, so do not launch here only for search engines.</> },
];

export const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "how-voto-differs",
    title: "Why a Voto launch needs a different plan",
    body: (
      <>
        <P>When a board shows its ranking during the day, the leader sits on top, so more people see it, so it gets more votes. Makers learn to gather a crowd early and push.</P>
        <P>Voto takes that race away. Three rules change how you should plan.</P>
        <H3>1. Votes are sealed</H3>
        <P>Until the day ends, Voto shows vote counts and ranks to nobody: not to voters, not to you, not to its own Moderators. A slow morning cannot hurt you, because nobody knows it was slow.</P>
        <H3>2. Everyone sees a different order</H3>
        <P>The board is shuffled for each person and keeps that order for them all day. There is no top slot to win or buy. Someone will see you first and someone will see you last, so your listing has to work in any position.</P>
        <H3>3. Votes count by trust</H3>
        <P>Not every vote weighs the same. A vote from an established account counts in full, one from a new account counts a little, and a bot counts nothing. The exact weights are not public.</P>
        <P>The score you see at the end is the sum of that trust, shown as a whole number. Your own vote is accepted, but it adds nothing.</P>
        <P>Put together: a rush at midnight gains you nothing, and a hundred new accounts gain you very little. What works is a clear listing and a steady day of telling real people about it.</P>
      </>
    ),
  },
  {
    id: "pick-your-day",
    title: "Pick your day",
    body: (
      <>
        <P>Every launch day runs on Pacific Time. All launches of the day go live together at 00:01, and you can collect votes for almost 22 hours.</P>
        <Facts label="Launch day times" heads={{ id: "Moment", pt: "Pacific", ny: "New York", london: "London", cet: "Berlin" }} rows={TIMES} />
        <Small>For two or three weeks in March and one week around the end of October, the clocks change on different dates. London and Berlin are then one hour earlier than shown.</Small>
        <DayFigure />
        <P>No hour is right for everyone, and the bars show why one post is not enough. Three questions help you choose the day:</P>
        <Points
          items={[
            { key: "online", body: <><B>Can you answer people that day?</B> Questions arrive while the votes do. This matters more than the day of the week.</> },
            { key: "ready", body: <><B>Is the product ready for strangers?</B> A person who has never met you should be able to try it without your help.</> },
            { key: "crowd", body: <><B>Do you want an easy rank or an award?</B> On a quiet day it is easier to come first. But awards for a day are given only when at least 10 products launched on it. The same goes for a week or a month.</> },
          ]}
        />
        <P>Changed your mind? You can move the day until two days before it, from <A href="/me/launches">My launches</A>.</P>
        <p className="guide-note"><B>A product launches once.</B> A second launch needs a real change to the product and a Moderator's approval. If you are not ready, wait. The board will be there next week.</p>
      </>
    ),
  },
  {
    id: "build-your-listing",
    title: "Build a listing that earns the click",
    body: (
      <>
        <P>Sign in with GitHub, press <A href="/submit">Launch a product</A> and paste a link: your website, an app store page, a package page, a source repo or a Product Hunt page. Voto fills in what it can find and marks those fields as imported. Treat them as a first draft.</P>
        <P>On the front page you have one small card to make people stop:</P>
        <CardFigure />
        <P>There is no long description to save a weak tagline. Your website has to tell the rest of the story.</P>
        <H3>The tagline: 70 characters</H3>
        <P>You can leave it empty, but a good one is what makes people stop. Say what the product does for someone, in words they would use. Then read it to a person who has never seen it and ask what the product is. If they cannot tell you, write it again.</P>
        <Facts label="Tagline examples" heads={{ id: "Vague", good: "Clear", why: "What changed" }} rows={TAGLINES} />
        <Small>These products are made up, to show the difference.</Small>
        <P>If the imported tagline ends with “…”, your page description was too long and was cut. Write a new one.</P>
        <H3>The logo: check it</H3>
        <P>The import takes the picture your page shows when it is shared. That is often a wide banner, which is hard to read in a small square. Put the address of a square icon in “Logo address” instead.</P>
        <H3>The price: be exact</H3>
        <P>Voto shows your price on the board, next to your tagline. Enter every plan as it is on your pricing page, and add the free trial and the refund rule if you have them.</P>
        <P>Also give the address of your pricing page. Voto reads it again about once a week. If the price there is different, your listing says “Price changed” until you update it. Prices written as normal text are easier to read than prices in a picture.</P>
        <H3>The launch offer: a reason to act today</H3>
        <P>You can add an offer with an end date, for example “30% off the first year with code VOTO”. It shows on your listing until that date and then goes away by itself. Offer only what you will honor.</P>
        <H3>The website: use your own</H3>
        <P>Voto knows a product by its website, or by its app store page if it has no website. A GitHub or npm page can fill in the form, but it cannot be your website. A project page such as you.github.io/project is fine. Do not use a shortened link: it is held back for a Moderator to check.</P>
        <h3 id="claim" className="voto-name guide-h3">If Voto already lists your product</h3>
        <P>Voto adds some products itself, so that visitors have something to discover. These listings have no owner and take no votes. If yours is one of them, the form tells you so. Claim it first, then launch it:</P>
        <Points
          numbered
          items={[
            { key: "start", body: <>Open the listing, press “Claim this listing”, then “Start the claim”. You get a code that works for 7 days.</> },
            { key: "place", body: <>Put the code on your website: as a meta tag in the head of your home page, or as a line in the file /.well-known/voto.txt. The claim page shows you what to copy.</> },
            { key: "check", body: <>Press “Check my website”. The listing is now yours.</> },
            { key: "launch", body: <>Press “Edit and launch it”, check every field, choose the pricing and a launch day, and press “Submit for launch”.</> },
          ]}
        />
        <p className="guide-note"><B>Your listing locks when it goes live.</B> On launch day you can still change the price, plans, trial, offer, pricing page, refunds and source repo. The name, tagline, logo and links stay as they are until the results open. Proofread them the day before.</p>
      </>
    ),
  },
  {
    id: "before-the-day",
    title: "The week before",
    body: (
      <>
        <H3>Test the path a stranger takes</H3>
        <P>Open your website on a phone, signed out, and time yourself. How long until you know what it does? How long until you have tried it? Fix the slowest step. This is worth more than any launch trick.</P>
        <H3>Put up the badge, if you like</H3>
        <P>The badge is optional and has no effect on your score. It helps when your website has visitors who would like to know. In <A href="/me/launches">My launches</A>, press Badge and copy the code to your website. You do it once:</P>
        <BadgeFigure />
        <P>Then press “Check my website” and Voto marks the listing as verified. The badge has to be on the page you gave as your website, and in the HTML that the server sends. If a script adds it later, Voto cannot see it.</P>
        <H3>Tell people who already care</H3>
        <P>Write to your users, your newsletter, and the people who gave you feedback. Give them the date and your listing link. The listing is open to read before the day, but voting starts only when you go live.</P>
        <P>Voters need to sign in with GitHub. If your audience does not use GitHub, tell them early, so it does not surprise them on the day.</P>
        <Message title="A message for the day before" text={"Tomorrow I am launching [product] on Voto.\nIt [what it does, in one line].\n\nVoto hides all vote counts until the day ends, so there is no race.\nHave a look any time tomorrow, and vote if you think it is good:\n[your listing link]"} />
      </>
    ),
  },
  {
    id: "launch-day",
    title: "Launch day, step by step",
    body: (
      <>
        <P>You cannot see how you are doing, and neither can anyone else. So do not wait for numbers. Follow a plan.</P>
        <H3>When you wake up</H3>
        <P>You do not have to be awake at 00:01 Pacific. Voto puts your launch live without you. Sometimes it starts late, so open your listing before you share it. When the vote button is there, you are live. Then click every link once.</P>
        <H3>Your first message</H3>
        <P>Post where people know you: your social account, your community, your mailing list. Say what you made and why. Link to your listing, not to the front page, because each person sees the front page in a different order.</P>
        <Message title="A message for the day" text={"[Product] is live on Voto today.\n\nI made it because [the problem you had].\nIt [what it does]. It costs [price].\n\nI would love to know what is missing. I am here all day:\n[your listing link]"} />
        <H3>The rest of the day</H3>
        <Points
          items={[
            { key: "answer", body: <><B>Answer everyone.</B> One good answer in public is read by many people.</> },
            { key: "fix", body: <><B>Fix what breaks, and say so.</B> “You found a bug at ten, it was fixed at noon” is a great second post.</> },
            { key: "zones", body: <><B>Post again for the other side of the world.</B> The day lasts almost 22 hours. When Europe goes to bed, California is having lunch.</> },
            { key: "name", body: <><B>Use the product's exact name.</B> Your listing collects recent posts from Hacker News and Bluesky that name it. They do not change your score, but visitors read them.</> },
            { key: "others", body: <><B>Try the other launches</B> and vote for the ones you like. You will meet makers who are having the same day.</> },
          ]}
        />
        <P>Votes lock at 22:00 Pacific. Send your last message a few hours before that, not a few minutes.</P>
      </>
    ),
  },
  {
    id: "asking-for-votes",
    title: "How to ask without hurting your launch",
    body: (
      <>
        <P>Telling people about your launch is good. Organizing votes is not, and it can cost you the launch.</P>
        <div className="guide-two"><div>
        <H3>Do this</H3>
        <Points
          items={[
            { key: "look", body: <>Ask people to look, and to vote if they like it.</> },
            { key: "wide", body: <>Share in many places over the whole day.</> },
            { key: "honest", body: <>Say that you are the maker.</> },
          ]}
        />
        </div><div>
        <H3>Never do this</H3>
        <Points
          items={[
            { key: "buy", body: <>Buy votes, or give something in return for a vote.</> },
            { key: "swap", body: <>Join a group where makers swap votes.</> },
            { key: "accounts", body: <>Make extra accounts, or use a script.</> },
            { key: "same-time", body: <>Get a team or a chat group to vote together at a set time.</> },
          ]}
        />
        </div></div>
        <P>Votes like these add nothing to your score. And if a Moderator has evidence that a maker organized them, the account is banned and the launch is removed from its day. The maker gets a notice and can appeal.</P>
        <P>What if someone sends fake votes to your product to get you into trouble? Those votes add nothing, they never lower your score, and they are not shown in public. Nobody is banned for votes that they did not organize.</P>
      </>
    ),
  },
  {
    id: "read-your-results",
    title: "The reveal, and how to read it",
    body: (
      <>
        <P>After midnight Pacific, the day opens. This can take a while, so look again later if the results are not there yet. Then everyone can see each product's rank and score. Vote counts stay private.</P>
        <P>You see more. Open <A href="/me/launches">My launches</A> and press Results: it shows how many votes you received and how many votes' worth did not count, in three groups.</P>
        <Facts label="Votes that did not count" heads={{ id: "Group", what: "What it means", todo: "What to do" }} rows={RESULT_LINES} />
        <P>A score lower than your number of votes is normal. It does not mean that you did something wrong. It means that some of your voters are new here.</P>
        <P>For 3 days, Moderators can still correct a day if they prove that votes were automated or organized. Then the result is final, and the top 3 of the day get their awards if at least 10 products launched. Weeks and months get awards in the same way. Wait for the final result before you print it on anything.</P>
      </>
    ),
  },
  {
    id: "after-the-launch",
    title: "The day after is part of the launch",
    body: (
      <>
        <P>The rank is one number. The people who tried your product are worth more.</P>
        <Points
          items={[
            { key: "thank", body: <><B>Say thank you, and share the result,</B> whatever it is. “We came 7th, and here is what we learned” is a post people want to read.</> },
            { key: "write", body: <><B>Write down every question you got.</B> If three people asked the same thing, your website should answer it.</> },
            { key: "badge", body: <><B>If you put up the badge, leave it there.</B> It now shows your rank and links to your listing.</> },
            { key: "price", body: <><B>Keep your price right.</B> Your listing stays online, and Voto keeps checking your pricing page.</> },
            { key: "ship", body: <><B>Build the thing most people asked for.</B> A big change is also what you need if you want to ask for a relaunch.</> },
          ]}
        />
        <Message title="A message for the day after" text={"Yesterday [product] launched on Voto and came [rank].\nThank you to everyone who tried it.\n\nThe question I heard most: [question].\nSo this week I am building [the answer]."} />
      </>
    ),
  },
  {
    id: "checklist",
    title: "The checklist",
    body: (
      <>
        <P>Tick what is done. Your ticks are saved in this browser only.</P>
        <Checklist
          groups={[
            { title: "Before you submit", items: ["A stranger understands the tagline.", "The logo is square and clear when it is small.", "Every plan matches the pricing page.", "You are free on the launch day."] },
            { title: "The day before", items: ["Name, tagline, logo and links are proofread. They lock at the start of the day.", "Your messages are written, with your listing link in them.", "You have tried your product on a phone, as a new user.", "Optional: the badge is on your website and checked."] },
            { title: "On the day", items: ["The listing is live and every link works.", "You have posted for more than one time zone.", "Every question has an answer."] },
            { title: "After the reveal", items: ["You have read your private results.", "You have thanked people and shared what you learned.", "After 3 days, you have looked at the final result and any award."] },
          ]}
        />
      </>
    ),
  },
];

const art = (name: string) => `/assets/guide/${name}.svg`;

interface Scene { id: string; title: string; site: string; there: string; thereArt: string; here: string; hereArt: string }
/** Each scene is told twice: elsewhere on the left, Voto on the right. What it says about another site is on that site's own pages (SOURCES). */
const SCENES: Scene[] = [
  { id: "door", title: "The door", site: "BetaList", there: "Every submission is paid.", thereArt: "Crumb waits at a closed barrier in front of a ticket booth.", here: "Launching is free.", hereArt: "Crumb runs through an open door with friends." },
  { id: "stage", title: "The stage", site: "Product Hunt", there: "Its team picks which launches are featured on the homepage.", thereArt: "Two products stand in a spotlight. Crumb waits behind a rope.", here: "Every launch is on the front page on its day. Only spam is stopped.", hereArt: "Five products share one stage, Crumb in the middle." },
  { id: "day", title: "The day", site: "Product Hunt", there: "Votes are hidden for the first 4 hours. Then everyone sees who is ahead.", thereArt: "A clock with 4 hours covered and a podium in the open part. Crumb stands below it.", here: "Votes stay hidden until the day is over. Crumb can sleep.", hereArt: "A clock covered all the way round, with a sealed envelope in it. Crumb is asleep." },
  { id: "place", title: "The best place", site: "Product Hunt and TrustMRR", there: "Ads run inside Product Hunt's leaderboard. A sponsor spot on TrustMRR costs from $399 for 7 days.", thereArt: "The top row of a list has a price tag. Crumb holds one coin.", here: "No launch can buy a place. Everyone sees the board in their own order.", hereArt: "Three people see the same three products in three different orders." },
  { id: "counts", title: "What counts", site: "TrustMRR", there: "Startups show their revenue, read from their payment provider.", thereArt: "Products stand on piles of coins. Crumb has no pile.", here: "People vote for what they like. Crumb has no revenue yet, and can still win.", hereArt: "Crumb is cheered by a crowd, under a row of hearts." },
];

const STEPS: { id: string; title: string; text: ReactNode; alt: string }[] = [
  { id: "link", title: "Paste one link", text: <>Voto reads your website and fills in the form. You check it. All you need is a GitHub account.</>, alt: "A browser window with the address of Crumb in it." },
  { id: "day", title: "Pick your day", text: <>Any day from {MIN_DAYS_AHEAD} to {MAX_DAYS_AHEAD} days ahead. Choose one when you can answer people.</>, alt: "A calendar with one day marked." },
  { id: "tell", title: "Tell people", text: <>Give them the date and your link. You can put a badge on your website too, but you do not have to.</>, alt: "Crumb talks into a big megaphone." },
  { id: "live", title: "Be there", text: <>Your launch goes live at 00:01 Pacific Time. Answer every question, and post again when the next part of the world wakes up.</>, alt: "Crumb talks to visitors while the sun moves across the sky." },
  { id: "after", title: "Use what you learned", text: <>Read your private results, thank people, and build what most of them asked for.</>, alt: "Crumb points at the next item on a list." },
];

const SOURCES = [
  { href: "https://betalist.com/help", text: "BetaList: all submissions are paid" },
  { href: "https://help.producthunt.com/en/articles/9883485-product-hunt-featuring-guidelines", text: "Product Hunt: who is featured" },
  { href: "https://www.producthunt.com", text: "Product Hunt: votes hidden for 4 hours" },
  { href: "https://help.producthunt.com/en/articles/7950405-ad-campaigns", text: "Product Hunt: ads" },
  { href: "https://trustmrr.com/faq", text: "TrustMRR: revenue and sponsor spots" },
];

/** A link can lead into a closed chapter; not every browser opens it by itself. */
function useOpenLinkedChapter() {
  useEffect(() => {
    const open = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      const chapter = target?.closest("details");
      if (target && chapter && !chapter.open) { chapter.open = true; target.scrollIntoView(); }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
}

/** The story of one launch, from edge to edge of the page. */
const Story = () => (
  <div className="guide">
    <style dangerouslySetInnerHTML={{ __html: GUIDE_CSS }} />
    <header className="guide-open">
      <h1 className="voto-title">One launch day, two worlds</h1>
      <p className="voto-lead">Meet Crumb, a small product with no budget and no crowd. Follow it through a launch: other sites first, then Voto.</p>
      <div className="voto-hero-actions">
        <Button label="Launch your product" href="/submit" variant="primary" size="lg" />
        <Button label="Quick answers" href="#questions" variant="secondary" size="lg" />
      </div>
    </header>
    <img className="guide-wide" src={art("hero")} width={1600} height={640} alt="On the left, at night, Crumb looks up at a podium with other products on it. On the right, in the sun, Crumb cheers next to a ballot box." />
    {SCENES.map((s) => (
      <section key={s.id} className="guide-scene" data-scene={s.id} aria-labelledby={`scene-${s.id}`}>
        <h2 className="voto-title" id={`scene-${s.id}`}>{s.title}</h2>
        <div className="guide-half" data-side="there">
          <p><b>{s.site}</b>{s.there}</p>
          <img src={art(`${s.id}-elsewhere`)} width={640} height={520} loading="lazy" alt={s.thereArt} />
        </div>
        <div className="guide-half" data-side="here">
          <p><b>Voto</b>{s.here}</p>
          <img src={art(`${s.id}-voto`)} width={640} height={520} loading="lazy" alt={s.hereArt} />
        </div>
      </section>
    ))}
    <section className="guide-reveal" aria-labelledby="scene-reveal">
      <div>
        <h2 className="voto-title" id="scene-reveal">The box opens</h2>
        <p className="voto-lead">The day ends in California, and everyone sees the ranks at once. Now it counts who voted, not only how many.</p>
      </div>
      <img className="guide-wide" src={art("reveal")} width={1600} height={640} loading="lazy" alt="Ballots fly out of the box while Crumb and the other products cheer." />
      <TrustFigure />
    </section>
    <h2 className="voto-title guide-turn" id="steps">Now it is your turn</h2>
    {STEPS.map((s, i) => (
      <section key={s.id} className="guide-step" data-step={s.id} aria-labelledby={`step-${s.id}`}>
        <img src={art(`step-${s.id}`)} width={640} height={520} loading="lazy" alt={s.alt} />
        <div><b>{i + 1}</b><h3 className="voto-title" id={`step-${s.id}`}>{s.title}</h3><p>{s.text}</p></div>
      </section>
    ))}
  </div>
);

/** SCR-15. The launch guide: a story in pictures, then the first questions, then chapters to open. All of it can be read without a script. */
export function GuideView({ me }: { me: Me | null }) {
  useOpenLinkedChapter();
  return (
    <Page me={me} current="/guide" hero={<Story />}>
      <div className="voto-inner guide guide-rest">
        <section id="questions" aria-labelledby="questions-title">
          <h2 className="voto-h2" id="questions-title">Twelve questions makers ask first</h2>
          <div className="guide-questions">
            {QUESTIONS.map((x) => <div key={x.id} id={x.id}><h3 className="voto-name">{x.q}</h3><p>{x.a}</p></div>)}
          </div>
        </section>
        <section aria-labelledby="details-title">
          <h2 className="voto-h2" id="details-title">The details, when you need them</h2>
          <div className="guide-chapters">
            {SECTIONS.map((s) => (
              <details key={s.id}>
                <summary>{s.title}</summary>
                <div id={s.id}>{s.body}</div>
              </details>
            ))}
          </div>
        </section>
        <section className="guide-end">
          <h2 className="voto-h2">Crumb is made up. Your product is not.</h2>
          <P>Paste your link and see what Voto fills in. Nothing is submitted until you say so.</P>
          <div className="voto-hero-actions">
            <Button label="Launch your product" href="/submit" variant="primary" size="lg" />
            <Button label="See today's launches" href="/" variant="secondary" size="lg" />
          </div>
          <p className="guide-small">What this page says about other sites was checked on their own pages on December 27, 2026. Product Hunt also weighs votes, so a vote there is not always one point. {SOURCES.map((x, i) => <span key={x.href}>{i ? " · " : ""}<a className="guide-link" href={x.href} rel="noopener noreferrer nofollow">{x.text}</a></span>)}</p>
        </section>
      </div>
    </Page>
  );
}

export default function GuideRoute() {
  const d = useLoaderData() as GuideLoaderData;
  return <GuideView me={d.me} />;
}
