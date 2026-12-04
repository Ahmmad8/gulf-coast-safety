# Roadmap

Status as of 2026-12-02. Each item needs a work order approved by the owner before Claude starts it (see `AI-TEAM-PROTOCOL.md`). Order is a recommendation, not a commitment.

Status key: **Done**, **Off** (built, switched off), **Partial**, **Not started**.

## Done

- Static site on GitHub Pages at gcsafetygroup.com (PR #1, #5).
- Production request form through Jotform (PR #4).
- Library catalog moved to `catalog.json`, Spanish site through `i18n-es.js`.
- Honest labeling: every library topic marked as a sample listing, plans moved to a waitlist.
- Incident Brief signup through Jotform.
- Logo, favicon and share image.

## Phase 0: Process and safety (done, PR #7 and PR #8)

| # | Item | Status | Owner approval |
|---|---|---|---|
| 0.1 | Adopt this protocol and the four docs | Done: PR #7 merged 2026-12-02 | n/a |
| 0.1b | Phase 0 environment verification (`DECISIONS.md` D3) | Done: PR #8 merged 2026-12-02 (`2043c29`) | n/a |
| 0.2 | Branch protection for `main` | Done 2026-12-02 by the owner: ruleset "Protect main" active (require PR, block force pushes, restrict deletions). Verified through the GitHub API. Before this, `main` was unprotected and 11 commits after PR #6 went straight to `main` | n/a |
| 0.3 | Add a repeatable smoke test script (load each route, fail on JS errors) so every PR reports the same checks | Not started | No |
| 0.4 | Decide what to do with the 6 `backup-*` branches and the stale `add-website`, `cleanup`, `custom-domain`, `fix-send-timeout`, `jotform-requests`, `catalog-json`, `staging-fixes` branches | Not started | Yes, deleting branches |

## Phase 1: Sell what exists (custom production)

| # | Item | Status | Owner approval |
|---|---|---|---|
| 1.1 | Confirm the Jotform production form delivers to the business inbox and send one test submission | Not started | No |
| 1.2 | Finish the privacy policy and add terms of service. Include: the backend stores the payer's email in `payment_reviews` for payment reconciliation (admin-only) | Partial (draft only) | Yes, legal |
| 1.2b | Refund policy | Published 2026-12-02 at `#refunds` by owner decision, **before legal review**. Next: lawyer review, then update the page if needed. Spanish version not yet written | Partial: live, unreviewed | Yes, legal |
| 1.3 | Real pages per route for SEO (or prerendered HTML) and a full sitemap | Not started | Yes, major change |
| 1.4 | Add sample work (a real finished video or clip) once one exists | Not started | Yes |

## Phase 2: Library and marketplace

| # | Item | Status | Owner approval |
|---|---|---|---|
| 2.1 | Produce the first library videos and mark them `live` in `catalog.json` | Not started (0 of 26) | Yes |
| 2.2 | Set up Bunny Stream and store video IDs | Not started | Yes, paid service |
| 2.3 | Bring the backend source into `main` and fix payment integrity (Phase 1: R1, R2, R3, R9, R10, language checks) | Done in PR #11 (latest commit `386bfec`), pending owner merge. 40 of 40 local backend tests pass, including the review corrections. See `DECISIONS.md` D5 | Owner merges |
| 2.3b | Deploy Phase 1 to Supabase and add refund and dispute events to the Sandbox webhook | Done 2026-12-02: backup, migration, 3 functions deployed and verified; Sandbox webhook listens to 9 events (`DECISIONS.md` D6). A Sandbox test event against the new code was not performed (needs the Stripe CLI on a computer) | Optional later: run the test event |
| 2.3c | Decide R4 (repeated checkout safeguard), R5 (buying a topic already owned), the preview JWT setting, and the billing portal link | Analysis in D5. Not decided | Yes |
| 2.4 | Backend environment. Confirmed in Phase 0 (`DECISIONS.md` D3): 3 functions deployed and active, all 8 tables present, secret names known, live mode has no webhook and Sandbox has 1 matching webhook. Still open: (a) whether the saved Stripe key is test or live, (b) byte-level match of deployed code with `platform-backend`, (c) the missing secrets `BUNNY_LIBRARY_ID` and `BUNNY_TOKEN_KEY` before any video plays, and `PLANS_LIVE` and `PLAN_PRICES` only when plans reopen | Partial | Yes |
| 2.5 | End to end test in Stripe test mode (Sandbox), never with live keys: sign in, buy, webhook, library shows the topic, video plays | Not started | Yes |
| 2.6 | Flip `MARKET_LIVE` to true | Off | Yes, payment |
| 2.7 | Replace or delete the browser-only admin panel | Off | Yes |
| 2.8 | Wire a real preview button to `video-access` (the backend supports previews; no page renders the button) | Not started | Yes |
| 2.9 | Individual video sales and made-to-order model: discovery done, see `DECISIONS.md` D2. No work order yet | Planning | Yes, payment and legal |

## Phase 3: Monthly plans

Monthly plans stay closed until the library and customer experience are ready and the owner approves activation in writing.

| # | Item | Status | Owner approval |
|---|---|---|---|
| 3.1 | Deactivate the 3 live Stripe plan links ($299, $499, $799) | Done 2026-12-02: deactivated by Claude on the owner's instruction, verified through the Stripe API | n/a |
| 3.2 | ~~Training records dashboard~~ replaced by D22: lightweight completion portal behind the one permanent QR code, records delivered to the customer's safety administrator in an importable format, GCSG keeps its own audited copy. No customer LMS or dashboard | Not started. Needs the 5 open decisions in D22 | Yes |
| 3.3 | Decide how plans will be sold when they reopen: reactivate the Payment Links, or sell through `create-checkout` (which checks the server secret `PLANS_LIVE`) so no payment URL sits in the page source | Not started | Yes, payment |
| 3.4 | Reopen plans: flip `PLANS_LIVE` and reactivate or replace the Stripe plans, only once a subscriber can watch the library | Off | Yes, payment |

## Phase 4: Partners

| # | Item | Status | Owner approval |
|---|---|---|---|
| 4.1 | Final partner terms (all current terms are "Proposed") | Not started | Yes, legal |
| 4.2 | Referral links and partner dashboard | Not started | Yes |
