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
- **Payment risk outside this switch:** the 3 monthly plan Stripe Payment Links (`PLAN_LINKS`) and the billing portal link sit in the page source as plain URLs. Hiding them with `PLANS_LIVE=false` does not stop someone who reads the source from opening them. Stripe mode is **confirmed live** (see the 2026-12-02 check below). A person who opens one of these links from the source can subscribe and be charged for a plan whose library does not exist.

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

Still **unknown**: whether the deployed code is identical to the `platform-backend` branch (the dashboard list does not show code), whether the database migrations ran, and which secrets (Stripe keys, webhook secret, Bunny keys, `PLANS_LIVE`) are set. Until those are checked, the safeguards above are expected, not verified. None of them covers the Stripe Payment Links in point 5, because those links skip the backend entirely.

### Open items for review

- Functions deployed: **confirmed** 2026-12-02. Code match with `platform-backend`, migrations and secrets: **unknown.**
- ~~Decide whether the plan Payment Links should stay active while plans are closed.~~ Resolved 2026-12-02: owner deactivated them in Stripe. Whether the URLs should also come out of the site source is for ChatGPT to classify and the owner to decide.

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
- The site source holds 3 `buy.stripe.com` links (`PLAN_LINKS`). Whether those 3 URLs are exactly the 3 plan links above is **unknown**: the screenshots do not show the URLs. The $250 and $400 links do not appear in the site source.
- This corrects the owner's earlier belief that the links were test mode.

### Action taken, 2026-12-02

The owner deactivated the 3 monthly plan Payment Links (Crew, Company, Enterprise) in the live Stripe dashboard. Reported by the owner; not independently verified by Claude. Anyone opening those URLs should now see that the link is no longer available. To reopen plans later, reactivate them in Stripe and flip `PLANS_LIVE` only with the owner's written approval. The $250 and $400 production package links stay active in Stripe. Owner confirmed on 2026-12-02 that they are not sent to anyone and are not on the site. The owner plans to send prospects to the website instead of using these links directly.
