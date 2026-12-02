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
- **Payment risk outside this switch:** the 3 monthly plan Stripe Payment Links (`PLAN_LINKS`) and the billing portal link sit in the page source as plain URLs. Hiding them with `PLANS_LIVE=false` does not stop someone who reads the source from opening them. If they are live mode links, a person could subscribe to a plan whose library does not exist. Stripe mode is **unknown** (owner believes test mode, not checked).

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

**Unknown:** whether this exact code is what is deployed to Supabase. The owner believes the backend was deployed but has not checked. Until someone confirms it in the Supabase dashboard, these safeguards are expected, not verified. None of them covers the Stripe Payment Links in point 5, because those links skip the backend entirely.

### Open items for review

- Confirm deployed Supabase functions match the `platform-backend` code. **Unknown.**
- Confirm Stripe mode for the 3 Payment Links. **Unknown.**
- Decide whether the Payment Links should stay in the public source while plans are closed. ChatGPT to evaluate and classify; owner to decide.
