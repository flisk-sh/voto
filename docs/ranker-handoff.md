# Ranker hand-over

What the Flisk Ranker repository must change so that "launch any product" works, and the order in which the two go live.
This is written for the Ranker repo's owner. It cannot be tested from the Voto repo. Its outcome, formerly acceptance criterion AC-31 of Voto's spec, is a **hand-over item** (owner decision, 2026-11-29: it moved out of spec section 5 into this document); the lines under "Acceptance for the Ranker repo" are the checks to run there.

## The rule (ADR-0013)

Ranker keeps **only products with a GitHub repo**. A product with a website only (no repo) belongs on Voto.

## Order. Do not skip a step.

1. **Voto is live** on its own address and the runbook's "Before launch" steps are done: a person can really sign in, vote and take the vote back (GitHub is enough to launch; see the runbook, "Google sign-in gap"). "Sign-in working" means that hand check on the deployed site, not a green test run: the login contract was checked against login.flisk.si's code on 2026-11-30 (ASK 3, login part closed).
2. **The seed is imported and checked.** Voto reads Ranker's website-only products in batches of 20 on its own tick and saves each as an unclaimed listing. Check, in D1:
   - the `seed` job row is `done` (not `running`, not `dead`);
   - the number of listings with `origin = 'seed'` matches the number of website-only products Ranker serves;
   - three listings opened by hand look right (name, tagline, website, logo).
3. **Only then ship the Ranker change below.**

If Voto is not live, or the seed is not checked, **do not ship the Ranker change**. Making Ranker repo-only before that strands every website-only product: they disappear from Ranker and have no home yet (sad.md section 11, RISK Ranker order).

## What the Ranker repo changes

1. **Keep only GitHub repos.** The product list, the submit form and the API accept a product only when it names a GitHub repo.
2. **A submission with no repo points to Voto, with the link carried over.** Where Ranker now rejects the submission, it shows "Products without a repo launch on Voto" and a button to:

   `https://voto.flisk.si/submit?link=<the link the person gave, URL-encoded>`

   Voto's submit screen opens with that link already in the field. A person who is not signed in is sent through sign-in and comes back to it. The link is a plain address; Ranker must not send anything else (no name, no email).
3. **Send people from each dropped product's old page to Voto.** Voto has **no lookup endpoint** that turns a website into a listing id, so for now the old page links to the Voto board, `https://voto.flisk.si`, and says the product moved to Voto. A direct link per product (`/listings/<listing id>`) needs a lookup endpoint that Voto does not have; asking for one is review ASK 7 and is not built.
4. **Serve two public read endpoints for Voto** (they are read by Voto's tick, free of any key, rate-limited on Ranker's side as it likes):
   - `GET /api/v1/stars?repo=<repo url>` answers `{"stars": <whole number>}`, or `404` when Ranker does not track the repo. Voto reads it once per launch day, right after 00:00 PT, and freezes the value for that day (AC-10).
   - `GET /api/v1/seed?limit=<n>&cursor=<c>` answers `{"items":[{"name","tagline","website_url","logo_url","category"}],"next_cursor":<string or null>}` for website-only products.

   **Checked 2026-11-30 against Ranker's `main`:** neither endpoint exists yet (Ranker serves `/api/repos` with only `slug` and `repo`, and `/api/trending` with the top 100). They are being added to Ranker as written here; Voto's side stays in one file (`src/adapters/ranker/client.ts`). Until they are live, Voto shows no stars for a launch and the seed job retries, then reports itself stuck (both already handled).

## Acceptance for the Ranker repo (AC-31)

- Given someone submits a product with no GitHub repo to Ranker, when the submission is made, then Ranker does not list it and points them to launching it on Voto, with the link carried over (the Voto address above, with `?link=`).
- A product with a GitHub repo is unaffected.
- No Ranker page shows a Voto count or rank: those are sealed until a day ends.

## Edge cases

| Case | What happens |
|---|---|
| Voto not live, or seed unchecked, when the Ranker change is ready | Do not ship the Ranker change. |
| Ranker's seed endpoint is down during the import | The seed job retries on later ticks, then marks itself `dead` and emails the owner. Fix Ranker, then see the runbook, "Seed import stuck". |
| Ranker has no stars for a repo | Voto shows no stars for it (not zero). |
| A Maker submits on Voto a product Ranker already seeded | Voto answers that a listing already exists and offers "Claim it" (AC-09, AC-30). |
