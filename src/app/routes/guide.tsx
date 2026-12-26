import { Banner, Button, Card, Divider, Heading, HStack, Layout, Link, Text, useClipboard, VStack } from "@astryxdesign/core";
import type { CSSProperties, ReactNode } from "react";
import { useLoaderData } from "react-router";
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD } from "../../domain/launch/rules";
import { Page } from "../components/page";
import type { Me } from "../context";

export interface GuideLoaderData { me: Me | null }

// The text of the guide. Every number and rule in it is checked against the code in test/app/guide.test.tsx: a rule that changes must change here too.

// Running text is plain HTML: the theme styles it (its prose rules), and one Astryx component per sentence would cost more CPU than the free plan gives a page.
const P = ({ children }: { children: ReactNode }) => <p>{children}</p>;
const Small = ({ children }: { children: ReactNode }) => <p><small>{children}</small></p>;
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;
const A = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} hasUnderline>{children}</Link>;
const H3 = ({ children }: { children: ReactNode }) => <h3 style={{ fontSize: "var(--text-heading-2-size)", lineHeight: "var(--text-heading-2-leading)" }}>{children}</h3>;

/** A long read is set one step larger than the app's screens. */
const LONG_READ = { "--text-body-size": "var(--text-large-size)", "--text-body-leading": "var(--text-large-leading)", fontSize: "var(--text-large-size)", lineHeight: "var(--text-large-leading)" } as CSSProperties;
const listStyle = (numbered?: boolean) => ({ listStyle: numbered ? "decimal" : "disc", paddingInlineStart: "var(--spacing-6)", display: "grid", gap: "var(--spacing-2)" });
function Points({ items, numbered }: { items: { key: string; body: ReactNode }[]; numbered?: boolean }) {
  const Tag = numbered ? "ol" : "ul";
  return <Tag style={listStyle(numbered)}>{items.map((i) => <li key={i.key}>{i.body}</li>)}</Tag>;
}

const cell = { padding: "var(--spacing-2) var(--spacing-3) var(--spacing-2) 0", textAlign: "start", verticalAlign: "top", borderBottom: "1px solid var(--color-border)" } as const;
/** A small table; `heads` maps each row's keys to its column titles, and the first column names the row. On a phone it scrolls inside its own box. */
function Facts({ label, heads, rows }: { label: string; heads: Record<string, string>; rows: Record<string, string>[] }) {
  const [first, ...rest] = Object.keys(heads);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls must be reachable with the keyboard
    <section aria-label={label} tabIndex={0} style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{Object.entries(heads).map(([k, h]) => <th key={k} scope="col" style={cell}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[first!]}>
              <th scope="row" style={cell}>{r[first!]}</th>
              {rest.map((k) => <td key={k} style={cell}>{r[k]}</td>)}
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
    <Card padding={4} variant="muted">
      <VStack gap={3}>
        <HStack gap={2} wrap="wrap" hAlign="between" vAlign="center">
          <B>{title}</B>
          <Button label={isCopied ? "Copied" : "Copy"} aria-label={`Copy: ${title}`} size="sm" variant="secondary" onClick={() => void copy(text)} />
        </HStack>
        <p style={{ whiteSpace: "pre-wrap" }}>{text}</p>
      </VStack>
    </Card>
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

export const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "short-version",
    title: "The short version",
    body: (
      <>
        <P>If you read only one part, read this one.</P>
        <Points
          numbered
          items={[
            { key: "day", body: <><B>Pick a day you can be online.</B> It has to be {MIN_DAYS_AHEAD} to {MAX_DAYS_AHEAD} days ahead. One to two weeks gives you time to prepare.</> },
            { key: "link", body: <><B>Paste one link.</B> Voto reads your page and fills in the form. Check every field before you submit.</> },
            { key: "tagline", body: <><B>Spend your time on the tagline.</B> With no vote counts to copy, people choose by reading.</> },
            { key: "badge", body: <><B>Put the badge on your website</B> before the day, so your own visitors know.</> },
            { key: "share", body: <><B>Share your listing link all day,</B> in many places, and ask people to look. Never buy, trade or script votes.</> },
            { key: "after", body: <><B>Come back after the reveal,</B> read your private results and use the rank you earned.</> },
          ]}
        />
      </>
    ),
  },
  {
    id: "how-voto-differs",
    title: "Why a Voto launch needs a different plan",
    body: (
      <>
        <P>On most launch boards the first hour decides the day. The early leader sits on top, so more people see it, so it gets more votes. Makers learn to gather a crowd at midnight and push.</P>
        <P>Voto takes that race away. Three rules change how you should plan.</P>
        <H3>Votes are sealed</H3>
        <P>Until the day ends, Voto shows vote counts and ranks to nobody: not to voters, not to you, not to its own Moderators. A slow morning cannot hurt you, because nobody knows it was slow.</P>
        <H3>Everyone sees a different order</H3>
        <P>The board is shuffled for each person and keeps that order for them all day. There is no top slot to win or buy. Someone will see you first and someone will see you last, so your listing has to work in any position.</P>
        <H3>Votes count by trust</H3>
        <P>An established account that is active on Voto counts in full. A brand-new account counts a little. A bot counts nothing. The score you see at the end is the sum of that trust, shown as a whole number. Your own vote is accepted, but it adds nothing.</P>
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
        <P>Three questions choose the day for you:</P>
        <Points
          items={[
            { key: "online", body: <><B>Can you answer people that day?</B> Questions arrive while the votes do. This matters more than the day of the week.</> },
            { key: "ready", body: <><B>Is the product ready for strangers?</B> A person who has never met you should be able to try it without your help.</> },
            { key: "crowd", body: <><B>Do you want an easy rank or an award?</B> On a quiet day it is easier to come first. But awards for a day are given only when at least 10 products launched on it. The same goes for a week or a month.</> },
          ]}
        />
        <P>Changed your mind? You can move the day until two days before it, from <A href="/me/launches">My launches</A>.</P>
        <Banner status="info" title="A product launches once." description="A second launch needs a real change to the product and a Moderator's approval. If you are not ready, wait. The board will be there next week." />
      </>
    ),
  },
  {
    id: "build-your-listing",
    title: "Build a listing that earns the click",
    body: (
      <>
        <P>Sign in with GitHub, press <A href="/submit">Launch a product</A> and paste a link: your website, an app store page, a package page, a source repo or a Product Hunt page. Voto fills in what it can find and marks those fields as imported. Treat them as a first draft.</P>
        <P>On the board, people see your logo, name, tagline, price, category and platforms. That is all you have to make them stop. There is no long description to save a weak tagline, so your website has to tell the rest of the story.</P>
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
        <H3>If Voto already lists your product</H3>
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
        <Banner status="warning" title="Your listing locks when it goes live." description="On launch day you can still change the price, plans, trial, offer, pricing page, refunds and source repo. The name, tagline, logo and links stay as they are until the results open. Proofread them the day before." />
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
        <H3>Put up the badge</H3>
        <P>In <A href="/me/launches">My launches</A>, press Badge and copy the code to your website. You do it once, and the picture changes by itself:</P>
        <Points
          items={[
            { key: "before", body: <>before the day: “Launching on” and your date;</> },
            { key: "during", body: <>on the day: “Launching today on Voto”;</> },
            { key: "after", body: <>after the reveal: your rank, and later your award if you win one.</> },
          ]}
        />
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
        <H3>Do this</H3>
        <Points
          items={[
            { key: "look", body: <>Ask people to look, and to vote if they like it.</> },
            { key: "wide", body: <>Share in many places over the whole day.</> },
            { key: "honest", body: <>Say that you are the maker.</> },
          ]}
        />
        <H3>Never do this</H3>
        <Points
          items={[
            { key: "buy", body: <>Buy votes, or give something in return for a vote.</> },
            { key: "swap", body: <>Join a group where makers swap votes.</> },
            { key: "accounts", body: <>Make extra accounts, or use a script.</> },
            { key: "same-time", body: <>Get a team or a chat group to vote together at a set time.</> },
          ]}
        />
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
            { key: "badge", body: <><B>Leave the badge up.</B> It now shows your rank and links to your listing.</> },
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
        <H3>Before you submit</H3>
        <Points
          items={[
            { key: "tagline", body: <>A stranger understands the tagline.</> },
            { key: "logo", body: <>The logo is square and clear when it is small.</> },
            { key: "price", body: <>Every plan matches the pricing page.</> },
            { key: "free", body: <>You are free on the launch day.</> },
          ]}
        />
        <H3>The day before</H3>
        <Points
          items={[
            { key: "proof", body: <>Name, tagline, logo and links are proofread. They lock at the start of the day.</> },
            { key: "badge", body: <>The badge is on your website and checked.</> },
            { key: "messages", body: <>Your messages are written, with your listing link in them.</> },
            { key: "phone", body: <>You have tried your product on a phone, as a new user.</> },
          ]}
        />
        <H3>On the day</H3>
        <Points
          items={[
            { key: "links", body: <>The listing is live and every link works.</> },
            { key: "posts", body: <>You have posted for more than one time zone.</> },
            { key: "answers", body: <>Every question has an answer.</> },
          ]}
        />
        <H3>After the reveal</H3>
        <Points
          items={[
            { key: "results", body: <>You have read your private results.</> },
            { key: "thanks", body: <>You have thanked people and shared what you learned.</> },
            { key: "final", body: <>After 3 days, you have looked at the final result and any award.</> },
          ]}
        />
      </>
    ),
  },
];

/** SCR-15. The launch guide: one long page of text, the same for everybody, that needs no script to read. */
export function GuideView({ me }: { me: Me | null }) {
  return (
    <Page me={me} current="/guide">
      <Layout
        contentWidth={760}
        padding={6}
        content={
          <article style={LONG_READ}>
            <VStack gap={10}>
              <VStack gap={3}>
                <Heading level={1} type="display-2" textWrap="balance">How to launch on Voto</Heading>
                <Text as="p" display="block" type="large" color="secondary">A complete guide for makers, from picking a day to reading your results. It takes about 10 minutes to read.</Text>
              </VStack>
              <Card padding={5}>
                <nav aria-label="In this guide">
                  <VStack gap={3}>
                    <Text weight="bold">In this guide</Text>
                    <ol style={listStyle(true)}>
                      {SECTIONS.map((s) => <li key={s.id}><a href={`#${s.id}`} style={{ color: "var(--color-text-accent)" }}>{s.title}</a></li>)}
                    </ol>
                  </VStack>
                </nav>
              </Card>
              {SECTIONS.map((s) => (
                <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} style={{ scrollMarginTop: "var(--spacing-8)" }}>
                  <VStack gap={4}>
                    <Heading level={2} type="display-3" id={`${s.id}-title`} textWrap="balance">{s.title}</Heading>
                    {s.body}
                  </VStack>
                </section>
              ))}
              <Divider />
              <VStack gap={3}>
                <Heading level={2} type="display-3">Ready?</Heading>
                <P>Launching is free. Paste your link and see what Voto fills in. Nothing is submitted until you say so.</P>
                <HStack gap={2} wrap="wrap">
                  <Button label="Launch your product" href="/submit" variant="primary" />
                  <Button label="See today's launches" href="/" variant="secondary" />
                </HStack>
              </VStack>
            </VStack>
          </article>
        }
      />
    </Page>
  );
}

export default function GuideRoute() {
  const d = useLoaderData() as GuideLoaderData;
  return <GuideView me={d.me} />;
}
