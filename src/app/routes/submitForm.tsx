import type { ISODateString } from "@astryxdesign/core";
import { Banner, Button, Card, CheckboxList, CheckboxListItem, DateInput, Divider, FieldStatus, FormLayout, Grid, Heading, HStack, InfoTip, Layout, NumberInput, Selector, Text, TextArea, TextInput, VStack } from "@astryxdesign/core";
import { type Ref, useEffect, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import { isSharedHost } from "../../domain/launch/product-key";
import { Page } from "../components/page";
import { ProductLogo } from "../components/product-logo";
import type { Me } from "../context";
import { labelOf } from "../lib/labels";
import { asUrl, CATEGORIES, dayRange, type FormValues, importListing, isPaid, KINDS, type Period, PLATFORMS, PRICING_MODELS, submittedMessage, takeImportAsked, toFacts, toSubmit, validateForm } from "../lib/listing-form";
import { PARTNER_INVITE_LABEL, PARTNER_INVITE_TEXT, partnerInvite } from "../lib/partner-invite";
import { formatPtDay } from "../lib/time";

export type SubmitFormState = "default" | "import_ready" | "importing" | "imported" | "import_failed" | "import_limited" | "field_errors" | "already_launched" | "submitting" | "live_edit" | "day_move_closed" | "price_update" | "submitted";

export interface SubmitFormLoaderData {
  me: Me;
  today: string;
  values: FormValues;
  imported: string[];
  importFailed: boolean;
  /** The pasted link the page reads after it opens (a POST from the browser, never from opening the address). */
  importLink?: string | null;
  /** Set when an existing listing is being edited. */
  edit: { listingId: string; launchId: string | null; /** Claimed and never launched: submitting gives it its first launch. */ canLaunch: boolean; live: boolean; dayLocked: boolean; priceOnly: boolean } | null;
}

export interface SubmitFormViewProps {
  state: SubmitFormState;
  me: Me | null;
  today: string;
  values: FormValues;
  onChange?: (v: FormValues) => void;
  /** Field name (API keys) -> reason. */
  problems?: Record<string, string>;
  /** An existing listing is being changed: the button saves, it does not launch. */
  saves?: boolean;
  /** Names of the fields filled from the link. */
  imported?: string[];
  already?: Already | null;
  onSubmit?: () => void;
  /** Sends the relaunch request with what changed (AC-09). */
  onRelaunch?: () => void;
  relaunchNote?: string;
  onRelaunchNoteChange?: (v: string) => void;
  relaunchSent?: boolean;
  relaunchError?: string | null;
  /** A page-level message from the server that is not tied to one field. */
  message?: string | null;
  /** The pasted link, shown while the page waits for the person to ask for it to be read (N11). */
  importLink?: string | null;
  onImport?: () => void;
  /** The box around the message at the top, which the page moves to after a submit: the button is a long scroll below it. */
  answerRef?: Ref<HTMLDivElement>;
}

/** The product that is on Voto already. mine and relaunch are unknown (undefined) when another step found it. */
export interface Already { listingId: string; unclaimed: boolean; mine?: boolean; relaunch?: boolean }

/** A relaunch is offered only where asking for one can succeed. */
const canRelaunch = (a: Already) => !a.unclaimed && a.mine !== false && a.relaunch !== false;

function alreadyWords(a: Already): string {
  if (a.unclaimed) return "Claim it by putting a claim code on your website.";
  if (a.mine === false) return "Someone else launched it.";
  if (a.mine && a.relaunch === false) return "You have submitted it already. You find it in My launches.";
  return "After a material change you can ask a Moderator for a relaunch.";
}

const asOptions = (codes: string[]) => codes.map((value) => ({ value, label: labelOf(value) }));
const iso = (d: string | undefined) => (d ? (d as ISODateString) : undefined);

/** Asks a Moderator for a relaunch after a material change; returns an error message, or null when it was sent (AC-09). */
export async function sendRelaunchRequest(listingId: string, note: string, f: typeof fetch = fetch): Promise<string | null> {
  const res = await f(`/api/v1/listings/${listingId}/relaunch-requests`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) });
  if (res.ok) return null;
  const code = ((await res.json().catch(() => ({}))) as { code?: string }).code;
  if (code === "listing.not_owner") return "Only the Maker who launched this product can ask for a relaunch.";
  if (code === "validation.failed") return "Describe the material change in 1 to 1000 characters.";
  return "The request could not be sent. Please try again.";
}

function formBanner(v: SubmitFormViewProps, p: Record<string, string>, live: boolean, priceOnly: boolean) {
  if (v.state === "import_ready")
    return <Banner status="info" title="Fill in the form from your link?" description={v.importLink ? `We will read ${v.importLink} and fill in what we find. Nothing is read until you ask.` : undefined} endContent={<Button label="Read the page" onClick={v.onImport} />} />;
  if (v.state === "importing") return <Banner status="info" title="Reading your page" description="The form fills in a moment. You can start typing meanwhile." />;
  if (v.state === "import_limited") return <Banner status="warning" title="You have read many pages in a short while." description="Please wait a little, or fill in the form by hand. We kept the link as your website." />;
  if (v.state === "import_failed") return <Banner status="warning" title="We could not read that page." description="We kept the link as your website. Please fill in the rest." />;
  if (v.state === "already_launched" && v.already)
    return (
      <Banner
        status="error"
        title={v.already.unclaimed ? "Voto already made a listing for this product." : "A product launches once on Voto."}
        description={alreadyWords(v.already)}
        endContent={
          <HStack gap={2} wrap="wrap">
            {v.already.unclaimed ? <Button label="Claim it" href={`/claim/${v.already.listingId}`} /> : null}
            {!v.already.unclaimed && v.already.mine === false ? <Button label="It is mine" href={`/claim/${v.already.listingId}`} /> : null}
            {v.already.mine && v.already.relaunch === false ? <Button label="See my launches" href="/me/launches" /> : null}
            <Button label="See the listing" variant="secondary" href={`/listings/${v.already.listingId}`} />
          </HStack>
        }
      />
    );
  if (v.state === "submitted") return <Banner status="success" title={v.message ?? "Submitted."} endContent={<Button label="See my launches" href="/me/launches" />} />;
  if (v.state === "field_errors") return <Banner status="error" title="Some fields need fixing." description={Object.values(p).slice(0, 5).join(" ")} />;
  if (live) return <Banner status="info" title="Your launch is live, so the listing is locked." description="You can still change the listing facts: price, plans, trial, offer, refunds and source repo." />;
  if (priceOnly) return <Banner status="warning" title="The price on your pricing page changed." description="Update the price here so the listing matches." />;
  if (v.message) return <Banner status="error" title={v.message} />;
  return undefined;
}

export function SubmitFormView(v: SubmitFormViewProps) {
  const p = v.problems ?? {};
  const set = (patch: Partial<FormValues>) => v.onChange?.({ ...v.values, ...patch });
  const live = v.state === "live_edit";
  const priceOnly = v.state === "price_update";
  const dayClosed = v.state === "day_move_closed" || live;
  const locked = live; // everything except listing facts
  const submitting = v.state === "submitting";
  const mark = (name: string) => (v.imported?.includes(name) ? "Imported from your link. Check it and change it if needed." : undefined);
  const err = (name: string) => (p[name] ? ({ type: "error", message: p[name] } as const) : undefined);
  const range = dayRange(v.today);
  const { values } = v;
  const showBasics = !priceOnly;

  const importStates: SubmitFormState[] = ["import_ready", "importing", "import_limited", "import_failed"];
  const importBanner = importStates.includes(v.state) ? formBanner(v, p, live, priceOnly) : undefined; // the read-the-page ask sits right above the form
  const banner = importBanner ? undefined : formBanner(v, p, live, priceOnly);

  return (
    <Page me={v.me} banner={banner ? <div ref={v.answerRef} tabIndex={-1} style={{ outline: "none" }}>{banner}</div> : undefined}>
      <Layout
       contentWidth={1120}
        padding={6}
        content={
          <VStack gap={4}>
            <Heading level={1}>{v.saves || live || priceOnly || v.state === "day_move_closed" ? "Edit your listing" : "Your listing"}</Heading>
            {v.state === "already_launched" && v.already && canRelaunch(v.already) ? (
              <Card padding={4}>
                <VStack gap={3}>
                  {v.relaunchSent ? (
                    <Banner status="success" title="Your relaunch request was sent." description="A Moderator will decide. You get a notice with the outcome; if it is approved your relaunch appears in My launches." endContent={<Button label="See my launches" href="/me/launches" />} />
                  ) : (
                    <>
                      <TextArea label="What changed since the first launch?" description="A relaunch needs a material change, such as a new price, new features or a new app." value={v.relaunchNote ?? ""} onChange={v.onRelaunchNoteChange} maxLength={1000} rows={4} isRequired status={v.relaunchError ? { type: "error", message: v.relaunchError } : undefined} />
                      <Button label="Ask for a relaunch" variant="primary" onClick={v.onRelaunch} />
                    </>
                  )}
                </VStack>
              </Card>
            ) : null}
            {importBanner}
            {v.state === "submitted" ? <SubmittedCard values={values} /> : <FormLayout>
              <VStack gap={4}>
                {showBasics ? (
                  <Card padding={6}>
                    <VStack gap={4}>
                      <FormSectionHeader title="Basics" description="What people see first on your listing." />
                      <HStack gap={3} wrap="wrap" vAlign="end">
                        {values.logo_url ? <ProductLogo src={asUrl(values.logo_url)} name={values.name} /> : null}
                        <TextInput label="Logo address" description={mark("logo_url")} value={values.logo_url} onChange={(x) => set({ logo_url: x })} isOptional isDisabled={locked} status={err("logo_url")} />
                      </HStack>
                      <TextInput label="Picture address" labelTooltip="A screenshot or share image of your product, wide rather than tall. It shows on your page and your launch card." description={mark("picture_url")} value={values.picture_url} onChange={(x) => set({ picture_url: x })} isOptional isDisabled={locked} status={err("picture_url")} />
                      <Grid columns={{ minWidth: 260 }} gap={4}>
                        <TextInput label="Name" description={mark("name")} value={values.name} onChange={(x) => set({ name: x })} isRequired isDisabled={locked} status={err("name")} />
                        <TextInput label="Tagline" labelTooltip="One line under the name, up to 70 characters." description={mark("tagline") ?? (values.tagline.length > 60 ? `${values.tagline.length} of 70 characters` : undefined)} value={values.tagline} onChange={(x) => set({ tagline: x })} isOptional isDisabled={locked} status={err("tagline")} />
                        <TextInput label="Website" labelTooltip="Your product's own site. A product with only an app store page can leave this empty." placeholder="https://" description={mark("website_url")} type="url" value={values.website_url} onChange={(x) => set({ website_url: x })} isDisabled={locked} status={err("website_url")} />
                        <TextInput label="App store page" description={mark("app_store_url")} type="url" value={values.app_store_url} onChange={(x) => set({ app_store_url: x })} isOptional isDisabled={locked} status={err("app_store_url")} />
                        <Selector label="Category" description={mark("category")} options={asOptions(CATEGORIES)} value={values.category} onChange={(x) => set({ category: x })} isRequired isDisabled={locked} status={err("category")} />
                        <Selector label="Kind" description={mark("kind")} options={asOptions(KINDS)} value={values.kind} onChange={(x) => set({ kind: x })} isRequired isDisabled={locked} />
                      </Grid>
                      <TextArea label="What it does" description={mark("description")} value={values.description} onChange={(x) => set({ description: x })} maxLength={600} rows={4} isOptional isDisabled={locked} status={err("description")} />
                      <CheckboxList label="Platforms" description={mark("platforms")} value={values.platforms} onChange={(x) => set({ platforms: x })} isRequired isDisabled={locked} status={err("platforms")}>
                        <Grid columns={{ minWidth: 130 }} gap={1}>
                          {PLATFORMS.map((pl) => (
                            <CheckboxListItem key={pl} value={pl} label={labelOf(pl)} />
                          ))}
                        </Grid>
                      </CheckboxList>
                    </VStack>
                  </Card>
                ) : null}
                <Card padding={6}>
                  <VStack gap={4}>
                    <FormSectionHeader title="Pricing" description="What your product costs." help="Plans are shown exactly as you enter them. Keep them in step with your pricing page." />
                    <Selector label="Pricing" description={mark("pricing_model")} options={PRICING_MODELS} value={values.pricing_model || undefined} onChange={(x) => set({ pricing_model: x as FormValues["pricing_model"] })} isRequired status={err("pricing_model")} />
                    {values.plans.map((pl, i) => {
                      const setPlan = (patch: Partial<(typeof values.plans)[number]>) => set({ plans: values.plans.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                      return (
                        <Card key={`plan-${i}`} padding={4} variant="muted">
                          <VStack gap={3}>
                            <Grid columns={{ minWidth: 150 }} gap={3}>
                              <TextInput label={`Plan ${i + 1} name`} description={i === 0 ? mark("plans") : undefined} value={pl.name} onChange={(x) => setPlan({ name: x })} status={err(`plans[${i}].name`)} />
                              <TextInput label={`Plan ${i + 1} price`} value={pl.amount} onChange={(x) => setPlan({ amount: x })} status={err(`plans[${i}].amount_minor`)} />
                              <TextInput label="Currency" value={pl.currency} onChange={(x) => setPlan({ currency: x })} status={err(`plans[${i}].currency`)} />
                              <Selector label="Billed" options={[{ value: "once", label: "Once" }, { value: "month", label: "Every month" }, { value: "year", label: "Every year" }]} value={pl.period} onChange={(x) => setPlan({ period: x as Period })} />
                            </Grid>
                            <HStack gap={2}>
                              <Button label="Remove plan" variant="secondary" size="sm" onClick={() => set({ plans: values.plans.filter((_, j) => j !== i) })} />
                            </HStack>
                          </VStack>
                        </Card>
                      );
                    })}
                    {p.plans ? <FieldStatus type="error" message={p.plans} /> : null}
                    <HStack gap={2}>
                      <Button label="Add a plan" variant="secondary" onClick={() => set({ plans: [...values.plans, { name: "", amount: "", currency: "USD", period: "month" }] })} />
                    </HStack>
                    <Divider />
                    <Grid columns={{ minWidth: 260 }} gap={4}>
                      {isPaid(values.pricing_model) || values.pricing_model === "freemium" ? (
                        <NumberInput label="Free trial days" value={values.free_trial_days ? Number(values.free_trial_days) : null} hasClear onChange={(x) => set({ free_trial_days: x ? String(x) : "" })} min={1} isIntegerOnly isOptional status={err("free_trial_days")} />
                      ) : null}
                      <TextInput label="Pricing page" description={mark("pricing_url")} type="url" value={values.pricing_url} onChange={(x) => set({ pricing_url: x })} isOptional status={err("pricing_url")} />
                      <TextInput label="Refunds" value={values.refunds} onChange={(x) => set({ refunds: x })} isOptional status={err("refunds")} />
                      <TextInput label="Source repo" labelTooltip="If your product is open source: owner/name on GitHub, or a full link." placeholder="owner/name" value={values.source_repo} onChange={(x) => set({ source_repo: x })} isOptional status={err("source_repo")} />
                      <TextInput label="Launch offer" labelTooltip="Shown until its end date." value={values.offer_text} onChange={(x) => set({ offer_text: x })} isOptional status={err("offer.text")} />
                      <DateInput label="Offer ends on" value={iso(values.offer_ends_on)} onChange={(x) => set({ offer_ends_on: x ?? "" })} hasClear isOptional status={err("offer.ends_on")} />
                    </Grid>
                  </VStack>
                </Card>
                {!priceOnly ? (
                  <Card padding={6}>
                    <VStack gap={4}>
                      <FormSectionHeader title="Launch day" description="Votes are sealed until your day ends." help="Your launch goes live at 00:01 Pacific Time on the day you pick. Until two days before it you can still move the day." />
                      <DateInput
                        label="Launch day"
                        description={dayHint(dayClosed, live, range)}
                        value={iso(values.day)}
                        onChange={(x) => set({ day: x ?? "" })}
                        min={iso(range.min)}
                        max={iso(range.max)}
                        isRequired
                        isDisabled={dayClosed}
                        status={err("day")}
                      />
                    </VStack>
                  </Card>
                ) : null}
                <HStack gap={2}>
                  <Button label={v.saves ? "Save changes" : "Submit for launch"} variant="primary" isLoading={submitting} onClick={v.onSubmit} />
                </HStack>
              </VStack>
            </FormLayout>}
          </VStack>
        }
      />
    </Page>
  );
}

/** What was sent, in place of the form: a second press of the submit button would only be refused. */
function SubmittedCard({ values }: { values: FormValues }) {
  const invite = partnerInvite(asUrl(values.website_url), values.name.trim());
  return (
    <Card padding={6}>
      <VStack gap={4}>
      <HStack gap={4} vAlign="center">
        <ProductLogo src={asUrl(values.logo_url)} name={values.name} />
        <VStack gap={1}>
          <Heading level={2}>{values.name}</Heading>
          {values.tagline.trim() ? <Text>{values.tagline}</Text> : null}
          <Text color="secondary" size="sm">You can change the listing, or get the badge for your site, in My launches.</Text>
        </VStack>
      </HStack>
      {invite ? (
        <VStack gap={2} hAlign="start">
          <Text color="secondary" size="sm">{PARTNER_INVITE_TEXT}</Text>
          <Button label={PARTNER_INVITE_LABEL} href={invite} variant="secondary" />
        </VStack>
      ) : null}
      </VStack>
    </Card>
  );
}

function FormSectionHeader({ title, description, help }: { title: string; description: string; help?: string }) {
  return (
    <VStack gap={1}>
      <HStack gap={1} vAlign="center">
        <Heading level={2}>{title}</Heading>
        {help ? <InfoTip content={help} label={`About ${title.toLowerCase()}`} /> : null}
      </HStack>
      <Text color="secondary" size="sm">{description}</Text>
    </VStack>
  );
}

function dayHint(dayClosed: boolean, live: boolean, range: { min: string; max: string }): string {
  if (!dayClosed) return `Pick a day from ${formatPtDay(range.min)} to ${formatPtDay(range.max)}. Your launch goes live at 00:01 Pacific Time.`;
  return live ? "Your launch is live today." : "The day can only be moved until 2 days before it.";
}

function initialState(data: SubmitFormLoaderData): SubmitFormState {
  if (data.edit) {
    if (data.edit.priceOnly) return "price_update";
    if (data.edit.live) return "live_edit";
    return data.edit.dayLocked ? "day_move_closed" : "default";
  }
  if (data.importFailed) return "import_failed";
  if (data.importLink) return "import_ready"; // opening an address never reads anything: the person asks (N11)
  return data.imported.length ? "imported" : "default";
}

/** Browser behaviour: validate on submit then live; talk to the API; map its answers back to the states above. */
export default function SubmitFormRoute() {
  const data = useLoaderData() as SubmitFormLoaderData;
  const [values, setValues] = useState(data.values);
  const [state, setState] = useState<SubmitFormState>(
    initialState(data),
  );
  const [imported, setImported] = useState(data.imported);
  const readLink = (link: string) => {
    setState("importing");
    void importListing(link).then((out) => {
      if (out.kind === "ok") { setValues(out.values); setImported(out.imported); setState("imported"); }
      else if (out.kind === "failed") { setValues((v) => ({ ...v, website_url: isSharedHost(out.website_url) ? "" : out.website_url })); setState("import_failed"); } // a code host or store page is never the product's website
      else setState(out.kind === "limited" ? "import_limited" : "default");
    });
  };
  // Only a link the person just pasted on the link page is read without another click (that click was the ask); a reload, a link
  // someone else sent, or a browser without the record shows the button instead.
  useEffect(() => {
    if (data.importLink && takeImportAsked(data.importLink)) readLink(data.importLink);
  }, [data.importLink]);
  const [touched, setTouched] = useState(false);
  const [serverProblems, setServerProblems] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [already, setAlready] = useState<Already | null>(null);
  const [relaunchNote, setRelaunchNote] = useState("");
  const [relaunchSent, setRelaunchSent] = useState(false);
  const [relaunchError, setRelaunchError] = useState<string | null>(null);
  const live = state === "live_edit" || state === "price_update";
  const edit = data.edit?.canLaunch ? null : data.edit; // a first launch is sent as a submit, with its day
  // The day is sent on its own, and only when the person may still move it and did.
  const [savedDay, setSavedDay] = useState(data.values.day);
  const dayOpen = !!edit?.launchId && !edit.dayLocked && !live;
  const withDay = edit ? dayOpen : !live;
  const problems = touched ? { ...validateForm(values, data.today, { withDay }), ...serverProblems } : serverProblems;
  const send = async (url: string, method: string, body: unknown) => {
    // a lost connection is an answer too: the button must not wait forever with a full form behind it
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .catch(() => Response.json({ message: "Voto did not answer. Check your connection and try again. Nothing you typed is lost." }, { status: 503 }));
    return { res, json: (await res.json().catch(() => ({}))) as { code?: string; message?: string; launch?: { state?: string }; details?: { fields?: Record<string, string>; listing_id?: string; mine?: boolean; relaunch?: boolean } } };
  };
  // The submit button is a long way below the message at the top, so after each answer the page goes to the first field to fix, or to the message.
  const answerRef = useRef<HTMLDivElement>(null);
  const [answers, setAnswers] = useState(0);
  useEffect(() => {
    if (!answers) return;
    const target = document.querySelector<HTMLElement>('main [aria-invalid="true"]') ?? answerRef.current;
    target?.scrollIntoView({ block: "center" });
    target?.focus({ preventScroll: true });
  }, [answers]);
  const submit = async () => {
    await sendForm();
    setAnswers((n) => n + 1);
  };
  const sendForm = async () => {
    setTouched(true);
    setServerProblems({});
    setMessage(null);
    if (Object.keys(validateForm(values, data.today, { withDay })).length) return setState(edit && !dayOpen ? state : "field_errors");
    const before = state;
    setState("submitting");
    // The day first: when it is refused nothing was saved yet, and the person reads why instead of "Listing saved."
    if (edit?.launchId && dayOpen && values.day !== savedDay) {
      const moved = await send(`/api/v1/launches/${edit.launchId}`, "PATCH", { day: values.day });
      if (!moved.res.ok) {
        setServerProblems(moved.json.details?.fields ?? { day: moved.json.message ?? "The launch day could not be moved. Please try again." });
        return setState("field_errors");
      }
      setSavedDay(values.day);
    }
    const { res, json } = edit
      ? await send(`/api/v1/listings/${edit.listingId}`, "PATCH", live ? toFacts(values) : { ...toSubmit(values).listing })
      : await send("/api/v1/listings", "POST", toSubmit(values));
    if (res.ok) {
      // Stay on the page: a toast would vanish with the page change before anyone read it (review 43).
      setMessage(edit ? "Listing saved." : submittedMessage(formatPtDay(values.day), json.launch?.state === "flagged"));
      return setState("submitted");
    }
    setState(before === "submitting" ? "default" : before);
    if (json.code === "validation.failed") {
      setServerProblems(json.details?.fields ?? {});
      return setState(edit && !dayOpen ? before : "field_errors"); // a closed day stays closed
    }
    if (json.code === "product.already_launched" || json.code === "listing.unclaimed") {
      setAlready({ listingId: json.details?.listing_id ?? "", unclaimed: json.code === "listing.unclaimed", mine: json.details?.mine, relaunch: json.details?.relaunch });
      return setState("already_launched");
    }
    if (json.code === "launch.day_move_closed") return setState("day_move_closed");
    setMessage(json.message ?? "The listing could not be saved. Please try again.");
  };
  return (
    <SubmitFormView
      state={state}
      importLink={data.importLink}
      onImport={() => data.importLink && readLink(data.importLink)}
      me={data.me}
      today={data.today}
      values={values}
      onChange={setValues}
      problems={problems}
      saves={!!edit}
      imported={imported}
      already={already}
      message={message}
      onSubmit={submit}
      answerRef={answerRef}
      relaunchNote={relaunchNote}
      onRelaunchNoteChange={setRelaunchNote}
      relaunchSent={relaunchSent}
      relaunchError={relaunchError}
      onRelaunch={async () => {
        if (!already) return;
        const err = await sendRelaunchRequest(already.listingId, relaunchNote.trim());
        setRelaunchError(err);
        setRelaunchSent(!err);
      }}
    />
  );
}
