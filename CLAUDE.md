# CLAUDE.md

Instructions for Claude working in this repo. Read `PRODUCT_BRIEF.md` for what exists, `AI-TEAM-PROTOCOL.md` for how work flows, `ROADMAP.md` for what is next, and `DECISIONS.md` for why existing choices were made. When ChatGPT asks why something exists, answer with evidence under the "Ask why first" process and record the answer in `DECISIONS.md`. Do not change existing behavior just because a review suggests it; change it only through an owner approved work order.

## What this repo is

The public website for Gulf Coast Safety Solutions at gcsafetygroup.com. A static site served by GitHub Pages from `main`. Every merge to `main` goes live within minutes.

- `index.html`: the whole app. Inline CSS, inline JS, hash router (`render()` and the `V.<route>` view functions), data constants near the top of the script.
- `toolbox.json`: Coffee & Toolbox talks (see D16). Every fact must link to its source. Check it with `python3 tools/check_toolbox.py`.
- `catalog.json`: library topics, bundles and prices. Edit this to add or change a topic; no code change needed. Keep the inline `DEMO` list in `index.html` in step as the fallback.
- `i18n-es.js`: Spanish text. Exact phrases go in `D`, phrases with numbers in `P`. Bump the `?v=` query on its `<script>` tag in `index.html` whenever you change it.
- `assets/`: logo, favicon, share image.
- `CNAME`: the custom domain. Do not touch.

There is no build step and no package manager for the website.

Backend (Supabase): `supabase/migrations/` (database), `supabase/functions/` (each function has `handler.ts` with the logic and `index.ts` that connects Stripe and Supabase; shared rules in `_shared/`). Backend tests: `supabase/tests/run.sh` (needs Deno 2 and PostgreSQL 16; starts a throwaway local database). These tests do not cover the Supabase platform or real Stripe delivery. Never apply `supabase/tests/auth_stub.sql` or `grants.sql` to Supabase.

## Switches in index.html

| Constant | Now | Meaning |
|---|---|---|
| `PLANS_LIVE` | `false` | Shows Stripe subscription links when true |
| `MARKET_LIVE` | `false` | Shows cart, sign in, checkout and library to everyone when true |
| `LEAD_EMAIL` | business inbox | Where mailto request forms go |
| `JOTFORM` | form id | Embedded production request form |

Never flip `PLANS_LIVE` or `MARKET_LIVE`, or change a price, without the owner's written approval.

## How to test a change

1. `python3 -m http.server 8765` from the repo root.
2. Load these routes in Playwright and check for zero `pageerror` events: `#home #market #industries #intel #plans #custom #corporate #partners #about #faq #privacy #p-fall #b-heights #ind-solar #nope`.
3. Confirm `#admin`, `#cart` and `#account` redirect to `#home`.
4. Click the ES button and confirm text switches.
5. At 375 px width, confirm no horizontal scroll.
6. Report every check and its result in the PR. If you could not run a check, say so.

The live domain is not reachable from Claude's cloud sandbox, so production checks are for the owner or ChatGPT.

## Automated runs (D19)

Two scheduled tasks run on this repo. Their rules here override "Never push to main" and "Open a PR" only where stated.

- **Daily Coffee & Toolbox talk.** Adds at most 1 new talk to the top of the `talks` list in `toolbox.json`, following the D16 content rules. It may merge its own PR without the owner **only if** the PR changes `toolbox.json` and nothing else, and `python3 tools/check_toolbox.py toolbox.json --base <main copy>` prints OK. Published talks are never edited or removed by the run; only the owner does that. If no story can be checked against its original source, the run publishes nothing.
- **Weekly OSHA standards check.** Compares the site's OSHA facts (`TOP10`, the intel page, catalog `standard` fields, FAQ, toolbox `std` lines) with OSHA and Federal Register sources from the past week. If something is out of date it opens a PR with sources and **does not merge**; the owner decides. If nothing changed it opens nothing and reports what it checked.
- Both runs: never touch prices, `PLANS_LIVE`, `MARKET_LIVE`, legal text, DNS, `CNAME`, Stripe or Supabase.

## Rules

- Work on a feature branch from the latest `main`. Open a PR. Never push to `main`.
- Follow the PR report template in `AI-TEAM-PROTOCOL.md`.
- Never edit DNS, Squarespace settings or `CNAME`.
- Never write the owner's last name, personal details or any secret into the repo, commits or PRs. The Supabase publishable key already in `index.html` is public by design; Stripe secret keys, webhook secrets and Bunny keys are not and belong only in Supabase secrets.
- Never claim a feature works without a test that shows it. Never invent customers, testimonials, certifications or agreements on the site.
- Keep the site's honest labels ("Sample listing," "Draft," "Proposed") until the thing they describe is real and the owner approves the change.
- Ask the owner before anything involving payment, legal text, paid services, production data or deleting branches.
- Do not merge `platform-backend` as is: it is based on an older `main` and would delete the logo assets and the market test switch. Its backend files were brought into `main` by the Phase 1 PR; keep the branch until the owner decides.
- Never deploy functions, apply migrations or change Stripe settings without the owner's separate approval (see `docs/PHASE-1-DEPLOYMENT-PROPOSAL.md`).
