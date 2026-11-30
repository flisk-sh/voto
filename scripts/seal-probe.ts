// Run the seal probe against a running Voto from outside: `bun scripts/seal-probe.ts https://voto.example`.
// Read-only: it only fetches public pages and the badge, and exits 1 if any count, rank or score shows. It sends no credentials.
import { scanBody } from "../src/domain/seal/scan";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: bun scripts/seal-probe.ts <https://site>");
  process.exit(2);
}
const get = async (path: string) => {
  const res = await fetch(base + path, { redirect: "manual" });
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text() };
};

const board = await get("/api/v1/days/today/board");
const launches = (JSON.parse(board.body).launches ?? []) as { launch_id: string; listing_id: string }[];
const paths = ["/", "/api/v1/days/today/board", ...launches.flatMap((l) => [`/listings/${l.listing_id}`, `/api/v1/listings/${l.listing_id}`, `/badge/${l.listing_id}.svg`, `/api/v1/launches/${l.launch_id}/results`])];
let leaks = 0;
for (const path of paths) {
  const r = await get(path);
  for (const leak of scanBody(r.body, r.type, path)) {
    leaks++;
    console.error(`LEAK ${leak.where}: ${leak.what}`);
  }
}
console.log(`checked ${paths.length} surfaces, ${leaks} leak(s)`);
process.exit(leaks ? 1 : 0);
