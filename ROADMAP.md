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

## Phase 0: Process and safety (next)

| # | Item | Status | Owner approval |
|---|---|---|---|
| 0.1 | Adopt this protocol and the four docs | Partial (this PR) | Merge this PR |
| 0.2 | Turn on branch protection for `main` (require a PR before merge). Today `main` is unprotected and 11 commits since PR #6 went straight to `main` | Not started | Owner does this in GitHub settings |
| 0.3 | Add a repeatable smoke test script (load each route, fail on JS errors) so every PR reports the same checks | Not started | No |
| 0.4 | Decide what to do with the 6 `backup-*` branches and the stale `add-website`, `cleanup`, `custom-domain`, `fix-send-timeout`, `jotform-requests`, `catalog-json`, `staging-fixes` branches | Not started | Yes, deleting branches |

## Phase 1: Sell what exists (custom production)

| # | Item | Status | Owner approval |
|---|---|---|---|
| 1.1 | Confirm the Jotform production form delivers to the business inbox and send one test submission | Not started | No |
| 1.2 | Finish the privacy policy and add terms of service | Partial (draft only) | Yes, legal |
| 1.3 | Real pages per route for SEO (or prerendered HTML) and a full sitemap | Not started | Yes, major change |
| 1.4 | Add sample work (a real finished video or clip) once one exists | Not started | Yes |

## Phase 2: Library and marketplace

| # | Item | Status | Owner approval |
|---|---|---|---|
| 2.1 | Produce the first library videos and mark them `live` in `catalog.json` | Not started (0 of 26) | Yes |
| 2.2 | Set up Bunny Stream and store video IDs | Not started | Yes, paid service |
| 2.3 | Rebase `platform-backend` onto current `main` without losing the logo assets, then review it through a PR | Partial (code exists, unmerged) | Yes |
| 2.4 | Confirm which Supabase migrations and functions are deployed; deploy with test Stripe keys only | Unknown | Yes |
| 2.5 | End to end test in Stripe test mode: sign in, buy, webhook, library shows the topic, video plays | Not started | Yes |
| 2.6 | Flip `MARKET_LIVE` to true | Off | Yes, payment |
| 2.7 | Replace or delete the browser-only admin panel | Off | Yes |

## Phase 3: Monthly plans

| # | Item | Status | Owner approval |
|---|---|---|---|
| 3.1 | Confirm the 3 Stripe Payment Links are live mode and priced $299, $499, $799 | Unknown | Yes, payment |
| 3.2 | Training records dashboard, QR quiz and sign in sheet promised in the plan lists | Not started | Yes |
| 3.3 | Flip `PLANS_LIVE` to true only once a subscriber can watch the library | Off | Yes, payment |

## Phase 4: Partners

| # | Item | Status | Owner approval |
|---|---|---|---|
| 4.1 | Final partner terms (all current terms are "Proposed") | Not started | Yes, legal |
| 4.2 | Referral links and partner dashboard | Not started | Yes |
