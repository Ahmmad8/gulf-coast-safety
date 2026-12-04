# Product Brief: Gulf Coast Safety Solutions (GCSafetyGroup)

Last audited: 2026-12-02, against `main` at commit `dd2f867`, updated with the Phase 0 verification (PR #8, `DECISIONS.md` D3). The first audit was against `a4dc1fd`.

This file records what the business sells and what the website actually does today. If something is not listed under "Working today," treat it as not built. Update this file whenever a feature changes state.

## The business

Gulf Coast Safety Solutions, a Texas business, sells bilingual (English and Spanish) safety training media for construction, energy and industrial crews. The owner is a working site safety manager and is the final decision maker on every change.

**Business model (locked 2026-12-04, `DECISIONS.md` D22):** GCSG is a premium safety content provider. Each briefing is sold as a downloadable package (MP4, GCSG intro and outro with the one permanent QR code, knowledge check, completion acknowledgment, importable record format, documentation). Completion records go to the customer's safety administrator and GCSG keeps an independent audited copy. GCSG does not provide an LMS or run the customer's training program.

Offers shown on the site today:

1. **Custom branded production packages.** Production Starter at $250 (2 topics, 4 videos) and Production Professional at $400 (4 topics, 8 videos). Leads come in through a Jotform request form. Payment is arranged by quote, not on the site.
2. **Safety training library.** 26 topics and 4 bundles are listed. All 26 are status `planned`. No finished video exists for any of them, and every topic page says so.
3. **Monthly plans.** Crew $299, Company $499, Enterprise $799 per month. These show as a waitlist only. The Stripe subscription links exist in the code but are switched off (`PLANS_LIVE=false`).
4. **Monthly Incident Brief.** A free newsletter signup through a second Jotform form.
5. **Enterprise and consultant partner pages.** Informational pages with request forms. Partner commission terms on the site are labeled "Proposed." No partner agreement exists in the repo.

## Architecture

| Layer | What it is | Where it lives |
|---|---|---|
| Hosting | GitHub Pages, deployed automatically from `main` by the "pages build and deployment" workflow | GitHub repo settings |
| Domain | `gcsafetygroup.com` via the `CNAME` file. DNS is managed at Squarespace | Squarespace (off limits to AI) |
| Front end | One static file, `index.html` (632 lines, about 142 KB), with inline CSS and JavaScript. Hash routing (`#market`, `#p-fall`, and so on). No build step, no framework, no package.json | repo root |
| Catalog | `catalog.json` holds the 26 topics, 4 bundles and pricing. `index.html` also carries an inline copy as a fallback if the file fails to load | repo root |
| Spanish | `i18n-es.js` swaps visible text to Spanish when the visitor picks ES. Loaded with a version query string (`?v=20261202c`) to bust caches | repo root |
| Images | Logo, favicon and share image in `assets/` | repo root |
| Lead capture | Jotform form `263344703498060` (production requests, embedded) and `263351579250055` (Incident Brief). `263363471034049` (free checklist pack on `#checklists`, D20). Other request forms open the visitor's email app addressed to the business inbox (`LEAD_EMAIL` in `index.html`) | Jotform account |
| Payments | Stripe live mode. See "Stripe payment links" below. Website checkout goes through the Supabase `create-checkout` function, hidden behind a test switch | Stripe account |
| Accounts and library | Supabase magic link sign in and 3 deployed Edge Functions. Front end code is on `main`, hidden behind a test switch. Backend source is in `supabase/` (from the Phase 1 PR; before that only on the `platform-backend` branch | Supabase project `upxyzvdaarcdzmkjcklz` |
| Video host | Bunny Stream is the planned host. Not connected. No video IDs exist in `catalog.json` | not set up |
| SEO files | `robots.txt` and a one URL `sitemap.xml` | repo root |

The Supabase key in `index.html` is a publishable (anon) key. It is designed to be public, and the database rules decide what it can read. It is not a secret.

## Working today (verified in this audit)

Verified by serving the repo locally and loading each route in headless Chromium on 2026-12-02. The live domain could not be reached from the audit environment, so the live site itself was not checked.

- All 16 public routes render with zero JavaScript errors: home, market, industries, intel, plans, custom, corporate, partners, about, faq, privacy, a topic page (`#p-fall`), a bundle page (`#b-heights`), an industry page (`#ind-solar`), and the not found page.
- `#admin`, `#cart` and `#account` redirect to home for normal visitors, as intended.
- The library renders 52 topic links (26 topics, shown in more than one place) and labels each one "Sample listing."
- The EN and ES toggle switches page text to Spanish.
- At phone width (375 px) the home page has no horizontal scroll.
- GitHub Pages deployments from `main` succeeded on 2026-12-02 (latest at 12:25 UTC).
- Refund policy page at `#refunds`, linked in the footer (added 2026-12-02, published before legal review by owner decision; English only).
- The production request form is the embedded Jotform. The Incident Brief button opens the second Jotform.

## Stripe payment links (owner checked 2026-12-02)

| Link | Price | Stripe status | On the website? | Sent to anyone? |
|---|---|---|---|---|
| Crew Plan (Monthly) | $299/month | **Deactivated** 2026-12-02 by Claude on the owner's instruction, verified through the Stripe API. It had still been Active until then. Payment volume: none | URL is in the page source (`PLAN_LINKS`), button hidden by `PLANS_LIVE=false` | No |
| Company Plan (Monthly) | $499/month | **Deactivated** (same) | Same | No |
| Enterprise Plan (Monthly) | $799/month | **Deactivated** (same) | Same | No |
| 2 Safety Topics, 4 Custom Videos (EN and ES) | $250 | **Live mode, Active. Not for customer use** until payment and fulfillment are verified (`DECISIONS.md` D3, item 1b) | No. Never appeared in the repo history | No |
| 4 Safety Topics, 8 Custom Videos (EN and ES) | $400 | **Live mode, Active. Not for customer use** (same) | No. Never appeared in the repo history | No |
| Custom safety training videos | Customer chooses | Deactivated | No | No |

The Sandbox (test mode) account has 0 payment links. Payment volume on every link: none. The Stripe customer portal URL (`PORTAL`) in the page source reuses the $250 link's token and is probably not a working portal link (UNKNOWN, `DECISIONS.md` D3). The $250 and $400 links stay active in Stripe; changing them needs separate owner approval.

The 3 plan URLs in the page source open working live checkout pages: Crew $299, Company $499, Enterprise $799 per month (owner screenshots 8:21 and 8:22, 2026-12-02). Until 2026-12-02 anyone reading the page source could subscribe; all 3 are now inactive (Stripe API). The $250 and $400 package links redirect buyers to a Google Form after payment.

## Built but switched off

These exist in code and are hidden from customers. They are not live features.

| Feature | Switch | State |
|---|---|---|
| Monthly plan buttons, Stripe Payment Links and billing portal link | `PLANS_LIVE=false` in `index.html` | Buttons hidden, plans page shows a waitlist. The 3 Stripe links are deactivated (2026-12-02) |
| Cart, sign in, Stripe Checkout, customer library | `MARKET_LIVE=false`. Testers can turn it on in their own browser with `?market=1` and off with `?market=0` | Test mode only, intentionally (see `DECISIONS.md` D1). Calls the deployed Supabase functions |
| Supabase Edge Functions `create-checkout`, `stripe-webhook`, `video-access` | Server side checks: products must be `live`; plans need the server secret `PLANS_LIVE="true"` | Deployed (owner screenshot 2026-12-02), 0 requests recorded |
| Product page player | Only for products not marked sample | A simulated player with captions and a 30 second lock, not real video. Shows "Preview in production" for all 26 topics today |
| Admin "Control center" (videos, bundles, orders, customers, requests, pricing) | Route always redirects to home | Unreachable. It only saves to the visitor's own browser storage, plus a `claude.use('db')` hook left over from an earlier artifact build that does nothing on GitHub Pages |

## Planned or incomplete

- **Video production.** 0 of 26 library topics have a finished video.
- **Backend source control.** Database schema and function source sit on the `platform-backend` branch. That branch is not merged, is based on an older `main`, and would remove the logo assets and the test switch if merged as is. _[Phase 1 (D5): the backend source and its payment-integrity fixes are in the Phase 1 PR, with 32 local tests. Not deployed.]_
- **Video host.** Bunny Stream is planned and not set up. Needed before any preview or paid video can play.
- **Real preview button.** The front end listens for a preview click that calls the backend, but no page renders that button yet.
- **Privacy policy.** Labeled draft on the site. No terms of service page exists. Both need the owner's legal review.
- **Partner program.** Terms are proposals only.
- **SEO.** Hash routing means search engines see one URL. The sitemap lists only the home page.

## Unknown or unverified

- ~~Whether the deployed function code matches the repository.~~ Resolved 2026-12-02: Phase 1 bundles deployed from `supabase/dist/` with fingerprints (D6).
- ~~Whether the saved `STRIPE_SECRET_KEY` is a test or live key.~~ Resolved 2026-12-02: test key (the only order's session id starts `cs_test_`; D6).
- Whether the billing portal URL works. Probably not (D3).
- Whether the Google Form that $250 and $400 buyers are sent to works and what it collects.
- Whether the OSHA Top 10 figures on the intel page match osha.gov/top10.

## Resolved by Phase 0 (D3, 2026-12-02)

- **Database tables:** all 8 present, `products` has 26 rows. OWNER-REPORTED (screenshots).
- **Supabase secrets:** 9 names. VERIFIED (names only, through the Supabase API).
  - Set: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, plus 7 Supabase defaults.
  - Missing and needed by a feature: `PLANS_LIVE` and `PLAN_PRICES` (plan checkout; missing keeps plans closed, as intended), `BUNNY_LIBRARY_ID` and `BUNNY_TOKEN_KEY` (video playback; no video host yet).
  - Not set but covered by code defaults: `SITE_URL` (defaults to `https://gcsafetygroup.com`) and `BOTH_LANG_CENTS` (defaults to 2500).
- **Stripe webhook:** live mode has none. Sandbox has 1 active endpoint at `.../functions/v1/stripe-webhook`, listening to the 5 events the code handles. OWNER-REPORTED (screenshots).
- **Function deployment:** 3 functions active, versions and timestamps recorded. VERIFIED (Supabase API).

## Other owner answers (2026-12-02)

- **Presenter.** No fixed presenter name or face (owner decision, 2026-12-03, see D9). The site says "your AI presenter" and clients choose the look, name and voice. Artwork shows presenters of different backgrounds so no one expects one person. Do not name the production tools on the site or in docs; the owner treats them as confidential.
- **Lead flow.** The owner plans to send prospects from email campaigns to the website instead of YouTube links.

- **Business location.** The city is shown on the live website (footer and privacy page, `index.html` lines 227 and 458, plus `i18n-es.js` line 11) and in the public git history. Removed from this brief on 2026-12-02 because public disclosure in the docs was never approved. Whether to keep it on the site is an owner decision, and changing the site is a code change.

Owner rule: nothing goes live (payments, accounts, subscriptions) until the owner approves it in writing.
