# Marketplace backend (Supabase + Stripe + Bunny Stream)

The public site stays on GitHub Pages. This folder adds the parts that need a server.

- supabase/migrations: database tables and access rules. Customers only see their own orders, entitlements and subscription. Paid video IDs (product_media) are readable only by the server.
- create-checkout: builds a Stripe Checkout session from database prices. Only products with status "live" can be bought.
- stripe-webhook: verifies Stripe's signature, records each event once, grants access after payment, and tracks subscription status.
- video-access: returns a Bunny Stream player link that expires (30 min previews, 2 hours full videos) only to buyers or active subscribers.

## Secrets set in Supabase (never in this repo)
STRIPE_SECRET_KEY (test key first), STRIPE_WEBHOOK_SECRET, BUNNY_LIBRARY_ID, BUNNY_TOKEN_KEY, SITE_URL, PLAN_PRICES (JSON of plan id to Stripe price id), PLANS_LIVE ("true" only when the library is live), BOTH_LANG_CENTS.

## Releasing a video
Upload the EN and ES files to Bunny, put their IDs in product_media, set the product status to "live". It becomes buyable and playable at once.
