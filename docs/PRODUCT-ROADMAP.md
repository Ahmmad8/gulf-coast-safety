# Staged product roadmap and pricing arithmetic

Status: **recommendation only. Nothing here is built, priced or switched on.** Prices, plan labels, Stripe links, `PLANS_LIVE` and `MARKET_LIVE` are unchanged. Every price change needs the owner's written approval (CLAUDE.md).

## A note on the source

The Perplexity monetization roadmap was not in the repository, the owner's Google Drive search, or this conversation, so Claude could not check its exact figures line by line. The corrections below use (1) the rule the owner stated, "annual effective per-worker rates must reflect two free months", and (2) the prices already in the site and Stripe (`catalog.json` settings, `PRODUCT_BRIEF.md`). **To finish the review, add the Perplexity file to `docs/` and Claude will mark every number in it as correct or wrong.**

## 1. Pricing arithmetic

### The rule

"Two free months" means the customer pays for 10 months and gets 12.

- Annual price = monthly price × 10
- Effective monthly price = annual price ÷ 12 = monthly price × 0.8333
- Discount = 2 ÷ 12 = **16.7 percent**, not 20 percent (2 ÷ 10) and not 17 percent exactly
- Effective per-worker monthly rate = annual price ÷ 12 ÷ workers covered

The common mistakes this rule catches: annual = monthly × 12 (no free months); per-worker rate taken from the monthly price and labeled "annual"; or "2 months free" described as 20 percent off.

### Applied to today's plans (prices unchanged, shown for the arithmetic only)

| Plan (today) | Monthly | Workers in plan | Per worker, paid monthly | Annual (10 × monthly) | Effective monthly on annual | Per worker, annual effective |
|---|---|---|---|---|---|---|
| Crew | $299 | up to 25 | $11.96 | $2,990 | $249.17 | **$9.97** |
| Company | $499 | up to 100 | $4.99 | $4,990 | $415.83 | **$4.16** |
| Enterprise | $799 | unlimited | depends on headcount | $7,990 | $665.83 | at 250 workers **$2.66** (vs $3.20 monthly) |

Check: $2,990 ÷ 12 = $249.17; ÷ 25 = $9.97. $4,990 ÷ 12 = $415.83; ÷ 100 = $4.16. $7,990 ÷ 12 = $665.83; ÷ 250 = $2.66.

Per-worker rates are at the top of each band. A Crew customer with 10 workers pays $29.90 per worker monthly, or $24.92 per worker on the annual rate. Any per-worker figure must say which headcount it assumes.

### Two more arithmetic points found in today's prices

1. **The current pack price saves nothing.** Single topic $50; any 4 topics capped at $200 (`catalog.json`). 4 × $50 = $200, so the "cap" is the same as buying 4 singles. If a pack should be a deal, it has to cost less than the singles.
2. **A $199 trade collection at a $39 topic price only saves money at 6 or more topics.** 5 × $39 = $195, which is less than $199. 6 × $39 = $234, a 15 percent saving. So a $199 collection should hold at least 6 topics, or be priced below 5 × the single price.

## 2. Staged roadmap

Order is by what can earn soonest with the least new risk. Each stage is its own work order.

| Stage | Product | What must exist first | Depends on | Main risk | Recommendation |
|---|---|---|---|---|---|
| 0 (this PR) | Free checklist pack | Owner safety review, Spanish review, delivery choice | Nothing | Unreviewed safety content | Approve review, then Jotform option A |
| A | **$39 individual safety topic** (today $50) | Finished videos. Every library topic is still in production (D13) | Video delivery, checkout (`MARKET_LIVE`), Phase 1 backend | Selling something not yet delivered | Do not launch until at least 1 topic is filmed and the delivery path is tested end to end |
| B | **$199 trade collection** | Stage A, plus 6 or more finished topics per trade | A | Collections priced above the singles | At least 6 topics per collection, or price under 5 × single |
| C | **Headcount-banded subscriptions** | Finished library, a real worker count in the account, the records dashboard | A, D | Bands that do not match how buyers count workers | Keep today's 3 bands (25, 100, unlimited) and add annual at 10 × monthly. Show per-worker rates with the headcount stated |
| D | **QR knowledge check and completion records (D22)** | One permanent QR code, quiz content per briefing, a submissions table with audit log, delivery to the customer's administrator, CSV export | Supabase (Phase 1 base exists) | Storing worker names and scores is personal data | Privacy policy and retention rules approved first. No customer LMS or dashboard. Records are submission records, never certifications |
| E | **Weekly toolbox talk subscription** | Coffee & Toolbox already publishes daily (D19) | Incident Brief list | Charging for what is free on the site | Keep the talks free. Sell a weekly branded PDF or crew-ready printout for subscribers, not the talk itself |
| F | **Mobile site-audit documentation** | The checklist format from this PR, a way to save a filled checklist with photos | D (storage) | Being read as a professional inspection or certification | Position as documentation software for the customer's own competent person. Never "we inspect your site" unless the owner offers that service in person |
| G | **GC subcontractor oversight** | F, plus multi-company accounts and permissions | F, C | Holding data about other companies' workers | **Parked by D22** (GCSG does not administer customer training programs). Last stage. Needs a data-sharing agreement template reviewed by a lawyer |

## 3. What the owner needs to decide, in order

1. Approve the checklist safety and Spanish review, and the delivery option (`docs/CHECKLIST-LEAD-MAGNET.md` section 3).
2. Decide whether the single topic price moves from $50 to $39, and whether packs should save money.
3. Decide whether annual plans are offered, at 10 × monthly.
4. Share the Perplexity file so its numbers can be checked against this sheet.
