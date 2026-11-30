import { Text, useToast } from "@astryxdesign/core";
import { useState } from "react";
import { useLoaderData } from "react-router";
import { Page } from "../components/page";
import { ReportForm, type ReportReason, type ReportState } from "../components/report-dialog";
import type { Me } from "../context";

export interface ReportLoaderData { me: Me; listing: { id: string; name: string }; launchId: string | null }

/** Sends the report; returns an error message, or null when it was saved (AC-24). */
export async function sendReport(body: { listing_id: string | null; launch_id: string | null; reason: ReportReason; note: string }, f: typeof fetch = fetch): Promise<string | null> {
  const res = await f("/api/v1/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  return res.status === 429 ? "You have sent many reports today. Please try again tomorrow." : "The report could not be sent. Please try again.";
}

export function ReportView({ data, state, serverError, onSubmit, onClose }: { data: ReportLoaderData; state: ReportState; serverError?: string | null; onSubmit?: (r: ReportReason, n: string) => void | Promise<void>; onClose?: () => void }) {
  return (
    <Page me={data.me}>
      <Text weight="bold">{data.listing.name}</Text>
      <ReportForm target={data.launchId ? "both" : "listing"} state={state} serverError={serverError} onSubmit={onSubmit} onClose={onClose} />
    </Page>
  );
}

export default function ReportRoute() {
  const data = useLoaderData() as ReportLoaderData;
  const toast = useToast();
  const [state, setState] = useState<ReportState>("default");
  const [error, setError] = useState<string | null>(null);
  const back = () => window.location.assign(`/listings/${data.listing.id}`);
  return (
    <ReportView
      data={data}
      state={state}
      serverError={error}
      onClose={back}
      onSubmit={async (reason, note) => {
        setState("sending");
        const err = await sendReport(reason === "organized_votes" ? { listing_id: null, launch_id: data.launchId, reason, note } : { listing_id: data.listing.id, launch_id: null, reason, note });
        if (err) {
          setError(err);
          setState("default");
        } else {
          toast({ body: "Report sent." });
          setState("thanks");
        }
      }}
    />
  );
}
