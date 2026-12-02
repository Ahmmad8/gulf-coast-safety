# Phase 0: Owner verification checks

Written by Claude for the owner on 2026-12-02 under the approved Phase 0 work order. Claude's sandbox cannot reach Supabase or Stripe, so the owner performs these checks and sends screenshots. Claude records the results in `DECISIONS.md` section D3 as OWNER-REPORTED.

**Safety rules for every check**

- Look only. Do not click Save, Deploy, Delete, Edit, Activate, Deactivate, Roll, Reveal or Run.
- Never send a secret value, key, password or token. If a screen shows a value starting with `sk_live_`, `sk_test_`, `rk_`, `whsec_` or `eyJ`, crop or cover it before sending.
- One screenshot per check is enough unless a list is longer than one screen.

## Check 1: Database tables (item A)

1. Open https://supabase.com/dashboard/project/upxyzvdaarcdzmkjcklz/editor
2. Make sure the schema picker near the top left says **public**.
3. Screenshot the list of tables in the left column.

Expected 8 tables: `profiles`, `products`, `product_media`, `bundles`, `orders`, `entitlements`, `subscriptions`, `webhook_events`.

Optional extra evidence: tap `products` and screenshot the row count at the bottom. The seed file expects 26 rows, all `planned`. Do not edit any cell.

## Check 2: Deployed functions (item B)

1. Open https://supabase.com/dashboard/project/upxyzvdaarcdzmkjcklz/functions
2. Tap `create-checkout`. Screenshot the **Overview** or **Details** tab (it shows when it was deployed and any version number).
3. If the page has a **Code** tab, open it. Before sending anything, scan the code for `sk_live`, `sk_test`, `whsec_` or `eyJ`. If any appear, stop and tell Claude without sending the code. If none appear, send screenshots of the whole file, or copy the text into chat.
4. Repeat for `stripe-webhook` and `video-access`.

Source-controlled versions to compare against (branch `platform-backend`): `create-checkout` 100 lines, `stripe-webhook` 97 lines, `video-access` 62 lines. If the dashboard has no Code tab, the comparison is recorded as UNKNOWN.

## Check 3: Stripe webhook (item C)

1. Open https://dashboard.stripe.com/webhooks (live mode: no "Sandbox" banner at the top). Screenshot the list, even if it is empty.
2. If an endpoint is listed, tap it and screenshot its URL and its **Listening to** event list. Do not tap **Reveal** on the signing secret.
3. Switch to Sandbox (test mode) using the account menu, open Developers > Webhooks, and repeat steps 1 and 2.

The backend expects an endpoint at `https://upxyzvdaarcdzmkjcklz.supabase.co/functions/v1/stripe-webhook` listening to these 5 events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

## Check 4: Secret names (items D, E, F)

1. Open https://supabase.com/dashboard/project/upxyzvdaarcdzmkjcklz/functions/secrets
2. Screenshot the list of **names**. Supabase shows a digest, not the value. Crop the digest column if you prefer.

Names the source code reads:

| Name | Used by | Notes |
|---|---|---|
| `STRIPE_SECRET_KEY` | create-checkout, stripe-webhook | Mode (test or live) cannot be seen here |
| `STRIPE_WEBHOOK_SECRET` | stripe-webhook | |
| `PLANS_LIVE` | create-checkout | Backend plan switch. Value cannot be seen here |
| `PLAN_PRICES` | create-checkout | |
| `BOTH_LANG_CENTS` | create-checkout | Optional. Code defaults to 2500 |
| `SITE_URL` | create-checkout, video-access | Optional. Code defaults to https://gcsafetygroup.com |
| `BUNNY_LIBRARY_ID` | video-access | |
| `BUNNY_TOKEN_KEY` | video-access | |
| `SUPABASE_URL` | all 3 | Normally provided by Supabase automatically |
| `SUPABASE_SERVICE_ROLE_KEY` | all 3 | Normally provided by Supabase automatically |

**Stripe key mode (item D):** no safe screen shows whether the saved `STRIPE_SECRET_KEY` is test or live. If you remember which key you pasted, say so and it is recorded as owner recollection, not verification. Otherwise it stays UNKNOWN.

## Check 5: Monthly payment links (item G)

1. Open https://dashboard.stripe.com/payment-links in live mode.
2. Screenshot the list showing Crew, Company and Enterprise and their status.

## Check 6: Payment URLs in the website source (item H)

The website source (`index.html` line 309, `PLAN_LINKS`) holds 3 payment link URLs. Open each one in your phone browser. Opening a link does not charge anything; do not enter card details.

| Code name | URL |
|---|---|
| `starter` (Crew) | https://buy.stripe.com/aFaeVd57wbAGfTF5b77Zu03 |
| `pro` (Company) | https://buy.stripe.com/5kQaEX43s0W2ePBfPL7Zu04 |
| `ent` (Enterprise) | https://buy.stripe.com/14AcN543sgV05f132Z7Zu05 |

For each, screenshot what Stripe shows. A "no longer active" style message means it is one of the deactivated links. A checkout page means it is still active, and Claude must be told right away.

To match each URL to a plan exactly: in the Stripe payment links list, tap a plan and compare the URL shown on its page with the table above.

Line 308 also holds a 4th Stripe URL, the customer billing portal login (`https://billing.stripe.com/p/login/...`). It is not a payment link. Its status is optional to check: Stripe Settings > Billing > Customer portal.
