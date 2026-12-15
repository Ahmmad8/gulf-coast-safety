# Decisions

Explanations for implementation choices that may look incomplete or unusual. Written by Claude under the "Ask why first" process in `AI-TEAM-PROTOCOL.md`. Each claim cites its evidence. Anything not verified is marked **unknown**.

## D1. Marketplace feature switch (`MARKET_LIVE`)

Status: **intentional, keep as is for now.** Recorded 2026-12-02.

**Where:** `index.html`, the `MARKET_LIVE`, `MARKET` and `SHOP` constants, and the marketplace block near the end of the script.

### 1. Why was it built this way?

Commit `f82bc09` (2026-12-02) added sign in, cart, Stripe Checkout and the customer library at once, with the switch off. Its message says: "Customers see no change (MARKET_LIVE=false). Adding ?market=1 to the address turns on test mode." The goal was to put the whole purchase flow on the real domain, so it could be tested end to end, without customers seeing it.

### 2. What problem does it solve?

- **Business:** 0 of 26 library topics have a finished video (`catalog.json`, all `planned`). Showing a cart for videos that don't exist would mislead customers.
- **Technical:** Supabase sign in links and Stripe return URLs have to point at the real domain (`emailRedirectTo: location.origin + '/?market=1#account'`). Testing on the live domain needs the code on the live domain. A per-browser test switch allows that without a separate staging site.

### 3. Intentional, from an earlier phase?

Yes. It was added in the same session that moved plans to a waitlist (commit `72432ec`, which records owner approval on 2026-12-02 to take the plans off the site while the library is built). The owner confirmed on 2026-12-02 that nothing should be live right now. Whether the owner specifically approved the `?market=1` test mode is **unknown**: no written approval for that exact feature appears in the repo.

### 4. What happens when it is switched on?

Setting `MARKET_LIVE=true` (or visiting with `?market=1`, which only affects that one browser) does this:

- Shows the cart icon and account avatar.
- Opens the `#cart`, `#checkout` and `#account` routes, which otherwise redirect home.
- Turns "Request this topic" buttons into add-to-cart.
- Checkout calls the Supabase function `create-checkout` and redirects to Stripe.
- `#account` sends a one time sign in link by email and shows owned topics, orders and plan status from Supabase.

### 5. Does switching it on expose unfinished work or create risk?

- **Unfinished work:** yes. Customers would see a cart for 26 topics with no video. Based on the backend code (point 6), checkout should refuse them, so the visible result would be an error, not a charge.
- **Security:** the front end switch is **not** a security control. Anyone can add `?market=1` today. Protection has to come from the backend.
- **Payment risk outside this switch:** the 3 monthly plan Stripe Payment Links (`PLAN_LINKS`) and the billing portal link sit in the page source as plain URLs. Hiding them with `PLANS_LIVE=false` does not stop someone who reads the source from opening them. Stripe mode is **confirmed live** (see the 2026-12-02 check below). A person who opens one of these links from the source can subscribe and be charged for a plan whose library does not exist. _[Superseded 2026-12-02 by D3: the 3 plan links were deactivated through the Stripe API on the owner's instruction and verified inactive; see D3 item G.]_

### 6. Safeguards independent of the switch

These are in the code on the `platform-backend` branch (commits `93d6b34`, `4109ad7`):

| Safeguard | Where |
|---|---|
| Checkout refuses if Stripe keys are missing (503) | `create-checkout` line 25 |
| Checkout requires a signed in user (401) | `create-checkout` line 30 |
| Only products with status `live` can be bought; bundles only if every topic is live | `create-checkout` lines 72, 80 |
| Plan checkout refuses unless the server secret `PLANS_LIVE` is `"true"` | `create-checkout` line 45 |
| Prices come from the database, not the browser | `create-checkout` line 61 |
| Videos play only for `live` products, and full videos only for buyers or active subscribers, through links that expire | `video-access` lines 38, 50 to 59 |
| Stripe webhook verifies the signature and processes each event once | `stripe-webhook` lines 70, 75 |
| Database rules let a customer read only their own orders, entitlements and subscription; video IDs are server only | `supabase/migrations/20261202000000_init.sql` |

**Supabase check, 2026-12-02 (owner screenshot of Edge Functions, project "GcSafety", branch main):** `create-checkout`, `stripe-webhook` and `video-access` are deployed, all updated "5 hours ago," with no requests recorded.

Still **unknown**: whether the deployed code is identical to the `platform-backend` branch (the dashboard list does not show code), whether the database migrations ran, and which secrets (Stripe keys, webhook secret, Bunny keys, `PLANS_LIVE`) are set. Until those are checked, the safeguards above are expected, not verified. None of them covers the Stripe Payment Links in point 5, because those links skip the backend entirely. _[Superseded 2026-12-02 by D3: all 8 tables present (owner-reported) and secret names verified; see D3 items A and E. The byte-level code match remains unknown; see D3 item B.]_

### Open items for review

- Functions deployed: **confirmed** 2026-12-02. Code match with `platform-backend`, migrations and secrets: **unknown.** _[Superseded 2026-12-02 by D3: tables present, secret names verified, code match still unknown with strong timestamp evidence; see D3 items A, B and E.]_
- ~~Decide whether the plan Payment Links should stay active while plans are closed.~~ Reported resolved 2026-12-02, but the Phase 0 recheck (D3) found all 3 still Active. **Reopened.** _[Superseded 2026-12-02 by D3: after the recheck, the 3 plan links were deactivated through the Stripe API on the owner's instruction and verified inactive. Current status: resolved; see D3 item G.]_ Whether the URLs should also come out of the site source is for ChatGPT to classify and the owner to decide.

### Stripe check, 2026-12-02 (owner screenshots)

- **Sandbox (test mode):** 0 payment links.
- **Live mode:** 5 active links and 1 deactivated.
  - Crew Plan (Monthly), $299/month: **Active**
  - Company Plan (Monthly), $499/month: **Active**
  - Enterprise Plan (Monthly), $799/month: **Active**
  - 4 Safety Topics, 8 Custom Videos (English and Spanish), $400: Active
  - 2 Safety Topics, 4 Custom Videos (English and Spanish), $250: Active
  - Custom safety training videos, customer chooses price: Deactivated
- Payment volume on every link: none.
- The site source holds 3 `buy.stripe.com` links (`PLAN_LINKS`). Whether those 3 URLs are exactly the 3 plan links above is **unknown**: the screenshots do not show the URLs. The $250 and $400 links do not appear in the site source. _[Superseded 2026-12-02 by D3: the Stripe API matched all 3 URLs exactly; see D3 item H.]_
- This corrects the owner's earlier belief that the links were test mode.

### Action taken, 2026-12-02

The owner deactivated the 3 monthly plan Payment Links (Crew, Company, Enterprise) in the live Stripe dashboard. Reported by the owner; not independently verified by Claude. Anyone opening those URLs should now see that the link is no longer available. To reopen plans later, reactivate them in Stripe and flip `PLANS_LIVE` only with the owner's written approval. The $250 and $400 production package links stay active in Stripe. Owner confirmed on 2026-12-02 that they are not sent to anyone and are not on the site. The owner plans to send prospects to the website instead of using these links directly.

**Correction (Phase 0 recheck, 2026-12-02 8:20 to 8:22):** the live payment links list shows Crew, Company and Enterprise as **Active**, and all 3 URLs from the site source open working live checkout pages. The earlier deactivation did not take effect. See D3, items G and H.

## D2. Individual video sales and the made-to-order idea

Status: **discovery only, no code changed.** Recorded 2026-12-02. For ChatGPT to evaluate and classify; owner decides.

Backend line numbers refer to the `platform-backend` branch (`supabase/functions/*/index.ts`, `supabase/migrations/20261202000000_init.sql`). Front end line numbers refer to `index.html` on `main`.

### Verified facts (from code and owner checks)

**Previews**

- The real preview path is `video-access` with `mode: "preview"` (lines 42 to 45). It returns a signed player link for the `bunny_preview_id` stored per topic and language in `product_media`.
- Previews need **no sign in and no payment**. The sign in check only starts at line 47, after the preview branch returns.
- Previews only play for products with status `live` (line 38). A topic that is not `live` cannot show a preview either.
- **Nothing limits a preview to 30 seconds.** The preview is a separate video file, and it is as long as whatever clip is uploaded. The `60 * 30` on line 44 is a **30 minute link expiry**, not a 30 second clip. The 30 second length is only the intended design.
- **No page renders a real preview button.** The front end listens for a `data-act=preview` click (`index.html` marketplace block), but no view outputs that button.
- The player on topic pages (`index.html:497` to `502`) is a **simulated player**: it moves a progress bar, shows sample captions and locks at "30 seconds" of a fake timer. It plays no video. Commit `78b6822` switched it off for sample listings, so all 26 topics show "Preview in production."

**The `live` restriction**

- `create-checkout` says on lines 2 and 3: "Only products marked live (finished video files exist) can be bought." It is enforced on line 72 (single topics) and line 80 (bundles: every topic must be live).
- `video-access` enforces it again on line 38 for both previews and full videos.
- **The database does not enforce it.** No constraint or trigger ties orders or entitlements to product status. The webhook (`recordPurchase`, lines 14 to 46) grants access for whatever the checkout session lists, without checking status again. That is safe today only because `create-checkout` is the only code that builds those sessions.
- Database rules stop customers from changing it: only admins can write `products` (`products_admin` policy). Orders and entitlements have no insert policy, so only the server writes them.

**Orders and fulfillment**

- `orders.status` is free text with default `'paid'` and no allowed list. It could hold a value like `production_pending`, but no code sets or reads anything except `'paid'`.
- Access is granted **at payment**: the webhook writes the entitlement right away (lines 40 to 45).
- Video files attach to a **topic and language** (`product_media`), not to an order or a customer. Once a topic is finished and marked `live`, every buyer of that topic can watch it.
- **No code sends email** to customers when a video becomes available. A buyer would only see it by signing in at `#account`.
- **No refund handling.** The webhook handles `checkout.session.completed`, `checkout.session.async_payment_succeeded` and subscription events only (lines 79 to 89). A refunded customer keeps access.

**Stripe**

- Only 3 `buy.stripe.com` URLs have ever appeared in the repo: the 3 plan links (`git log -S`). The $250 and $400 package links were created directly in Stripe.
- The site promises custom production "1 to 2 business days after payment and your logo."
- `create-checkout` builds a Stripe Checkout page on request and returns its URL (lines 90 to 99). **This path puts no payment URL in the page source.**

**Video host pricing (public sources, not a quote)**

- Bunny Stream: storage $0.01 per GB per region, delivery about $0.005 to $0.01 per GB in North America, standard encoding free. A third party review reports a $1 monthly minimum. Sources: [bunny.net/pricing/stream](https://bunny.net/pricing/stream/), [docs.bunny.net/stream/pricing](https://docs.bunny.net/stream/pricing), [swarmify.com review](https://swarmify.com/blog/bunny-stream-review/).
- **Estimate, not verified:** 26 topics in 2 languages at about 8 minutes is 52 videos. At roughly 0.3 to 0.5 GB each, that is 15 to 25 GB, under $1 a month to store. 1,000 full plays of about 0.4 GB each is about 400 GB, roughly $2 to $4. Check current rates at bunny.net before deciding.

### Unknowns

_Status of the first 3 items as of Phase 0 is in D3. The list below is kept as originally written._

- Whether the deployed functions match the `platform-backend` source. _[Superseded 2026-12-02 by D3: still unknown at byte level; timestamps match; D3 item B.]_
- Whether the database tables exist and which secrets are set, including whether the Stripe key in Supabase is test or live. _[Superseded 2026-12-02 by D3: tables present, secret names verified; key mode still unknown; D3 items A, D and E.]_
- Whether a Stripe webhook endpoint is configured. _[Superseded 2026-12-02 by D3: none in live mode; 1 in Sandbox matching the code; D3 item C.]_
- Why the $250 and $400 links were created and what they were meant for.
- Whether the license text on the site (`index.html:298`, `LICENSE`) was ever approved by the owner or a lawyer.
- How long it actually takes to produce one finished library video in 2 languages.
- Supabase plan cost at the expected volume.

### Existing intentional decisions (keep unless the owner decides otherwise)

1. Only `live` topics can be bought or played (code comments, commit `93d6b34`, `docs/PLATFORM.md` on `platform-backend`).
2. Prices come from the database, never the browser (`create-checkout` line 61, migration header comment).
3. Bundles sell only when every topic in them is finished (line 80).
4. Plans need the server secret `PLANS_LIVE="true"` (line 45), separate from the front end switch.
5. The marketplace stays hidden behind `MARKET_LIVE` (D1).

### Risks found

| # | Risk | Evidence | Applies to |
|---|---|---|---|
| R1 | A payment made through the $250 or $400 Payment Link, if the webhook endpoint is configured, fails in `recordPurchase` with "checkout session has no user." The handler returns 500 and deletes the event, so Stripe retries it again and again, and no order is recorded | `stripe-webhook` lines 16, 17, 82, 90 to 94. Payment Links create `mode: payment` sessions without `user_id` | Existing, if the webhook is configured (unknown at the time). _[Superseded 2026-12-02 by D3: live mode has no webhook, so R1 cannot fire in live mode today; it can in Sandbox; D3 item C.]_ |
| R2 | `create-checkout` cuts the cart list to 500 characters (line 95). A cart of about 12 or more topics produces broken JSON, the webhook fails with 500 on every retry, and a paying customer gets no order and no access | `create-checkout` line 95, `stripe-webhook` line 18 | Existing, any large cart |
| R3 | Refunds do not remove access | No refund events handled | Existing |
| R4 | Duplicate charges from double clicks are not fully blocked: the front end makes a new request id on every click (`index.html:582`), so Stripe's idempotency key differs each time. A customer would still have to finish 2 separate Stripe pages to pay twice | `index.html:582`, `create-checkout` line 98 | Existing, low |
| R5 | A customer can buy a topic they already own | No ownership check in `create-checkout` | Existing, low |
| R6 | Made-to-order sales with today's code would grant access at payment to a topic that is not live. The library page would show a button that returns "not released yet" | Webhook lines 40 to 45, `video-access` line 38 | New model |
| R7 | Made-to-order customers are not told when the video is ready, because no email is sent | No email code | New model |
| R8 | Refund and chargeback exposure if delivery slips, with no due date stored anywhere | No due date column | New model |

### Answers to the owner's questions

**A. Previews.** (1) `video-access` lines 42 to 45, plus `product_media.bunny_preview_id`. (2) Working: the backend function is deployed. Not built: video host account, preview clips, a front end preview button, a real player in place of the simulated one, and at least one `live` topic. (3) Yes, no sign in or payment, but only for `live` topics. (4) Not restricted; the clip length decides it. (5) Signed embed links (token key plus expiry), a video library, separate preview and full files per language, encoding. (6) Bunny Stream, a paid service. Pricing above.

**B. Purchase restrictions.** (1) So no one pays for a video that does not exist. (2) In `create-checkout` and again in `video-access`. Not in the database. (3) Charging for missing content, refunds and chargebacks, misleading customers, bundles with missing topics, and price tampering. (4) Yes, by adding a separate made-to-order path instead of loosening `live`. (5) Yes: code comments, the commit message of `93d6b34`, and `docs/PLATFORM.md`. Explicit owner approval of this rule: unknown.

**C. Made-to-order fulfillment.** (1) Partly. An order can be stored, but access is granted at payment and nothing tracks production. (2) The column would accept a status, but nothing uses one. (3) Not to an order. The finished file attaches to the topic, which then serves every buyer. That works for a generic library topic. **It does not work for a customer branded video**, which needs its own file per customer. (4) Today only by signing in at `#account`. No email. (5) Nothing handles it: no due date, no cancel, no refund handling. (6) See the phased proposal below.

**D. Stripe.** (1) Unknown. They never appeared in the repo. (2) No. No website checkout or fulfillment uses them. If the webhook is configured, a payment through them would fail as described in R1. _[Superseded 2026-12-02 by D3: no live webhook exists; D3 item C. The links are marked not for customer use; D3 item 1b.]_ (3) Yes. They are priced as 2 or 4 custom branded topics, not single library topics. They carry no customer account, so no order or access would be recorded, and a buyer would expect their logo. **Do not reuse them for individual video sales.** (4) Server built Stripe Checkout through `create-checkout`: signed in customer, price from the database, order and access recorded by the signed webhook. For made-to-order, consider Stripe's manual capture (authorize at order, charge on delivery) so a missed delivery needs no refund. Stripe card authorizations expire after a limited time (usually 7 days for online card payments). Confirm the current limit with Stripe, and a lawyer should confirm it fits the terms. (5) Yes. `create-checkout` already works that way; the plan links are the only payment URLs in the source. (6) Already in place: event dedup (`webhook_events`), a unique order per Stripe session, prices from the database, signature check. Still needed: fixes for R1 to R5, a stable idempotency key per cart, and a stored due date and fulfillment status.

### Option A versus Option B

| | A: Sell first, produce after | B: Finish first, sell after |
|---|---|---|
| Cash | Money before production cost | Production cost before any sale |
| Customer experience | Pays, then waits. Needs a promise, a date and a notice when ready | Pays and watches right away |
| Fits current code | No. Needs a new status, a due date, notifications, refund handling, and a preview path for topics that are not live | Yes, once the host is set up and topics are marked live. Only the preview button and real player are missing |
| Refund exposure | High if delivery slips. Every late order is a possible refund or chargeback | Low. Refunds only for dissatisfaction, under the license terms |
| Operations | A production queue with deadlines driven by orders | A planned production schedule |
| Previews | Still need a finished 30 second clip for each topic, so some production happens first anyway | Clip cut from the finished video |
| Legal | Delivery promise, cancellation and refund terms must be written and reviewed | Standard license and refund terms |
| Works for bundles and plans | No | Yes |

### Recommendation (honest assessment)

1. **Keep the `live` rule exactly as is.** It protects finished library sales and costs nothing.
2. **Use Option B for the library, starting small.** The site already promises custom videos in 1 to 2 business days. If that is the real production time, finishing 3 to 5 topics before launch costs about a week of work. That removes the delivery and refund risk and gives email campaigns something to send people to on day one. The 5 most cited topics on the site's own list (fall protection, hazard communication, lockout tagout, scaffolding, ladders) are a reasonable first set, pending the OSHA figure check.
3. **Do not use made-to-order for generic library topics.** A topic produced for the first buyer becomes stock for everyone, so it is really a pre-order. That adds delivery risk for little gain over finishing the topic first.
4. **Made-to-order already exists as custom branded production** ($250 and $400, quoted through Jotform). If it moves online, it should be its own product type, kept separate from library topics, with per-order files, a due date, a fulfillment status and an email when ready.
5. **Fix R1 and R2 before any live payment**, whichever option is chosen.
6. **The `?market=1` test mode reaches deployed functions.** Before any test purchase, confirm the Supabase Stripe key is test mode.

Keep the 4 models separate:

| Model | Sold when | Access |
|---|---|---|
| Finished library video | Topic is `live` | Immediately, through `video-access` |
| Made-to-order custom video | Any time, by quote or a separate product type | When the per-order file is delivered |
| Bundle | Every topic in it is `live` | Immediately |
| Monthly plan | Library ready, owner approves, `PLANS_LIVE` on (front end and server) | While active |

### Customer disclosures for made-to-order (topics, not legal language)

Before payment, a made-to-order customer must be told:

1. That the video is made to order and not available immediately.
2. The delivery timeframe, in business days.
3. When that timeframe starts: payment, or receipt of the logo and details, whichever is later. The site already uses "after payment and your logo."
4. What happens if production is late: a notice, a new date, and the customer's right to cancel.
5. Cancellation and refund conditions: before production starts, after it starts, and for a missed date.
6. What they receive: topic, languages, length, branding, quiz and sign in sheet if included.
7. How it is delivered: account library, an email when ready, and how long access lasts.
8. That the 30 second preview is a sample clip, and the finished video is the full topic.
9. The license: who may show it and where (the existing `LICENSE` text).

**Needs legal review and owner approval:** refund and cancellation terms, the delivery promise and remedies for lateness, the license text, terms of service (none exist), a privacy policy update for accounts and payments (the current one is a draft), and whether any pre-order or advance payment rules apply to digital goods sold to businesses in Texas. Nothing here is legal language. None of it should be published until a lawyer reviews it.

### Phased proposal (no work order yet)

| Phase | Work | Depends on | Complexity |
|---|---|---|---|
| 0 | Owner confirms in Supabase: tables exist, secret names set, and the Stripe key is test or live. Owner confirms whether a Stripe webhook endpoint exists. _[Superseded 2026-12-02 by D3: done as Phase 0; results in D3.]_ | Owner, about 10 minutes | Low |
| 1 | Bring `platform-backend` into `main` through a PR without losing the logo, so deployed code has source control. Fix R1 (ignore sessions without a user), R2 (store the cart server side instead of in 500 characters), R3 (refunds remove access) | Phase 0 | Medium |
| 2 | Video host account (paid, owner approval). Upload 3 to 5 finished topics with 30 second previews. Real preview button and real player in place of the simulated one | Owner approves the host; videos produced | Medium |
| 3 | Test mode end to end in Stripe Sandbox: preview, sign in, buy, webhook, library, play, refund | Phases 1 and 2 | Low to medium |
| 4 | Owner approves, legal terms ready, `MARKET_LIVE` on for single finished topics only | Phase 3, legal review | Low (switch), owner decision |
| 5 | Optional: made-to-order custom production online, as a separate product type with per-order files, due date, status, emails and capture-on-delivery or refund rules | Legal terms, owner decision | High |

### Decisions for the owner

1. Option A or B for library topics (recommendation: B).
2. Whether made-to-order stays a quoted custom service or becomes an online product (Phase 5).
3. Approval to set up a paid video host.
4. Which 3 to 5 topics to finish first.
5. Who does the legal review, and when.
6. What to do with the active $250 and $400 links, given R1.

## D3. Phase 0 environment verification

Status: **owner checks complete; ready for review.** Work order approved by the owner on 2026-12-02, after PR #7 merged (2026-12-02 14:05 UTC, merge commit `dd2f867`). Owner steps are in `docs/phase-0-owner-checks.md`.

Evidence labels:

- **VERIFIED:** Claude checked it directly (repository, GitHub API).
- **OWNER-REPORTED:** the owner checked it in an account Claude cannot reach and supplied a screenshot or statement.
- **UNKNOWN:** not established. The reason is given.
- **PENDING:** the owner check has not been done yet.

### Status table

| Item | Finding | Label | Evidence |
|---|---|---|---|
| A. All 8 tables | **Present** (owner screenshots; Claude did not query the database): `bundles`, `entitlements`, `orders`, `product_media`, `products`, `profiles`, `subscriptions`, `webhook_events` (schema public). No other tables listed | OWNER-REPORTED | Owner screenshots 8:12 and 8:18 |
| A. `products` rows | 26, matching the seed file | OWNER-REPORTED | Owner statement |
| B. 3 functions deployed | Deployed, 0 requests (screenshot from 2026-12-02) | OWNER-REPORTED | Earlier owner screenshot, D1 |
| B. `create-checkout` details | Deployed "7 hours ago", 0 invocations in the last hour, 0% error rates. The function page has Overview, Logs, **Code** and Settings tabs and a Download button | OWNER-REPORTED | Owner screenshot 8:19 |
| B. Function versions | `video-access` v5 (deployed 07:36:47 UTC), `create-checkout` v6 (created 07:36:47, updated 07:37:39), `stripe-webhook` v6 (created 07:37:00, updated 07:37:39). All `ACTIVE` | VERIFIED | Supabase API `list functions` |
| B. Deployed code matches source | Byte comparison not possible: the function body exceeds the connector's size limit. **Strong circumstantial match:** commit `4109ad7` (07:37:28 UTC) changed exactly `create-checkout` and `stripe-webhook`, and exactly those 2 were redeployed 11 seconds later; `video-access`, untouched by that commit, kept its earlier version | UNKNOWN (byte level), consistent with `platform-backend` tip | git + Supabase API |
| B. JWT setting | `create-checkout` and `video-access` require a JWT (`verify_jwt: true`); `stripe-webhook` does not (correct: Stripe cannot send one). Possible issue for Phase 1: anonymous preview requests send the publishable key, which is not a JWT, so the gateway may reject previews before the function runs. Not tested | VERIFIED setting, effect UNKNOWN | Supabase API |
| C. Stripe webhook, live mode | No destination configured. Workbench > Webhooks shows the empty "Add destination" page. Page shows no Sandbox banner, so it is read as live mode. The JSON box on that page is Stripe's sample illustration, not account data | OWNER-REPORTED | Owner screenshot, 2026-12-02 |
| C. "Import · 1" button in live mode | Most likely refers to the 1 Sandbox destination below. Not opened | Inferred, not verified | Same screenshot |
| C. Stripe webhook, test mode (Sandbox) | 1 destination, "energetic-rhythm", Active. Endpoint URL `https://upxyzvdaarcdzmkjcklz.supabase.co/functions/v1/stripe-webhook`, exactly the deployed function. API version `2026-11-18.endive`. Signing secret not revealed | OWNER-REPORTED | Owner screenshots, 2026-12-02 |
| C. Subscribed events | 5 events, matching the 5 the code handles: `checkout.session.completed`, `checkout.session.async_payment_succeeded` (shown truncated as `async_payment_s...`), `customer.subscription.created`, `.updated`, `.deleted`. No refund or dispute events, consistent with the current code, which handles none (R3) | OWNER-REPORTED | Same |
| C. Result | **Check 3 complete.** Live mode: 0 destinations. Test mode: 1 destination wired to the backend as the code expects | OWNER-REPORTED | |
| D. Stripe key mode in Supabase | Still UNKNOWN (value never readable): Supabase never shows secret values, and no test checkout is possible (0 topics live, backend plans off). Indirect evidence points to test mode: the only webhook destination in the account is in Sandbox, so if `STRIPE_WEBHOOK_SECRET` is set, the only existing endpoint it can match is the Sandbox one (a live endpoint created and later deleted cannot be ruled out). That says nothing certain about `STRIPE_SECRET_KEY`, which is a separate value | UNKNOWN, evidence leans test | Check 3 and 4 |
| E. Secret names | 9 total. Supabase defaults: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`. Custom: `STRIPE_WEBHOOK_SECRET` (set 08:08 UTC), `STRIPE_SECRET_KEY` (set 08:24 UTC). Values were not read or recorded | VERIFIED | Supabase API, names only |
| E. Secrets the code needs that are **missing** | `PLANS_LIVE` and `PLAN_PRICES` (needed only for plan checkout; while missing, plan checkout always refuses, which matches the owner's "plans closed" decision). `BUNNY_LIBRARY_ID` and `BUNNY_TOKEN_KEY` (needed by `video-access`; while missing it cannot sign any video link; no video host exists yet) | VERIFIED | Same |
| E. Variables **not set but with code defaults** | `SITE_URL` (default `https://gcsafetygroup.com`, `create-checkout` line 7 and `video-access` line 6) and `BOTH_LANG_CENTS` (default 2500, `create-checkout` line 64). Not setting them is safe while the defaults are correct | VERIFIED | Same + source |
| F1. Website `PLANS_LIVE` | `false` | VERIFIED | `index.html` on `main` at `dd2f867` |
| F1b. Website `MARKET_LIVE` | `false` | VERIFIED | same |
| F2. Backend `PLANS_LIVE` secret | **Not set.** `create-checkout` line 45 refuses plan checkout unless it equals `"true"`, so backend plans are off | VERIFIED | Supabase API |
| G. 3 monthly payment links, before | Active in live mode at 8:20 (owner screenshot) and at 14:25 UTC (Stripe API: `active: true`, `livemode: true`, metadata `plan` = `starter`, `pro`, `ent`). Contradicts the earlier report that they were deactivated | VERIFIED | Stripe API via the owner's Composio connection |
| G. **Owner-directed change** | On the owner's explicit instruction ("You go do it"), Claude set `active: false` on exactly 3 links: `plink_1UhtbcHqApfkHDiUcBBAPVMs` (Crew), `plink_1UhtbcHqApfkHDiUp6kQVa4d` (Company), `plink_1UhtbcHqApfkHDiUBGwmGvfa` (Enterprise). This is outside Phase 0's "no payment link changed" limit and was done because the owner directed it to close a live payment exposure. Nothing else was changed | VERIFIED | Stripe API responses |
| G. 3 monthly payment links, after | A fresh list of active links returns only 2: the $400 and $250 packages. All 3 plan links are inactive | VERIFIED | Stripe API, `active=true` filter |
| H. Payment URLs in website source | 3 payment link URLs (`PLAN_LINKS`, line 309) plus 1 billing portal URL (line 308) | VERIFIED count | `index.html` |
| H. Mapping | Exact URL match from the Stripe API: `aFaeVd57...03` = Crew (`starter`), `5kQaEX43...04` = Company (`pro`), `14AcN543...05` = Enterprise (`ent`). All 3 now inactive | VERIFIED | Stripe API |
| H. Billing portal URL | The site's `PORTAL` URL `billing.stripe.com/p/login/9B6cN5bvU2066j532Z7Zu00` reuses the exact token of the **$250 payment link** (`buy.stripe.com/9B6cN5bvU2066j532Z7Zu00`). A real customer portal login link is configured separately in Stripe, so this URL is probably not a working portal link. Not opened. It only shows to signed-in marketplace users, which no customer can reach today | UNKNOWN, likely broken | Stripe API + `index.html:308` |
| Repository: `main` protection | **Protected.** Ruleset "Protect main" (id 28574766), enforcement active, targets the default branch, no configured bypass actors. Rules: restrict deletions, block force pushes, require a pull request (0 approvals). Created by the owner on 2026-12-02. Before that, `main` was unprotected (see report) | VERIFIED | GitHub API, rechecked during the PR #8 review |
| Repository: branches | 16 branches including `main`. All except `platform-backend` are fully contained in `main` | VERIFIED | git, below |

### Repository and branch protection report (VERIFIED)

**Branch protection, current (rechecked during the PR #8 review).** `GET /repos/Ahmmad8/gulf-coast-safety/branches/main` returns `"protected": true`. `GET .../rulesets` returns 1 ruleset, "Protect main" (id 28574766), enforcement `active`. `GET .../rulesets/28574766` shows target `~DEFAULT_BRANCH` and an empty bypass list: no user, team or app is configured to bypass the rules while the ruleset is active. This is not absolute. An administrator with permission to edit the ruleset, such as the repository owner, could still modify, disable or delete it. `GET .../rules/branches/main` returns 3 rules: `deletion`, `non_fast_forward` and `pull_request` (0 required approvals). Changes reach `main`, and so gcsafetygroup.com, only through a merged pull request.

**Branch protection, before (start of Phase 0, superseded).** At the start of Phase 0, `branches/main` returned `"protected": false`, `branches/main/protection` returned 404 "Branch not protected," and both ruleset endpoints returned an empty list. Anyone with write access could push straight to `main`.

**Owner action, completed 2026-12-02.** The owner created the ruleset in GitHub with the 3 settings Claude recommended: require a pull request, block force pushes, restrict deletions. Required approvals were left at 0, because on a 1-person account the owner cannot approve their own PR.

**Branches.** Ahead and behind are counted against `main` at `dd2f867`.

| Branch | Last commit | Ahead of main | Contents | Anything depends on it? |
|---|---|---|---|---|
| `main` | 2026-12-02 | n/a | Live site | GitHub Pages deploys from it |
| `platform-backend` | 2026-12-02 | **2** | Only copy of the backend source: migrations and 3 functions. Based on an older `main` (14 behind) | **Yes.** It is the source for the deployed Supabase functions. Keep it until Phase 1 brings it into `main` |
| `claude/gcsafetygroup-ai-setup-fcmu1m` | 2026-12-02 | 0 | PR #7, merged. Restarted from `main` for this Phase 0 work | This PR |
| `backup/pre-logo-2026-12-02` | 2026-12-02 | 0 | Snapshot before the logo commit | No |
| `backup-before-catalog-2026-12-02` | 2026-12-02 | 0 | Snapshot | No |
| `backup-before-fixes-2026-12-02` | 2026-12-01 | 0 | Snapshot at PR #6 merge | No |
| `backup-before-homepage-2026-12-02` | 2026-12-02 | 0 | Snapshot | No |
| `backup-before-market-2026-12-02` | 2026-12-02 | 0 | Snapshot | No |
| `backup-before-waitlist-2026-12-02` | 2026-12-02 | 0 | Snapshot | No |
| `catalog-json` | 2026-12-02 | 0 | Old feature branch | No |
| `staging-fixes` | 2026-12-02 | 0 | Old feature branch | No |
| `add-website` | 2026-12-01 | 0 | PR #1 and #2 | No |
| `cleanup` | 2026-12-01 | 0 | PR #6 | No |
| `custom-domain` | 2026-12-01 | 0 | PR #5 | No |
| `fix-send-timeout` | 2026-12-01 | 0 | PR #3 | No |
| `jotform-requests` | 2026-12-01 | 0 | PR #4 | No |

Every branch except `platform-backend` has 0 commits that `main` lacks, so deleting them would lose no code: each one's history lives in `main`. The backup branches only mark older points in that history. Nothing was deleted. Deleting is an owner decision.

### Unresolved questions

1. Results of the remaining checks.
1a. Consequence of live mode having no webhook: R1 (D2) cannot trigger in live mode today, so a payment through the $250 or $400 link would not cause webhook errors. Payments through them are not recorded in the website database; they appear only in Stripe.
1b. **$250 and $400 links: not for customer use until payment and fulfillment are verified** (ChatGPT review of PR #8, MUST FIX BEFORE CUSTOMER USE). This corrects Claude's earlier advice that they were safe to send. Open gaps: after payment, buyers are redirected to a Google Form that is not in this repo and has not been reviewed (the website uses Jotform); no terms of service exist, including reuse rights; and the Stripe line item names differ from the dashboard names ("2 Custom Safety Training Videos" vs "2 Safety Topics, 4 Custom Videos"). The links stay active in Stripe; deactivating or changing them needs separate owner approval.
2. Phase 1 dependency: when refund and dispute handling (R3) is built, this webhook must also subscribe to the matching refund and dispute events. That is a Stripe setting change, for the deployment proposal.
2a. Stripe key mode will likely remain UNKNOWN. A later phase could replace the secret with a known test key, which needs separate owner approval.
3. Whether to delete the 13 old branches that are fully merged and unused (the 6 backups and 7 old feature branches). Owner decision.
4. ~~Whether to turn on branch protection.~~ Done by the owner on 2026-12-02, verified (see report).

## D4. Owner decisions for Phase 1: R1 and R3

Status: **decided by the owner on 2026-12-02** ("use your recommendations" / "do all that you just said"). These set how Phase 1 code must behave. Phase 1 itself still needs its own approved work order.

### R1: a payment arrives with no website customer account

| Case | Decision |
|---|---|
| Payment did not come from the website store (no marketplace reference), for example a custom production sale through the $250 or $400 link | The webhook records it for the owner and acknowledges it to Stripe. It is not treated as an error, and nothing is unlocked on the website |
| Payment came from the website store but the customer account is missing or invalid | Flagged for the owner to fix by hand. Not silently ignored |
| Guest checkout (buying without an account) | Not built. A separate future project |

### R3: refunds and chargebacks (system behavior)

| Event in Stripe | What happens to video access |
|---|---|
| Full refund | Access to the refunded videos is removed |
| Partial refund | Access stays |
| Chargeback opened | Access to the videos in that purchase is paused |
| Chargeback won by the business | Access is restored |
| Chargeback lost | Access stays removed |

Deployment dependency (from Phase 0): the Stripe webhook currently listens to only 5 checkout and subscription events. It must also subscribe to the refund and dispute events before this behavior can work. That is a Stripe setting change and needs owner approval at deployment.

### Customer refund policy

A plain-language draft is in `docs/REFUND-POLICY-DRAFT.md`, written at the owner's request. It is **not in effect and not published**. It must be reviewed by a lawyer and approved by the owner in writing before it appears on the website or is sent to customers. _[Superseded the same day: the owner explicitly directed publishing before legal review ("go, upload it"; lawyer check later). Published at `#refunds` with a footer link. Lawyer review remains an open owner action.]_ The published page and the draft originally omitted the "chargeback lost" outcome; on 2026-12-02 the owner approved adding "If the bank decides against us, access stays removed," matching the R3 table above. It matches the R3 behavior above. Its "Notes for the owner and the lawyer" section lists 6 items to resolve, including a conflict with the site's license text ("purchased topics stay licensed").

## D5. Phase 1: backend reconciliation and payment integrity

Status: **implemented and tested locally; not deployed.** Work order approved by the owner on 2026-12-02 ("Everything is approved"), with Claude's amendments: the published refund page is out of scope and unchanged, R1 reviews go to a `payment_reviews` table, the website regression covers 19 routes, and tests that cannot run are reported BLOCKED.

### Source reconciliation

- `supabase/` and `docs/PLATFORM.md` were copied from `platform-backend` (tip `4109ad7`) **unchanged** in their own commit, so the review can see Phase 1's changes separately. Nothing else from that branch was used: its `index.html` is older than `main` and would have removed the logo and the marketplace test switch.
- No website file changed in Phase 1 (`index.html`, `i18n-es.js`, `catalog.json`, `assets/`, `CNAME`).
- `platform-backend` is kept, as the work order requires.

### Existing decisions kept (Ask why first)

| Decision | Why it exists | Phase 1 |
|---|---|---|
| Only `live` topics can be bought or played | Nobody pays for a video that does not exist (D2) | Kept, and tightened: the full video file must also exist for each language bought |
| Prices come from the database | Stops price tampering in the browser | Kept |
| Plans need the server secret `PLANS_LIVE="true"` | Second lock behind the website switch | Kept; the secret stays unset |
| `MARKET_LIVE=false` on the website | Hides the unfinished store (D1) | Untouched |
| `video-access` behavior | Previews public, full videos for buyers or subscribers | Unchanged; only split into `handler.ts` and `index.ts` for testing |
| `verify_jwt` settings on the deployed functions | Supabase default at deploy | Untouched (see JWT finding below) |

### What changed and why

| Item | Problem (evidence) | Change |
|---|---|---|
| R2 | `create-checkout` cut the cart to 500 characters of Stripe metadata (`platform-backend` line 95) | Full cart stored in `checkout_carts`; Stripe metadata carries only `cart_id` and `user_id`. The webhook reads the cart from the database and checks owner, account and amount before fulfilling |
| R1 case A | A Payment Link payment (no cart) made the webhook throw and retry forever | Recorded in `payment_reviews` as `non_marketplace`, acknowledged, nothing unlocked. Same for subscriptions without a website account, and refunds or disputes on payments that are not store orders |
| R1 case B | A store payment with a missing or wrong account could not be fulfilled | Recorded as `marketplace_exception` with the reason (`cart_not_found`, `account_mismatch`, `account_missing`, `amount_mismatch`, `bundle_missing`, `product_missing`). Nothing unlocked. If the record cannot be saved, the webhook returns 500 so Stripe retries |
| R3 | Refunds and disputes were not handled at all | `charge.refunded` and `charge.dispute.created`, `.updated` and `.closed` now set access per purchase, exactly as D4 says. See the event map below |
| R9 | Any failure saving the event id was answered "Already processed" (`platform-backend` lines 75 and 76) | The event is marked processed only after its work succeeds. A failed lookup or save returns 500. All work is idempotent, so retries and duplicates are safe |
| R10 | Entitlement, subscription and bundle writes were unchecked | Purchases and payment-state changes run inside single SQL functions: any failure rolls back everything and returns 500. Every other database call checks its error |
| Language | An unknown language silently became English (`platform-backend` line 69) | Only `EN`, `ES`, `BOTH` are accepted; anything else is refused. A purchase also needs the full video file for each language bought; bundles need it for every topic |
| Access model | One entitlement row per customer and topic, overwritten by each purchase | New `order_grants`: one row per purchase and topic. The entitlement is rebuilt from active grants, so refunding one purchase never removes access bought in another. `video-access` and the account page still read `entitlements`, unchanged |
| Function lockdown | Database functions are callable through the public API by default | The 4 new functions that change access are revoked from `anon` and `authenticated` and granted only to the service role (tested) |

### Stripe events used for R3

Event names checked against Stripe's documentation ([event types](https://docs.stripe.com/api/events/types), [Charge](https://docs.stripe.com/api/charges/object), [Dispute](https://docs.stripe.com/api/disputes/object?lang=go)). The webhook API version is `2026-11-18.endive` (Phase 0). Payload fields used: `charge.payment_intent`, `charge.amount`, `charge.amount_refunded` (cumulative), `charge.refunded` (true only when fully refunded), `dispute.payment_intent`, `dispute.id`, `dispute.status`.

| Stripe event | Access effect |
|---|---|
| `charge.refunded`, cumulative refund below the amount | Partial refund: access stays |
| `charge.refunded`, cumulative refund reaches the amount, or `refunded: true` | Full refund: that purchase's access removed |
| `charge.dispute.created` / `.updated` (in progress) | Access to that purchase paused |
| `charge.dispute.closed`, `won` | Access restored (unless also fully refunded) |
| `charge.dispute.closed`, `warning_closed` (inquiry never became a chargeback) | Treated as won: access restored |
| `charge.dispute.closed`, `lost` | Access stays removed |

Ordering and retries: the stored refund total never goes down, so an older refund event cannot undo a newer one. A final dispute outcome (won or lost) is never replaced by a late "open" event for the same dispute. Duplicate event ids are skipped.

### Findings reviewed (analysis only, no change)

**R4, repeated checkout. Classification: SHOULD FIX later, owner decision.** Verified: the browser sends a new `x-request-id` per click (`index.html` `callFn`), so 2 clicks create 2 carts and 2 Stripe Checkout pages (test 14). A click does not charge anyone. A customer would have to complete 2 Stripe pages to pay twice, and each paid page becomes its own order. Proposed safeguard: before creating a session, reuse the customer's open cart with identical items from the last 30 minutes if Stripe reports its session still open. Not built in Phase 1.

**R5, buying a topic already owned. Classification: UNKNOWN, owner decision.** Current behavior: allowed; it creates a second purchase grant, and the customer keeps one entitlement. The license text says one purchase licenses one company. Choices: (a) keep allowing it; (b) refuse when the customer already has that language; (c) allow only a language upgrade (EN or ES to both) at the price difference. No rule invented.

**Preview and JWT. Classification: blocker for preview launch, UNKNOWN until a platform test.** `video-access` is deployed with `verify_jwt: true` (Phase 0). Previews are designed for visitors who are not signed in, and the website then sends the publishable key, which is not a JWT, so the Supabase gateway may reject the request before the function runs. The function itself already enforces sign-in and purchase checks for full videos, so JWT verification adds no protection those checks lack. Options: (1) turn off JWT verification for `video-access` only, relying on the function's own checks; (2) have the website send a JWT for anonymous visitors; (3) require sign-in for previews. Recommended: option 1, after a platform test. Not changed; needs owner approval at deployment. The function-level preview path passes locally (test 28).

**Billing portal URL. Classification: SHOULD FIX before plans reopen.** `PORTAL` (`index.html:308`) was added on 2026-12-01 in `3217b95` with no explanation, and it reuses the $250 Payment Link's token. It shows in 2 places: the plans page (only when `PLANS_LIVE` is true) and the account page (only in marketplace test mode, for a customer with a plan). No customer can see it today. Correct approaches: the customer portal login link from Stripe (Settings > Billing > Customer portal), or a server-created portal session per customer. Safe check: the owner opens the current URL (no charge possible) and compares it with the login link in Stripe. Not changed.

**Missing secrets.** `PLANS_LIVE` and `PLAN_PRICES` stay unset while plans are closed. `BUNNY_LIBRARY_ID` and `BUNNY_TOKEN_KEY` stay unset; setting them needs a video host, which is a paid service the owner must approve. Not added.

### Known limitations

1. **Local tests are not platform tests.** They run the real handler code and the real migrations on local PostgreSQL 16, with a small auth stand-in and Stripe events signed with Stripe's HMAC scheme. They do not cover the Supabase gateway, JWT checks, the `supabase-js` calls in each `index.ts`, real Stripe delivery, or the live site.
2. **A refund or dispute event that arrives before its purchase event** finds no order. It is recorded in `payment_reviews` for the owner, not applied automatically when the purchase arrives. _[Superseded by the review corrections below: this was a defect, not a limitation. Fixed: early events are now saved and applied when the purchase lands (tests 30 to 33).]_
3. **Failed or reversed refunds** are not handled: the stored refund total never goes down, so a refund that later fails keeps access removed until the owner restores it. Owner procedure: see "Review corrections" below.
4. **Signed video links already issued** keep working until they expire: 2 hours for full videos, 30 minutes for previews. Removing or pausing access stops new links only.
5. **Disputes on subscription payments** have no store order and go to `payment_reviews`.
6. `payment_reviews` stores the payer's email for reconciliation. Only admins can read it (tested). The privacy policy does not mention this table specifically. **Legal-review dependency:** added to roadmap item 1.2. The published refund policy is unchanged.

### Test results

Local suite (`supabase/tests/run.sh`), first submission: **32 of 32 PASS** (current total after the review corrections: 40 of 40, below). During development the suite caught a real bug: an opened chargeback did not pause access when a payment had no earlier dispute (a SQL NULL comparison). It was fixed in the migration, and tests 19 and 20 were strengthened to check the paused step.

| # | Scenario | Result |
|---|---|---|
| 1 | Single-topic checkout | PASS |
| 2 | Bundle purchase | PASS |
| 3 | Store payment with an account | PASS |
| 4 | Non-store payment (R1 case A) | PASS |
| 5 | Store payment, missing or wrong account (R1 case B), including a failed review save returning 500 | PASS |
| 6 | Guest checkout not built | PASS |
| 7 | Duplicate webhook event | PASS |
| 8 | Event-record failure (R9) | PASS |
| 9 | Entitlement write failure | PASS |
| 10 | Subscription write failure | PASS |
| 11 | Bundle lookup failure | PASS |
| 12 | Other database failures | PASS |
| 13 | Malformed and oversized carts; a 50-item cart stored whole | PASS |
| 14 | Repeated checkout submission (behavior documented) | PASS |
| 15 | Full refund (and 15b: other purchases unaffected) | PASS |
| 16 | Partial refund | PASS |
| 17 | Several partial refunds adding up to full | PASS |
| 18 | Chargeback opened | PASS |
| 19 | Chargeback won | PASS |
| 20 | Chargeback lost | PASS |
| 21 | Duplicate and out-of-order refund and dispute events | PASS |
| 22 to 24 | EN, ES, BOTH with files present | PASS |
| 25 | Missing language file refused | PASS |
| 26 | Bundle missing a language file refused | PASS |
| 27 | Invalid, missing, unsupported language rejected | PASS |
| 28 | Preview without sign-in, function level | PASS. **Gateway JWT behavior: BLOCKED** (needs a platform test) |
| 29 | Revocation stops new links; issued links last 2 hours | PASS |
| S1 | `anon` and `authenticated` cannot call the payment functions or read reviews | PASS |
| S2 | Customers read only their own grants and carts | PASS |
| n/a | Real Stripe Sandbox run | **NOT PERFORMED** (needs separate owner approval) |
| n/a | Deployed Supabase behavior | **NOT PERFORMED** (deployment not authorized) |

Website regression (headless Chromium, local copy of the site): **19 of 19 routes PASS** (16 load, 3 redirect to `#home`), 0 page errors, 0 console errors. Spanish switch works. No horizontal scroll at 375 px on all 16 loading routes. The only failed network request was the embedded Jotform form, which the sandbox network blocks. Not a site defect.

### Review corrections (ChatGPT review of PR #11, owner approved 2026-12-02)

| # | Finding | Classification | Cause (Ask why first) | Correction |
|---|---|---|---|---|
| 1 | A refund or dispute arriving before the purchase event was flagged as "not from the store" and never applied; the purchase then granted access | MUST FIX (agreed) | Not intentional. `record_marketplace_purchase` was meant to apply earlier payment states, but `apply_payment_state` only stored state on an existing order, so an early event saved nothing. Claude documented it as a limitation and left a SQL comment claiming it was applied | Refund and dispute facts are now stored by payment id in `payment_refunds` and `payment_disputes`, with or without an order. `sync_order_access` derives the order's state from those facts, so a purchase that lands later picks them up. A per-payment lock (`pg_advisory_xact_lock`) in both functions prevents a same-moment refund and purchase from missing each other. Review rows now say the event is "saved; applied automatically if the store purchase arrives later" |
| 2 | `db.sh` accepted a `GCS_PGDATA` override and ran `rm -rf` on it | SHOULD FIX (agreed) | The override was added for parallel runs, with no safeguard | Override removed. The folder is made by `mktemp -d /tmp/gcs-pgtest.XXXXXX` with a marker file; `stop` deletes only a path matching that pattern that is a real directory containing the marker |
| 3 | A different dispute id overwrote the stored dispute; a stale "won" for one dispute could restore access while another stayed open | SHOULD FIX (agreed) | Claude assumed one live dispute per payment. No Stripe evidence confirms that, so it is treated as UNKNOWN | Each dispute has its own row. Across all disputes on a payment: any lost means access removed; else any open means paused; else won means restored. A final won or lost is never replaced. A stale event changes only its own dispute |
| 4a | Failed or reversed refunds | Limitation kept | The stored refund total never goes down, by design, so an older event cannot undo a newer refund | **Owner procedure:** if Stripe shows a refund as failed, send Claude the payment id (starts with `pi_`) and the amount actually refunded. Claude prepares a one-time correction (set `payment_refunds.refunded_cents`, then run `select public.sync_order_access(id) from orders where stripe_payment_intent = '<pi>'`) for the owner's approval. No admin screen |
| 4b | Payer email stored in `payment_reviews` | Legal dependency | Needed to reconcile payments that are not store orders | Admin-only access tested (S1). Added to the privacy policy legal review (roadmap 1.2). Refund policy unchanged |
| 4c | `video-access/index.ts` ignored database read errors | SHOULD FIX (small) | Original code read only `data`, so an error looked like "not found" or "no access". It failed closed (never handed out a link) but gave a misleading message and no log | Read errors now throw; the handler returns 500 "We could not check your access right now" and logs the error. An invalid sign-in token still means "not signed in" |

New tests: 30 (full refund before purchase), 31 (chargeback opened before purchase), 32 (chargeback lost before purchase), 33 (duplicate and out-of-order early events, including a repeated purchase event), 34 (2 disputes: a stale win never unpauses the other; one lost keeps access removed), 35 (2 disputes both won restores access), 36 (`video-access` read error returns 500 and is logged), 37 (cleanup refuses `/`, an empty path, an unrelated folder, and a lookalike folder without the marker). Tests 21 and S1 were extended to cover the new tables.

Evidence the new tests target the defect: run against the original migration, tests 30 to 35 all FAIL. They fail at once because the tables they rely on do not exist there, so this shows the old schema could not satisfy them; it is not a step-by-step replay of the old logic.

**Current results: 40 of 40 PASS** (`supabase/tests/run.sh`, Deno 2.9.6, PostgreSQL 16). Lint and format checks pass. Website regression rerun: 19 of 19 routes PASS, 0 page or console errors, Spanish switch works, no horizontal scroll at 375 px (16 routes); the embedded Jotform request is blocked by the sandbox network.

Remaining BLOCKED or NOT PERFORMED:

- BLOCKED: preview behavior at the Supabase gateway (`verify_jwt`), needs a platform test.
- NOT PERFORMED: a same-moment race between a refund and a purchase. The advisory lock is in place, but a timing test would be unreliable.
- NOT PERFORMED: real Stripe Sandbox run (needs owner approval).
- NOT PERFORMED: deployed Supabase behavior (deployment not authorized).

### Unresolved items carried forward

- Stripe key mode in Supabase: UNKNOWN.
- Deployed function code vs repository: never byte-compared; deployment of Phase 1 replaces it anyway.
- Live Stripe has no webhook; the Sandbox webhook needs the refund and dispute events added (deployment proposal).
- The $250 and $400 links stay active and not approved for customer use (D3 1b).
- Preview JWT blocker, billing portal URL, R4 and R5 decisions: above.

## D6. Phase 1 deployment record

Status: **steps 1 to 4 done on 2026-12-02 (steps 1 to 3 by Claude, step 4 by the owner); step 5 deferred; the live Sandbox test event NOT PERFORMED (owner chose to skip).** Owner instruction: "deploy phase 1". Done through the owner's Supabase connection (Composio). No live payment, switch, secret or website change.

### Pre-checks (read-only)

| Check | Expected | Found | Label |
|---|---|---|---|
| `orders` | Empty (proposal assumption) | **1 order**, status `paid`, $50, Fall Protection (EN), created 08:25:41 UTC, Stripe session id starting `cs_test_`; 1 matching entitlement; 1 `webhook_events` row (`checkout.session.completed`, 08:25:41) | VERIFIED |
| What that order is | n/a | A **test-mode** purchase from the earlier setup session: `cs_test_` ids exist only in Stripe test mode. The topic is `planned`, so the entitlement unlocks nothing. Left unchanged | VERIFIED |
| `profiles` | n/a | 2 accounts (one on the business domain, one other, likely the test buyer). Not changed | VERIFIED |
| Supabase backups | n/a | **None available** (`backups: []`, point-in-time recovery off) | VERIFIED |
| Migration history | 2 recorded | `20261202073530 init_marketplace`, `20261202073639 seed_catalog` | VERIFIED |

**Stripe key mode, now resolved.** The only order's Stripe session id starts with `cs_test_`. It was created at 08:25:41 UTC, 91 seconds after `STRIPE_SECRET_KEY` was last saved (08:24:10 UTC, unchanged since). A session made with a key is in that key's mode, so the saved key is a **test-mode key**. Label: VERIFIED (by evidence; the value itself was never read). This supersedes the UNKNOWN in D3 item D.

### Step 1: backup

Supabase had no backups, so the 8 public tables were copied into schema `backup_20261202` (access revoked from `public`, `anon`, `authenticated`; not exposed through the API). Row counts match the originals: profiles 2, products 26, product_media 0, bundles 4, orders 1, entitlements 1, subscriptions 0, webhook_events 1. Remove the schema once the owner is satisfied: `drop schema backup_20261202 cascade;` (owner approval).

### Step 2: migration

`supabase/migrations/20261203000000_payment_integrity.sql` was downloaded from GitHub at merge commit `f025db7`, its SHA-256 checked (`199234269e6e…a3d6e01`), and run in one transaction together with its history record. Verified afterwards:

- 13 public tables, including the 5 new ones, all with row level security on.
- `orders` has `cart_id`, `refunded_cents`, `dispute_status`.
- All 7 new functions present. `anon` cannot execute `apply_payment_state`; `authenticated` cannot execute `record_marketplace_purchase`; `service_role` can.
- History: `20261203000000 payment_integrity` recorded.
- The existing test order is intact (`paid`).

Note: the old test order has no `order_grants` row (it predates them). Its entitlement stays as it was. It is test data on a planned topic.

### Step 3: functions

Built with `deno bundle` (npm packages kept as imports) from `main` at `f025db7`. The exact bundles are committed in `supabase/dist/` with `SHA256SUMS`, so the running code can now be compared byte for byte (supersedes the Phase 0 "never byte-compared" item). Each bundle was booted locally first (webhook 503 without keys, checkout 503, video-access 400). Deployed from GitHub with fingerprint checks:

| Function | Before | After | JWT check | Live check on Supabase |
|---|---|---|---|---|
| `video-access` | v5 | **v6**, ACTIVE | on (unchanged) | Bad request: 400. Preview of a planned topic: 404 "not released yet" (reads the database) |
| `create-checkout` | v6 | **v7**, ACTIVE | on (unchanged) | Not signed in: 401 "Please sign in before checkout." |
| `stripe-webhook` | v6 | **v7**, ACTIVE | off (unchanged, required) | Forged event: 400 "Invalid signature" |

Rollback: redeploy the `platform-backend` versions (`4109ad7`); restore data from `backup_20261202` if ever needed.

### Step 4: Sandbox webhook events (owner)

The connected Stripe account is live mode and lists **0** event destinations (confirms no live webhook). It cannot reach the Sandbox, so the owner added the 4 events in the Stripe dashboard. **Done:** the owner's screenshot (2026-12-02, 10:07 CST) shows "energetic-rhythm" Active, same endpoint URL and API version, "Listening to: 9 events". Label: OWNER-REPORTED.

Sandbox delivery evidence: the destination's delivery log shows the earlier test purchase (`checkout.session.completed`, 2:25:41 AM CST) delivered with HTTP 200 "ok", so Stripe's Sandbox reaches this endpoint (OWNER-REPORTED, screenshot).

**NOT PERFORMED:** a Sandbox test event (`charge.refunded`) against the new code. On the phone, Stripe offers "Send test events" only through the Stripe CLI, which needs a computer; the owner chose to skip it. Since deployment the function logs show only Claude's 2 forged-signature checks (both 400). To run it later: Stripe CLI `stripe trigger charge.refunded` in the Sandbox, then expect a 200 delivery and a `payment_reviews` row reading "no store order yet".

### Step 5: preview JWT setting

Deferred, as the proposal allows: it only matters once a video host and previews exist. `video-access` keeps `verify_jwt: true`.

### Not done (outside this approval)

Live webhook, `MARKET_LIVE`, either `PLANS_LIVE`, `PLAN_PRICES`, Bunny secrets, any live payment, website changes.

## D7. Poster artwork on library cards

Date: 2026-12-03. Owner approval: in chat ("put the 26 posters on the library cards", "you can merge everything"), after reviewing every poster with Claude's per-image safety notes.

**What changed:** each of the 26 topics has original AI poster artwork in `assets/posters/` (WebP, 400x600 and 800x1200, 2.5 MB total). `catalog.json` `thumbnail` now points to it, the inline `DEMO` fallback uses the same path, and the topic and pack cards show the poster over the existing drawn artwork. If an image fails to load it removes itself and the drawn artwork shows, as before.

**Why:** the library showed only generic drawn scenes. Real-looking posters per topic make the catalog read like a streaming library, which was the goal of the homepage discovery.

**Honesty:** the artwork is illustration, not footage from a finished video. Every card keeps its "Sample" label and every topic stays `planned`. No people, logos or brands were copied.

**Safety review:** every scene was checked for correct practice. 2 were regenerated before merge (H2S now walks upwind; scaffold shows top rail, midrail and toeboard). Notes the owner accepted as is: trench uses a shoring frame rather than a full trench box; solar gloves look like leather protectors; light stubble on the respirator user; machinist's hands near a guarded chuck; wind tower climb-system connection not visible; driver's seatbelt not visible.

**Not changed:** product page heroes, industry tiles and the homepage hero keep the drawn artwork. No price, switch, route or payment change.

## D8. Industry artwork on industry tiles and banners

Date: 2026-12-03. Owner request in chat: "put the play cards also on the industry libraries."

**What changed:** each industry has 2 original AI images in `assets/industries/` (2.7 MB total): a tall movie-poster card (`<k>-poster-*`, WebP 400x600 and 800x1200, owner asked for "their own" cinematic play cards, not the topic posters) and a wide banner (WebP 800x450 and 1600x900). The 10 industry tiles on `#industries` and the homepage rail are now 2:3 poster cards with a LIBRARY badge (Spanish: BIBLIOTECA, `i18n-es.js` bumped to `?v=20261203a`). The wide banner is the header of each `#ind-<industry>` page. Topic and pack cards on those pages already used the D7 posters. Same fallback as D7: if an image fails it removes itself and the drawn artwork shows.

**Safety review:** every scene shows correct practice (harnesses tied off, guardrails, arc-rated PPE behind a barricade, pedestrian lane, seat belted forklift operator, FR clothing and gas monitors, roofers on lifelines to a ridge anchor). 2 posters regenerated before the PR: solar (first versions showed the installer standing on the panels) and transport. Owner then redirected transport to heavy trucking for DOT fleets and concrete haulers: the poster is now an 18-wheeler with the driver doing a pre-trip inspection (wheel chock, clipboard, hi-vis), and the banner is a ready-mix yard of parked, chocked concrete mixer trucks with a driver in hard hat and hi-vis doing the walkaround. A small unreadable grille badge on the semi was softened so it cannot read as a real brand.

**Not changed:** homepage hero, product page heroes, prices, switches, routes, payments. Sample labels stay.

## D9. Production page artwork: diverse presenters, no fixed name

Date: 2026-12-03. Owner request in chat: a play card for the production hero and play cards for the example concepts. Then a second owner decision the same day: stop naming the presenter "Brian." Customers should not expect one fixed person. The site now says "your presenter," and clients choose the presenter's look, name and voice.

**What changed:** every "Brian" string removed from `index.html` and `i18n-es.js` (English and Spanish), including the sample caption line, which now reads "Presenter:" / "Presentador:". Hero lead: "Choose your AI presenter: the look, the name, the voice." `i18n-es.js` bumped to `?v=20261203c`. `assets/production/`: a hero with 3 presenters (Hispanic, white and Black men) on a jobsite set with a camera, blank logo patches on their shirts (WebP 800x450, 1600x900); and 3 concept poster cards (WebP 400x600, 800x1200), each with a different presenter: roofing (a Black woman, red shirt, harness tied off on the roof), utility (a Hispanic man, orange shirt, beside a trench box with ladder), solar (a white man, green shirt, solar farm). Concept cards carry a CONCEPT badge. Same fallback as D7.

**Honesty:** the page says the presenter is AI and that these are concept illustrations; the CONCEPT badge repeats it on each card. No client logo, real company or real person appears.

## D10. Build your presenter on the production page

Date: 2026-12-03. Owner request in chat: when a company orders custom production, let them choose the presenter's ethnicity, gender and age range, "and other things."

**What changed:** a "Build your presenter" panel on `#custom`, above the request form. Dropdowns: number of presenters, gender, ethnicity or look, age range, role on camera, wardrobe, voice and accent, tone. Two text boxes: presenter name and other details. Every dropdown starts on "No preference." The button writes one line such as `Presenter: Gender: Woman; Look: Hispanic or Latino; Age: 40s` into the Jotform prefill as `trainingRequirements` (the "Training requirements, deadlines or sites" box), shows the same line on the page, and copies it to the clipboard. Options live in `PRESENTER_OPTS` in `index.html`. Spanish in `i18n-es.js` (`?v=20261203d`).

**Why prefill and not new Jotform questions:** the live form already has 3 submissions, and editing it is a production change the owner has not approved. The prefill name `trainingRequirements` follows Jotform's naming (the same rule produced `whatAre` and `safetyTopics`) but could not be confirmed, because the sandbox cannot reach jotform.com. If the box does not fill, the panel tells the customer to paste the line, and it is already on their clipboard. Dedicated Jotform questions are the clean follow up.

**Honesty:** the panel says presenters are AI characters, not real people, and that choices are matched as closely as possible. It promises no preview step or turnaround that the owner has not set.


## D11. Posters on the home slides, topic pages and the 10 most cited standards

Date: 2026-12-03. Owner request in chat: the "Topics in production" list, the "#N most cited OSHA standard" slides and topic pages, and all 10 most cited standards need play cards, reusing the existing posters instead of making new ones.

**What changed (no new images):**
- Home hero slides, the home "Topics in production" thumbnails and the topic page player now show the topic's existing poster. It sits over a blurred, darkened copy of the same poster, so a portrait poster fills a wide frame. The helper is `wimg()`. The old drawn art stays underneath as the fallback if an image fails.
- The poster bottom fades out, so the dark title space each poster leaves at the bottom does not show as a black band.
- A new `rankCard()` shows each of OSHA's 10 most cited standards as a poster card with its rank and 29 CFR number. These cards are used on the home rail (previously 8 untitled topic cards) and in a new grid on `#intel` above the table.
- 2 standards have no topic yet. Their cards reuse a related poster and say "In production queue": #8 Fall Protection Training uses the fall poster, and #9 Eye and Face Protection uses the power tools poster (the worker wears safety glasses). These 2 cards are not links.
- Fix for a bug already live: on phones, the slide dots overlapped the "#1 most cited" label because a later CSS rule overrode the mobile rule. The mobile rule now targets `.hero .dots` and `.hero .hin`.
- Spanish: "Lockout/Tagout" added. `i18n-es.js` bumped to `?v=20261203e`.

## D12. Request form prefill fixed and verified on the live Jotform

Date: 2026-12-03. The owner asked Claude to test the "Build your presenter" prefill on the live form.

**How it was tested:** jotform.com is blocked from Claude's sandbox, so the form was loaded in a headless browser in a separate Composio sandbox that has internet access. The form was loaded only; nothing was submitted.

**What the test found (both bugs were already live):**
- Every prefilled value showed "+" in place of spaces, for example "Presenter:+Gender:+Woman". `URLSearchParams` writes spaces as "+", and Jotform does not decode them. This affected the topic box too.
- The "What are you interested in" dropdown never filled. The site sent `whatAre`, but the field's real prefill name is `dropdown4`.
- `safetyTopics` (q10) and `trainingRequirements` (q14) are correct names.

**What changed:**
- `requestFor()` now encodes values with `encodeURIComponent` and sends `dropdown4`.
- The production package buttons now select the matching dropdown option, for example "Production Professional, $400 for 4 topics and 8 videos". The option text is built from `PKG`, so it matches today's form; if a price or the option wording changes, update both.
- The presenter button keeps the last chosen interest.

**Verified on the live form:** Production Professional with a presenter, and a single topic with its name, both fill the right boxes with normal spaces.

## D13. Sign in sheet wording matches what exists

Date: 2026-12-03. The homepage said "Workers scan the QR code, pass the quiz, and the sign in sheet fills itself." The owner confirmed in chat that nothing fills the sheet automatically today, and approved this wording: "Workers scan the QR code to take the quiz, and you get a sign in sheet to keep on file." Spanish updated to match; `i18n-es.js` bumped to `?v=20261203f`. Source: Claude's homepage assessment, section 7.

**Also confirmed the same day:** the homepage heading "Topics in production" stays. The owner said in chat that every library topic is being filmed now and will be released when production is done. The catalog `status` stays `planned`, and the "Sample listing" labels stay, until videos are delivered and the owner approves the release.

## D14. OSHA claims checked against sources

Date: 2026-12-03. Owner request in chat: "Fix those OSHA claims." Source: Claude's homepage assessment, section 3.

**Checked:**
- **The Top 10 list.** https://www.osha.gov/top10citedstandards (read 2026-12-03, page marked "Updated: 10/5/26") shows "Fiscal Year 2026 (Oct. 1, 2025, to Aug. 31, 2026)", preliminary. Its 10 standards and their order match `TOP10` exactly. The page gives no citation counts and no streak. No change.
- **The streak.** Safety+Health Magazine (NSC), 2026-09-15, https://www.safetyandhealthmagazine.com/fall-protection-remains-atop-oshas-annual-top-10-list-of-most-frequently-cited-standards/ : "For the 16th consecutive fiscal year, Fall Protection – General Requirements is OSHA's most frequently cited standard, the agency announced Tuesday during the 2026 NSC Safety Congress & Expo."

**What changed (English and Spanish, `i18n-es.js` `?v=20261203g`):**
- Home: "...for 15 straight years. Most crews still train from the same binder." becomes "Fall protection has been OSHA's most cited standard for 16 years in a row. We build training around the citations inspectors actually write." The "same binder" claim had no source.
- Intel KPI: "15 · FY2011 to FY2025" becomes "16 · FY2011 to FY2026, preliminary".
- Home: "Generic safety libraries bury your crew in 400 titles. We publish fewer videos..." becomes "We focus on fewer topics, each built from a real OSHA or NIOSH case..." The "400 titles" claim had no source, and "we publish" implied finished videos.

**Recheck:** when OSHA publishes the final FY2026 list, confirm the order, then drop "preliminary".

**Not changed:** the coverage bars on the home page (`cover()`) use decorative widths. OSHA publishes no counts on that page. Listed in the assessment as a later item.

## D15. Artwork held to OSHA, CFR and PPE standards (PR A)

Date: 2026-12-03. Owner, in chat: the review is Claude's to do, "by the book," held to OSHA, PPE and Code of Federal Regulations standards. Owner then said "Start PR A."

**Rule used.** Every image was opened at full size and checked against the CFR section for the task shown. If the picture should show a control (tie off, guard, seat belt, PPE) and it does not, the image fails. Things no picture can prove (glove voltage class, arc rating, gas readings, permits, training) are noted, not passed on faith. Lightning and storm scenes fail under OSHA's lightning guidance (stop outdoor work when thunder is heard), which is guidance, not a CFR section. Generated defects that read as unsafe or as injury also fail.

**Result: 24 pass, 26 fail.** A failing image is not deleted. The site shows the drawn SVG art in its place. Source of truth: `art_review` on each topic in `catalog.json` (posters) and `ART_OK` in `index.html` (industry posters, industry banners, production images, and the fallback list). A failed image can return only after it is remade and passes the same review.

**Correction to D8 and D9.** D8 said every industry scene showed correct practice. D9 said the roofing presenter was tied off. Both were wrong. The D8 roofing banner shows a worker with no visible connection, and the D9 roofer's lanyard runs from a side D-ring to an anchor at her feet.

### Topic posters (26): 12 pass, 14 fail

| Image | Result | Finding | Standard |
|---|---|---|---|
| arcflash | PASS | Arc hood and suit, rubber gloves with leather protectors, barricade. Cannot verify arc rating, label or energized work permit. | 1910.335, 1910.333, NFPA 70E 130.5 |
| confined | FAIL | Entrant has no head protection. Retrieval line, attendant with meter and blower are shown. | 1910.135, 1910.146 |
| crane | FAIL | Load rigged off center, tag lines not attached to the load, signal person near the end of the suspended beam. | 1926.1425(b), 1926.251 |
| dcsolar | FAIL | Sleeves rolled up with bare forearms at an open energized box. Gloves are not visibly rated. | 1910.335(a)(1), 1910.137, NFPA 70E 130.7 |
| dock | PASS | Both trailer wheels chocked, dock light green, hi-vis and gloves. | 1910.178(k)(1) |
| driving | FAIL | No seat belt visible across the driver. | 49 CFR 392.16 |
| eap | PASS | Head count at the posted assembly point, all in hard hats and hi-vis. | 1910.38 |
| fall | PASS | Self retracting lifeline from an overhead beam anchor to the dorsal D-ring. | 1926.502(d) |
| fire | PASS | Welder helmet down, welding screens, fire watch with extinguisher, welding blanket. | 1910.252(a)(2) |
| forklift | PASS | Operator restrained and in a hard hat, load low, pedestrian behind a guardrail. | 1910.178(m), (n) |
| guarding | FAIL | Operator's hands at the chuck of a lathe with the chuck shield open. No sign the machine is stopped or locked out. | 1910.212(a)(1), 1910.147 |
| h2s | PASS | Personal gas monitor at the collar, hard hat, glasses, walking with the windsock in view. Cannot verify alarm settings. | 1910.1000 |
| hazcom | FAIL | Container label text is unreadable, liquid dripping from pipes over chemical storage, damaged SDS binder. | 1910.1200(f)(1), (g)(8) |
| hearing | FAIL | Unguarded abrasive wheel throwing sparks toward the worker. | 1910.215(a)(1) |
| heat | PASS | Shade, water, rest, cooling towels, PPE on. | Heat injury and illness prevention practice |
| ladder | FAIL | Extension ladder set far shallower than 4 to 1, top not secured. | 1926.1053(b)(5)(i), (b)(6) |
| loto | PASS | Lock and tag on the disconnect, hard hat, glasses, gloves. Cannot verify zero energy. | 1910.147(d) |
| overhead | FAIL | Boom raised toward power lines with a storm overhead. | 1926.1408, 1926.1407 |
| respirator | FAIL | Facial hair at the facepiece seal. | 1910.134(g)(1)(i)(A) |
| roofedge | PASS | Guardrail on the roof edge and around the skylight. | 1910.28(b)(3), 1926.502(b) |
| scaffold | FAIL | Access ladder leans on the platform with no extension above it and no securing. | 1926.451(e)(1), 1926.1053(b)(1) |
| silica | PASS | Water on the blade, half mask respirator, eye and hearing protection. | 1926.1153 Table 1 |
| tools | FAIL | Circular saw lower blade guard not visible. | 1926.304(d), 1910.243(a)(1) |
| tower | FAIL | Climbing a fixed ladder with the lanyard hanging free; no ladder safety system. | 1910.28(b)(9), 1910.29(i) |
| trench | FAIL | Vertical walls with no protective system around the worker; spoil at the edge; duplicated hard hat defect. | 1926.652(a)(1), 1926.651(j)(2) |
| workzone | PASS | Spotter beside, not behind, the backing dump truck; cones, drums, hi-vis. | 1926.601(b)(4), MUTCD 6E |

### Industry posters (10): 3 pass, 7 fail

| Image | Result | Finding | Standard |
|---|---|---|---|
| construction | FAIL | Lanyard anchored at foot level on the beam, storm sky. | 1926.502(d)(16)(iii) |
| electrical | FAIL | Open panel arcing, outdoors in lightning. | 1910.333(a)(1) |
| general | FAIL | Red streaks on a worker's face read as an injury (generated defect). | Image defect |
| manufacturing | FAIL | Sparks pass through chain link cells into the walkway. | 1910.252(b)(2)(iii) |
| oilgas | PASS | Hard hat, glasses, FR coveralls, gloves, gas monitor. | 1910.132, 1910.1000 |
| roofing | FAIL | Lifeline clipped to the front of the harness. | 1926.502(d)(17) |
| solar | PASS | Hard hat, hi-vis, glasses, gloves. | 1910.132 |
| transport | FAIL | Pre-trip inspection outdoors with lightning in view. | OSHA lightning guidance |
| warehouse | PASS | Pedestrian behind a guardrail, forklift load low. | 1910.178(n) |
| wind | FAIL | Lanyard not visibly connected; blade and hub geometry wrong. | 1910.140, 1910.28 |

### Industry banners (10): 7 pass, 3 fail

| Image | Result | Finding | Standard |
|---|---|---|---|
| construction | FAIL | Welder with no eye or face protection; worker standing on top of a beam above the rail. | 1926.102, 1926.501 |
| electrical | PASS | Face shield, gloves with leather protectors, barricade, operating controls with the door closed. | 1910.335 |
| general | PASS | Hard hats, glasses, hi-vis, eyewash and extinguisher posted. | 1910.151(c), 1910.157 |
| manufacturing | PASS | Robots inside enclosed cells, workers in a marked aisle with glasses and earmuffs. Cannot verify screen filter rating. | 1910.212, 1910.95 |
| oilgas | PASS | Hard hats, glasses, FR coveralls, gas monitors. | 1910.132 |
| roofing | FAIL | Right hand roofer has no visible connection on a steep roof. | 1926.501(b)(11) |
| solar | PASS | Two person carry, hard hats, gloves, glasses. | 1910.132 |
| transport | PASS | Wheels chocked, walkaround with hard hat and hi-vis. | 49 CFR 396.13 |
| warehouse | FAIL | Pedestrian walking in the forklift travel lane. | 1910.178(n)(4), 1910.176(a) |
| wind | PASS | Both lanyards connected to roof anchors, hard hats. Cannot verify lanyard length. | 1910.140 |

### Production images (4): 2 pass, 2 fail

| Image | Result | Finding | Standard |
|---|---|---|---|
| hero | PASS | Presenters standing on a set, hard hats and hi-vis, no task shown. | None |
| concept-solar | PASS | Hard hat, glasses, hi-vis. | 1910.132 |
| concept-roofing | FAIL | Lanyard from a side D-ring to an anchor at her feet. | 1926.502(d)(17), 1910.140(d) |
| concept-utility | FAIL | Spoil and rocks at the trench box edge, box top below the spoil. | 1926.651(j)(2), 1926.652(g) |

## D16. Coffee & Toolbox: free talks for site safety managers

Date: 2026-12-03. Owner, in chat: a free section for site safety managers who need a fresh talk every morning, built from real safety news with a "sipping coffee with other SSMs" feel. Two kinds: what happened in safety (incidents, citations, new rules) and the big picture (what big world topics like AI mean for safety, jobs and daily work). Free, to bring traffic.

**What exists:** route `#toolbox` (nav "Toolbox", ES "Charlas"). Talks live in `toolbox.json`, English and Spanish. Each talk: what happened, why it matters to the crew, the standard when one applies, 3 crew questions, and a link to the original source. Tabs: "Today in safety" and "Big picture". If the file fails to load, the page says so.

**Content rules:**
- Every fact comes from the linked source, checked against the original page before publishing. No invented stories, quotes or numbers.
- Our own words, never copied text.
- Proposed OSHA penalties are labeled as contestable. Opinion is labeled as ours ("Our read, not a finding").
- Companies are described, not named, in headlines.
- When a publication date is unknown, show the year only.

**Launch set (7 talks), each verified on 2026-12-03:**
- 4 Today: OSHA releases of Oct. 1, Oct. 7 and July 15, 2026, and the CSB Deer Park report of Feb. 23, 2026.
- 3 Big picture: the NIOSH humanoid robot notice (OH&S, Nov. 23, 2026), the NAHB analysis of AI exposure in construction (HousingWire, Oct. 1, 2026), and the NSC and Wolters Kluwer Enablon AI survey (ISHN, 2026).

**Owner decision, 2026-12-03 (option B):** the owner approves this page and the kinds of topics once (the 2 tabs and the content rules above). After that, new talks post to `toolbox.json` on their own without a daily merge. Each automatic update may change only `toolbox.json`, must follow the content rules, and is reported to the owner. The owner can remove any talk. Everything else on the site still needs the owner's merge. Not set up yet: the daily run is configured after this page is live.

## D17. Homepage redesign (PR #23)

Date: 2026-12-03. Owner directive: "Master homepage redesign" with a reference image. Owner approved in chat: the new headline, and "In production" in place of "Sample". The reference is a direction, not a spec; where it shows something that is not true for us, the honest version wins.

**New home order:** hero, Browse by Hazard Category, Featured Collections, Coffee & Toolbox briefing, Business Solutions, plans waitlist (kept), FAQ (kept, holds the "not OSHA certified" answer), closing call to action.

**Header:** Explore menu (Training library, Industry libraries, Safety intelligence), Toolbox link, Business menu (Custom production, Corporate and enterprise, Consultant partners, Plans, About us), a search box over the real catalog, EN/ES, and a gold Request Training button. Menus are disclosure buttons with `aria-expanded`; Escape closes them. Search is a combobox: arrow keys move, Enter opens a topic or the library filtered by the words typed. Under 1180 px everything sits in the Menu panel.

**Where the reference and the truth differ (Ask why first):**
- Reference "AVAILABLE" badges: our library videos are not produced yet. Badges say "In production" (owner approved).
- Reference hazard tiles (LOTO, Hazard Communication, Confined Spaces, Solar, Heavy Equipment): tiles are our 7 real catalog categories with live counts, so a tile never points at an empty page. Clicking a tile opens the library filtered to it.
- Reference "Healthcare" collection: we have 0 healthcare topics, so there is no healthcare card. The 7 collections are trades we cover, with live counts.
- Reference briefing dates: replaced by the 3 newest real talks from `toolbox.json` (D16), each linked to its talk.
- Reference social icons: none added; no account links exist.
- Reference hard hat logo: the approved oval logo stays until the owner sends a new mark.
- Reference hero worker image: not generated, because image spend is not approved. The hero and closing banner use 2 banners that passed the D15 review (oil and gas, wind).

**Removed from home, and where it went:**
- Logo block beside the headline: the reference has none. The logo stays in the header and footer. **Needs owner confirmation.**
- Rotating hero carousel: replaced by one hero; the 4 featured topics stay in the library.
- Most cited, industry and topic pack rails: the intelligence brief is under Explore and in the "OSHA Most Cited" card; industries are the collections; topic packs stay on #market.
- "16 years" intelligence panel and "Cases, not clip art": the same facts live on #intel and in the FAQ.
- Tailgate phone panel and How it works: moved to #custom, beside the request form.

**Images:** only images that passed D15. Excavation has no passing photo, so its tile shows the drawn scene. New photos (hero, Excavation, Health) wait for the owner's approval of about $0.50 of image credits and the same D15 review.

## D18. New homepage photos (hero and Excavation tile)

Date: 2026-12-03. Owner approved about $0.50 of image spend in chat. Made with Grok image generation on the owner's connected account: 4 images plus 2 edits, $0.12 in total. vidIQ and Canva were out of credits, and Gemini needs billing turned on.

Reviewed under the D15 rules (29 CFR 1926, PPE, and what a crew would copy):

| Image | Result | Checked |
|---|---|---|
| Hero | Pass, then removed | Hard hat (1926.100), safety glasses (1926.102), high visibility vest, gloves, long sleeves, boots. Standing on level ground. Nobody at height, no open edge, no suspended load. |
| Hero, second candidate | Not used | Passed. The first had more dark space for the headline. |
| Excavation, first try A | Fail | Spoil piles at the trench edge (1926.651(j)(2)). Ladder does not reach 3 feet above the top (1926.1053(b)(1)). |
| Excavation, first try B | Fail | Loose rock and clods within 2 feet of the edge (1926.651(j)(2)). |
| Excavation, edit of B (`assets/home/excavation-*`) | Pass | Worker inside a trench box (1926.652). Ladder within the box, leaning, rails more than 3 feet above the top (1926.651(c)(2), 1926.1053(b)(1)). Spoil pile well back, edges clear (1926.651(j)(2)). No water in the trench (1926.651(h)). Supervisor well back from the edge. Full PPE on both workers. |
| Excavation, other edit | Not used | Passed. The chosen one is cleaner. |

**Owner decision, 2026-12-03:** the owner rejected the Grok hero as not cinematic and said not to use Grok for the hero. The hero stays on the oil and gas banner, and the Grok hero files were deleted. Only the Excavation photo is used, on the homepage only. The `trench` product poster stays rejected under D15 and is not replaced.

## D19. Daily talks and weekly OSHA check are automated

Date: 2026-12-03. Owner, in chat: "Set up the daily talks. Set up the weekly OSHA checks." This carries out option B from D16.

**Daily talk (every morning, 4:37 a.m. Central, before crews roll out):** a fresh session finds 1 safety story from the past 14 days, checks every fact against the original page, and writes the talk in English and Spanish. It runs `tools/check_toolbox.py` and opens a PR. It merges that PR only when the PR changes `toolbox.json` alone and the check passes. Wednesdays it looks for a "Big picture" talk (AI and the future of safety work); other days "Today in safety". If nothing can be verified, nothing is posted. The owner gets a notice with the title and source either way, and can ask for any talk to come down.

**Weekly OSHA check (Sundays, 7:13 p.m. Central):** a fresh session reviews the past week of OSHA news, Federal Register OSHA documents and enforcement changes, then compares them with what the site says. Anything out of date goes in a PR with sources, and the owner merges it. Nothing is merged automatically.

**Why a checker script:** the daily run merges without a person reading it first, so `tools/check_toolbox.py` blocks the mistakes a script can catch: missing Spanish, fewer than 3 crew questions, a source that is not a full https link, HTML, em dashes, certification claims, and any edit or removal of a published talk.

**Sources, so the run never waits on the owner:** first OSHA pages through Composio when the run has it, then sources the cloud reaches directly (CSB, the Federal Register API, ISHN, Occupational Health & Safety, EHS Today, Construction Dive, NSC). A trade press article can be the linked source when it names its own source, and the talk reports only what the article states. Unverified stories are skipped; a day with nothing verifiable posts nothing.

**Network:** a personal cloud environment named "gulf-coast-safety" allows CSB, the Federal Register, DOL, CDC/NIOSH and trade press. osha.gov refuses requests from the cloud container, so the runs read OSHA pages through the Composio sandbox.

## D20. Free checklist pack: first lead magnet (approved by the owner 2026-12-03)

Date: 2026-12-03. Owner work order: "GCS Free Safety Checklist Lead Magnet". Full discovery and design: `docs/CHECKLIST-LEAD-MAGNET.md`.

**Ask why first, short answers:**
- The Incident Brief Jotform (`263351579250055`) exists to collect explicit newsletter consent with an on-screen confirmation. It replaced a mailto signup on 2026-12-02 (commit `2aa298a`) because mailto depends on the visitor tapping Send. It is **not reused** for checklist requests, because a download request is not marketing consent.
- The production request Jotform (`263344703498060`, 3 submissions) is the sales pipeline. It is **not changed** (same reason as D10 and D12).

**What the PR adds:** 3 checklist drafts in English and Spanish (source in `_checklists/`, which GitHub Pages does not publish), a `#checklists` request page linked from Explore and the footer, a Spanish glossary draft (`docs/GLOSSARY-ES.md`), editorial connection proposals (`docs/EDITORIAL-CONNECTIONS.md`) and a roadmap with pricing arithmetic (`docs/PRODUCT-ROADMAP.md`).

**Owner approval, 2026-12-03:** "I approve it all", then "Release now" when asked whether the 57 items had been reviewed and should be released. That approval covered:
- **Release.** DRAFT marks removed, Rev. 1.0, published as HTML and PDF in `assets/checklists/` (English and Spanish).
- **Delivery option A.** A dedicated Jotform, "Free Safety Checklist Pack" (`263363471034049`), with bilingual labels, the 3 checklists preselected, an unchecked Incident Brief box, a thank-you page with the 6 PDF links. An autoresponder email could not be set up through the Jotform connector, so the owner adds it in Jotform (Settings, Emails, Autoresponder) if wanted. It is embedded on `#checklists` in place of the email-app form. The Incident Brief opt-ins on this form are a second source for the newsletter list; export them together with the Incident Brief form.
- **Privacy wording** added to "What we collect".
- **Spanish.** Glossary terms marked "Approved by owner". No term is claimed as field validated.

**Known trade-off:** the PDFs are public files. Anyone with the link can download them without the form. The form is the easy path, not a lock.

**Not changed:** prices, plan labels, Stripe, `PLANS_LIVE`, `MARKET_LIVE`, Supabase, both older Jotform forms, Coffee & Toolbox.

**Still proposals:** the editorial connections (`docs/EDITORIAL-CONNECTIONS.md`) and the roadmap stages A to G with their pricing (`docs/PRODUCT-ROADMAP.md`). Building any of them, or any price change, is its own work order.

## D21. Cinematic posters for the 14 library topics that had none

Date: 2026-12-04. Owner, in chat: the library topics ladder safety, scaffold inspection, trench collapse, overhead power lines, solar DC hazards, HazCom and SDS, confined space entry, hearing conservation, respiratory fit and use, crane rigging, machine guarding, wind tower climbing and rescue, hand and power tools, and defensive driving "none of them got play cards", and "Please make it cinematic." These are the 14 topics whose posters failed D15. This replaces the D18 note that the `trench` poster would not be replaced, because the owner has now asked for it.

**How they were made:** Grok image generation (`grok-imagine-image-2.0`) on the owner's connected account, because vidIQ had 6 credits left (not enough for 1 image) and Canva and Gemini were still unavailable. Each prompt names the control the D15 review found missing. Style: film still, anamorphic lens, golden hour rim light, teal shadows, dark upper third for the card title. 21 confirmed generations at $0.04 and 1 edit at $0.07, so $0.91 confirmed. A first batch call timed out and a background batch hung; those requests may also have been billed, at most about $0.84 more.

**Review (same D15 rule: open at full size, check the control against the CFR section, note what no picture can prove):**

| Image | Result | Checked | Standard |
|---|---|---|---|
| ladder | Pass | Steep pitch near 4 to 1, rails past the eave, climber faces the ladder with 3 points of contact, hands free. Tie off at the top not visible. | 1926.1053(b)(1), (b)(5)(i) |
| scaffold, first try | Fail | Legs stood on stacked blocks. | 1926.451(c)(2)(ii) |
| scaffold, edit | Pass | Base plates on a continuous mud sill, full planking, top rails and midrails, internal stair access, inspector at the base before the shift. Toeboards not clearly visible at every level. | 1926.451(b), (c)(2), (e), (f)(3) |
| trench | Pass | Worker inside a trench box, ladder extends about 3 feet above the top, spoil piled well back, dry floor, supervisor back from the edge. | 1926.652(a)(1), 1926.651(c)(2), (j)(2) |
| overhead, first try | Fail | Foreground wires appeared to pass over the boom truck. | 1926.1408 |
| overhead, second | Pass | Boom stowed in its cradle, lines and towers far off to one side, spotters, flagged boundary. Distance cannot be measured from a picture. | 1926.1408(a), (b) |
| dcsolar | Pass | Sleeves down, long cuff insulating style gloves with protectors, lock on the box, kneeling at a ground mount, nobody on panels. Glove class and arc rating cannot be verified. | 1910.335(a)(1), 1910.137 |
| hazcom | Pass | Closed containers with GHS pictograms, goggles, nitrile gloves, dry floor, wall cabinet. Label text is not legible at poster size. | 1910.1200(f), (g)(8) |
| confined | Pass | Entrant in hard hat and harness on a tripod retrieval line, attendant with a gas meter, blower and duct into the opening, barricades. Permit not shown. | 1910.146(d)(5), (k)(3), 1910.135 |
| hearing | Pass | Earmuffs, glasses and hard hat beside a fully enclosed compressor, ear protection sign. No grinding or exposed moving parts. | 1910.95(i) |
| respirator | Pass | Clean shaven, half mask with P100 cartridges, user seal check with palms over the cartridges. | 1910.134(g)(1)(i)(A), App. B-1 |
| crane, first try | Fail | Workers appeared to stand under the suspended beam. | 1926.1425(b) |
| crane, second | Fail | A rope ran from the sling to the signal person. | 1926.1425, 1926.1419 |
| crane, third | Pass | Level beam on a balanced 2 leg sling, a tag line from each end to a worker off to the side, ground under the load empty, signal person holds no rope. | 1926.1425(b), 1926.1419 |
| guarding | Pass | Clear chuck shield closed, hands on the carriage handwheel, glasses, no gloves near rotating parts, gears enclosed. | 1910.212(a)(1) |
| tower | Pass | Climber on a fixed ladder connected to a ladder safety system on a front harness attachment, hard hat. Rail versus cable type is not clear. | 1910.28(b)(9), 1910.29(i) |
| tools, first to third tries | Fail | Blade cutting over the sawhorse, board not clamped, lower guard hidden. | 1926.304(d), 1910.243(a)(1) |
| tools, fourth | Pass | Pre-use inspection of an unplugged drill and its cord, circular saw at rest with the guard closed, GFCI box on the bench. Cord condition cannot be verified. | 1926.300(a), 1926.404(b)(1) |
| driving, first try | Fail (found by the owner) | Truck in the left lane of a 2 lane road, the wrong side for U.S. traffic. | Image defect |
| driving, second | Pass | Truck in the right hand lane (yellow center line on its left, white edge line on its right), driver on the left, shoulder belt on, both hands on the wheel, no phone. | 49 CFR 392.16 |

**Result:** all 26 topic posters now pass. `art_review` is `pass` for the 14 in `catalog.json`, and they are added to the `ART_OK` fallback list in `index.html`. The old failed images were replaced at the same paths. The industry posters and banners that failed D15 are unchanged.

**Not changed:** prices, `PLANS_LIVE`, `MARKET_LIVE`, labels ("In production" stays on every topic), Stripe, Supabase.

## D22. Business model locked: content provider, not an LMS

Date: 2026-12-04. Owner, in chat, titled "GCSG final business model correction," followed by "one more strategic point." This decision governs every website and backend work order from here on. Where an earlier roadmap item or site line conflicts with it, this decision wins and the item is rewritten before it is built.

**Position.** Gulf Coast Safety Group sells finished safety content plus a supplemental knowledge check and completion record. It complements the customer's existing safety program. It does not replace the customer's LMS, safety department or official training recordkeeping system, and it does not administer the customer's training program.

**What a customer buys (one downloadable package per briefing):**

1. Finished MP4 safety video.
2. Permanent GCSG cinematic intro.
3. Permanent GCSG outro carrying the universal QR code.
4. Employee knowledge check.
5. Employee completion acknowledgment.
6. Downloadable completion record format (for import into the customer's own system).
7. Product documentation.

The customer downloads the video and runs it inside its own training operation. It never has to manage employees through the GCSG website.

**One permanent QR code.** Every GCSG video carries the same code. The employee scans it, enters company and employee details, takes the knowledge check, and the platform matches the submission to the right company and briefing and creates a completion record. No per-customer or per-video codes.

**Where each record goes. Every completed submission is:**

- Delivered to the purchaser: the person at the company who bought the video or package. Everything goes to that person, by email or secure download. GCSG does not deal with or track the company's safety administrator; the purchaser forwards records to whoever they choose (owner correction, 2026-12-04).
- In a format the purchaser can import into the company's own recordkeeping system.
- Retained by GCSG as an independent submission record for verification, customer support and dispute resolution.

**The balance the owner will not compromise on:**

- Customer gets a finished safety product.
- Customer controls its own training records.
- GCSG keeps verifiable proof of submissions, so a claim that "I completed it" or "the QR system failed" can be checked against history.
- GCSG is not responsible for administering the customer's training program.

GCSG's retained records need security, a written retention policy, access controls and audit logs. Retention period, deletion rules and the privacy policy wording are open owner and legal decisions (see below). A completion record is a record of a submission, never a certification.

**Website scope.** Needed: product catalog, purchase and checkout, customer purchase history, secure video downloads, invoices and receipts, product documentation, customer support, and a lightweight completion portal (the QR landing, knowledge check and acknowledgment). Not a requirement: a customer-facing LMS, employee rosters managed on GCSG's site, or a mandatory ongoing training dashboard. Do not overengineer.

**What this changes in existing plans (rewrite before building, no code changed in this decision):**

- `ROADMAP.md` 3.2 "Training records dashboard": replaced by the completion portal and record delivery above.
- `docs/PRODUCT-ROADMAP.md` stage D: rewritten to the record model above. Stage G (subcontractor oversight across companies) conflicts with "do not administer the customer's program" and is parked.
- Site copy that promises a dashboard: the Company plan list (`index.html` line 478, "Training records dashboard") and the corporate "Training records" item (line 629). Change only through a work order; plans stay closed (`PLANS_LIVE=false`).
- Video access: the backend today plays videos through expiring player links (`video-access`). The package model needs secure downloads of the MP4. That is a backend work order.
- Earlier delivery idea (memory of the owner's chat, Nov 2026): one Google Drive folder per client with a view-only results Sheet and a separate quiz form per client. Superseded by one permanent QR code, automatic record delivery to the administrator, and GCSG's own retained copy.

**Open owner decisions before the completion portal is built:**

1. How records reach the purchaser: email per submission, a daily or weekly digest, or a secure download link.
2. Import format: CSV is the default proposal; name any system a buyer has asked for.
3. How an employee's company is matched: a company code printed in the package documentation, or the employee picks from a list. A free text company name will not match reliably.
4. Retention period for GCSG's copy and what happens when a customer asks for deletion.
5. Privacy policy and terms wording for worker names and scores (legal review, Roadmap 1.2).

## D23. Safety feed ticker, all screen sizes (owner request 2026-12-11, phones added 2026-12-15)

Owner asked for a scrolling news style ticker across the site, desktop only, showing toolbox talks and safety topics, matching the site design.

- **Where:** a 38 px bar inside the sticky header, so it stays visible while scrolling. Hidden at 900 px and narrower (phones and small tablets). Gold label, matte black bar, cyan and gold tags, Chakra Petch and Inter, same as the rest of the site.
- **What it shows:** the 12 newest Coffee & Toolbox headlines from `toolbox.json` (each links to `#toolbox`), alternating with 12 short field tips in the `TIPS` const in `index.html`. New daily talks appear in the ticker automatically. English and Spanish (usted form, like the rest of the site).
- **Copy rules:** tips cite the OSHA standard where a number is given, make no compliance guarantees, and use no dashes. Headlines pass through a filter that turns any dash into a space. The word "quiz" is not used.
- **Behaviour:** pauses on hover or keyboard focus. With reduced motion turned on it does not scroll; visitors can swipe it sideways instead. The duplicate copy used for the seamless loop is hidden from screen readers and from keyboard tab order.
- **Not changed:** prices, `PLANS_LIVE`, `MARKET_LIVE`, legal text, Stripe, Supabase, `toolbox.json`, `i18n-es.js`.
- **Phones (2026-12-15):** owner asked for the ticker on the mobile site too, so it now shows at every width. At 900 px and below the bar is 32 px tall with a smaller label and tags, and it scrolls at 45 px per second instead of 70 so headlines stay readable on a narrow screen. At 480 px and below the label tightens so the feed gets more room. The sticky header grows from 65 to 97 px on phones; scroll padding is 118 px there so anchors land below it. The open mobile menu starts under the ticker and its max height leaves room for it. Reduced motion still stops the scroll and allows a sideways swipe.

## D24. Honest Spanish claim and homepage text without JavaScript (owner request 2026-12-15)

A partner review found two problems: the site promised bilingual videos while only Fall Protection had a finished Spanish version, and crawlers that do not run JavaScript saw almost no homepage text.

- **Spanish claim:** one line, in English and Spanish, under "Watch a sample" and in both FAQ answers to "Is every video in Spanish too?": "Fall Protection is available in English and Spanish now. Other Spanish versions are in production, with dates on request." Custom packages still promise English and Spanish delivery, because that is what the owner sells. Packages and prices did not change.
- **Category names on samples:** the Backing Vehicle and Arc Flash previews now read "Struck By: ..." and "Electrical: ...", so they line up with the QR Knowledge Check categories (STRK001, ELEC001) named on the page.
- **Without JavaScript:** `<main>` now holds the company name, the $250 and $400 packages, what every package includes, the finished samples with their languages, the Spanish line, the not endorsed by OSHA line and records@gcsafetygroup.com. `render()` replaces it as before, so the look with JavaScript is unchanged. Added a homepage title and description that name the offer, and JSON-LD (`ProfessionalService` with both packages as offers, Conroe TX, records@ email, no street address).
- **When to update:** when another Spanish version is finished, add it to `SAMPLES`, the static sample list in `<main>`, and change or remove the Spanish line.
