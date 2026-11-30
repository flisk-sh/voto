import { Button, Card, FieldStatus, Heading, HStack, RadioList, RadioListItem, Text, TextArea, VStack } from "@astryxdesign/core";
import { useState } from "react";

export type ReportReason = "spam" | "wrong" | "organized_votes";
export type ReportState = "default" | "field_errors" | "sending" | "thanks";

export interface ReportFormProps {
  /** What is reported: a listing (spam or wrong facts), a launch (organized votes), or both when the listing has a launch. */
  target: "listing" | "launch" | "both";
  state?: ReportState;
  /** Start with these values (tests). */
  initialReason?: ReportReason | "";
  initialNote?: string;
  onSubmit?: (reason: ReportReason, note: string) => void | Promise<void>;
  onClose?: () => void;
  /** A page-level problem from the server (not a field error). */
  serverError?: string | null;
}

export const REASONS: { value: ReportReason; label: string; description: string }[] = [
  { value: "spam", label: "Spam", description: "An advert, a copy or a listing with nothing real behind it." },
  { value: "wrong", label: "Wrong facts", description: "The price, links or description are not true." },
  { value: "organized_votes", label: "Organized votes", description: "This launch looks like it is getting votes from a coordinated group." },
];

/** What is missing from a report, as field messages (validation.failed on the form, nothing is sent). */
/** Organized votes are about a launch; the other reasons are about the listing; a page about both offers all of them. */
function reasonFits(target: "both" | "launch" | "listing" | string, reason: string): boolean {
  if (target === "both") return true;
  if (target === "launch") return reason === "organized_votes";
  return reason !== "organized_votes";
}

export function reportErrors(reason: string, note: string): { reason?: string; note?: string } {
  return { ...(reason ? {} : { reason: "Pick a reason." }), ...(note.trim() ? {} : { note: "Write a short note for the Moderators." }) };
}

/**
 * SCR-11. A form on the page, not a dialog: it shows without a script (a dialog opens only from an effect). The note is plain text; the
 * reporter is thanked and told they will hear the outcome once a Moderator decides (AC-24).
 */
export function ReportForm(p: ReportFormProps) {
  const [reason, setReason] = useState<string>(p.initialReason ?? "");
  const [note, setNote] = useState(p.initialNote ?? "");
  const [shown, setShown] = useState(p.state === "field_errors");
  const errors = shown ? reportErrors(reason, note) : {};
  const sending = p.state === "sending";
  const options = REASONS.filter((r) => reasonFits(p.target, r.value));
  const submit = () => {
    if (Object.keys(reportErrors(reason, note)).length) return setShown(true);
    void p.onSubmit?.(reason as ReportReason, note.trim());
  };
  if (p.state === "thanks")
    return (
      <Card padding={5} maxWidth={460}>
        <VStack gap={4}>
          <Heading level={1}>Thank you for the report.</Heading>
          <Text color="secondary">A Moderator will look at it. You will get a notice with the outcome once they decide: dismissed, listing fixed or removed, or a ban review opened.</Text>
          <Button label="Done" onClick={() => p.onClose?.()} />
        </VStack>
      </Card>
    );
  return (
    <Card padding={5} maxWidth={460}>
      <VStack gap={4}>
        <Heading level={1}>{p.target === "launch" ? "Report this launch" : "Report this listing"}</Heading>
        {p.serverError ? <FieldStatus type="error" message={p.serverError} /> : null}
        <RadioList label="Reason" value={reason} onChange={setReason} isRequired status={errors.reason ? { type: "error", message: errors.reason } : undefined}>
          {options.map((o) => (
            <RadioListItem key={o.value} value={o.value} label={o.label} description={o.description} />
          ))}
        </RadioList>
        <TextArea label="Short note" value={note} onChange={setNote} maxLength={500} rows={4} isRequired status={errors.note ? { type: "error", message: errors.note } : undefined} />
        <HStack gap={2} wrap="wrap">
          <Button label="Send report" variant="primary" isLoading={sending} onClick={submit} />
          <Button label="Cancel" variant="secondary" isDisabled={sending} onClick={() => p.onClose?.()} />
        </HStack>
      </VStack>
    </Card>
  );
}
