import { accountsRepo, noticesRepo } from "./accounts";
import type { D1Like } from "./db";
import { launchesRepo } from "./launches";
import { listingsRepo } from "./listings";
import { importHitsRepo, jobsRepo, moderationRepo } from "./moderation";

/** One repository per aggregate behind D1 (T6). Domain code depends on the shape, never on D1. */
export function createRepos(db: D1Like) {
  return { accounts: accountsRepo(db), notices: noticesRepo(db), listings: listingsRepo(db), launches: launchesRepo(db), moderation: moderationRepo(db), jobs: jobsRepo(db), imports: importHitsRepo(db) };
}
export type Repos = ReturnType<typeof createRepos>;
