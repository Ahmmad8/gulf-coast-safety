# Phase 1 deployment proposal

**Status (updated 2026-12-02): steps 1 to 4 DONE, step 5 deferred, the Sandbox test event (step 6.3) not performed. Record: DECISIONS.md D6.** Original status: PROPOSAL ONLY. Written by Claude on 2026-12-02. Every step needs the owner's separate, explicit approval, as the Phase 1 work order requires. Approving this proposal does **not** approve live payments, `MARKET_LIVE`, either `PLANS_LIVE`, monthly plans, or a video host.

What deploying achieves: the Phase 1 fixes (R1, R2, R3, R9, R10, language checks) start protecting the backend that already runs on Supabase. Until then they exist only in GitHub and in local tests. Customers are unaffected either way, because the store is still hidden behind `MARKET_LIVE=false`.

## Order of steps

The migration must go first: the new functions call database functions that only the migration creates.

| Step | What | Who | Approval needed |
|---|---|---|---|
| 0 | Merge the Phase 1 PR | Owner | Yes, merge |
| 1 | Back up the database (Supabase dashboard > Database > Backups, or a `pg_dump`) | Owner or Claude | Yes |
| 2 | Apply migration `supabase/migrations/20261203000000_payment_integrity.sql` | Claude, through the owner's Supabase connection | **Yes, production migration** |
| 3 | Deploy `stripe-webhook`, `create-checkout`, `video-access` from the merged commit | Claude, through the owner's Supabase connection | **Yes, function deployment** |
| 4 | Add refund and dispute events to the **Sandbox** webhook | Owner in Stripe, or Claude through the owner's Stripe connection | **Yes, Stripe configuration** |
| 5 | Decide the preview JWT setting for `video-access` | Owner | **Yes** (see below) |
| 6 | Verify (below) | Claude and owner | n/a |

## Step 2: migration

- File: `supabase/migrations/20261203000000_payment_integrity.sql` (new; it does not edit the 2 migrations already applied).
- Adds 5 tables (`checkout_carts`, `order_grants`, `payment_reviews`, `payment_refunds`, `payment_disputes`), 3 columns and a status rule on `orders`, and 7 functions. The 4 functions that change access are callable only by the service role.
- Compatibility: Phase 0 found 0 function requests, so `orders` should be empty. The new `orders_status_check` rule allows only the statuses the new code writes; an existing row with any other status would make the migration fail safely (nothing applied). Check before applying: `select status, count(*) from orders group by 1`.
- Tested: applied cleanly on PostgreSQL 16 after the 2 existing migrations, in the local suite.
- Rollback: restore the step 1 backup, or drop the 5 new tables, the 7 new functions, the 3 new `orders` columns and `orders_status_check`. No existing data is changed by the migration.

## Step 3: functions

| Function | Today (Phase 0) | After | JWT setting |
|---|---|---|---|
| `create-checkout` | v6 | Merged Phase 1 commit | Keep `verify_jwt: true` (customers are signed in) |
| `stripe-webhook` | v6 | Merged Phase 1 commit | Keep `verify_jwt: false` (Stripe cannot send a JWT; the code checks Stripe's signature) |
| `video-access` | v5 | Merged Phase 1 commit (behavior unchanged) | See step 5 |

Each function now has a `handler.ts` and imports `../_shared/checkout.ts` (create-checkout), so the deploy must include the `_shared` folder.

Secrets: no new secrets are required. Existing: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, Supabase defaults. Kept unset: `PLANS_LIVE`, `PLAN_PRICES`, `BUNNY_LIBRARY_ID`, `BUNNY_TOKEN_KEY`. `SITE_URL` and `BOTH_LANG_CENTS` use their code defaults.

Rollback: redeploy the `platform-backend` versions (`4109ad7`). They would still run against the migrated database, because the migration only adds things. They would lose the Phase 1 fixes.

## Step 4: Stripe webhook events (Sandbox)

Current Sandbox destination "energetic-rhythm" listens to 5 events. Add these 4:

- `charge.refunded`
- `charge.dispute.created`
- `charge.dispute.updated`
- `charge.dispute.closed`

Live mode has no webhook today. **Do not add a live webhook** until the owner approves going live.

## Step 5: preview JWT decision

`video-access` is deployed with `verify_jwt: true`, which may block previews for visitors who are not signed in (DECISIONS.md D5). Recommended: set `verify_jwt: false` for `video-access` only; the function already checks sign-in and purchases for full videos. This only matters once a video host and previews exist, so it can wait until then.

## Step 6: verification without live payments

1. Supabase: the 3 functions show the new versions; the 3 new tables exist.
2. Database: as `anon`, calling `apply_payment_state` is refused.
3. Stripe Sandbox: use **Send test events** on the webhook for `charge.refunded` and `charge.dispute.created`. Expected: HTTP 200, and a new row in `payment_reviews` ("no store order yet"), because Stripe's sample events match no order.
4. `create-checkout` with no sign in returns 401.
5. A full Sandbox purchase test needs a live topic with a video file, a video host and a test key: **NOT PART OF THIS PROPOSAL.**

## Remaining unknowns and risks

- Stripe key mode in Supabase is UNKNOWN. If it is a live key, step 6.3 still uses only Sandbox test events, which the live key never sees.
- The deployed function code was never byte-compared; deploying replaces it.
- The limitations in DECISIONS.md D5 that still apply after deployment: failed or reversed refunds need the owner procedure, and video links already issued keep working until they expire. (Early refund and dispute events were fixed in the review corrections and are no longer a limitation.)
