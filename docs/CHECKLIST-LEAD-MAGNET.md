# Free Safety Checklist Pack: discovery, design and first implementation

Work order: "GCS Free Safety Checklist Lead Magnet" (owner, 2026-12-03). Status: **approved by the owner on 2026-12-03 ("I approve it all", then "Release now"). Delivery option A built. See D20 for what the approval covered.** Decision record: `DECISIONS.md` D20.

## 1. Ask why first: what exists today and why

### Lead capture pathways (inspected 2026-12-03)

| Pathway | Where | Why it exists | Evidence |
|---|---|---|---|
| **Production request Jotform** `263344703498060`, "Request Safety Training Videos" | Embedded on `#custom`; every "Request" button prefills it through `requestFor()` | The sales pipeline for custom production, single topics, packs and the plans waitlist. Quotes are by hand, so a real form with a file upload (logo) was needed. | `PRODUCT_BRIEF.md` lead capture row; D12 (prefill names `dropdown4`, `safetyTopics`, `trainingRequirements` verified on the live form). Jotform API: 14 questions, **3 submissions**. |
| **Incident Brief Jotform** `263351579250055`, "Monthly Incident Brief signup" | Footer button on every page, opens in a new tab | A newsletter signup with explicit consent and an on-screen confirmation. It **replaced an email-app (mailto) signup** on 2026-12-02 because a mailto signup only works if the visitor taps Send. | Commit `2aa298a` "Complete the homepage and replace the email app newsletter". Jotform API: 6 questions (title, Work email, First name, Company, Preferred language, Subscribe), **0 submissions**. |
| **`sendLead()` mailto code** | `index.html` | Older path for quote, enterprise, partner and newsletter forms. Those forms now route to the Jotform request form, so no live page calls `sendLead()` today. Kept, not removed. | `grep data-form` shows no `quote`, `corporate`, `partner` or `brief` forms. |
| **Stripe payment links** | Off (`PLANS_LIVE=false`) | Not lead capture. Untouched. | D1 |

### Can the Incident Brief form also carry checklist requests?

**No. Recommendation: do not reuse or change it.**

- Its whole purpose is consent to a recurring email. A checklist request is a one-time delivery request. Putting both on one form would make every checklist requester look like a newsletter subscriber, which the work order rules out ("Do not assume marketing consent from a download request").
- Its title, confirmation message and "Subscribe" button all say newsletter. Changing them changes what current visitors see in the footer on every page.
- It has 0 submissions, so changing it would lose no data, but it would lose a clean list from day one.

The production request form is also the wrong place: free download requests would land in the sales pipeline next to paid quotes, and changing its live dropdown is a production change to a form with 3 real submissions (the same reason D10 used prefill instead of new questions).

**What this PR does instead:** a separate checklist request form on the new page. The optional newsletter box is unchecked by default. If a visitor checks it, the confirmation screen links to the existing Incident Brief form to finish that signup there, so the newsletter list keeps one source and one consent record.

### Spanish architecture

`i18n-es.js` translates visible text after render: exact phrases in `D`, phrases with numbers or names in `P`, attributes `placeholder`, `aria-label` and `title`. Bump `?v=` on every change. This PR adds 80 phrases and 1 pattern and bumps to `v=20261203l`. Option text in selects is translated too, so a Spanish visitor's role arrives in Spanish in the email. That is acceptable for a person reading it.

### Existing PDF or document assets

None. The repo has images, posters and a logo, and no PDF, DOCX or checklist. The checklist drafts are new.

### Privacy and data handling

- The draft privacy policy (`#privacy`) says: "When you send a request we collect your company name, your name, work email, phone, industry, crew size, the topics you want..." and "Newsletter signups give us your email and, if you add them, your name, company and language."
- The checklist request collects name, work email, company (optional), role (optional), the checklists wanted, language, and an optional newsletter opt-in. That is within "send a request" except **role**, which the policy does not list.
- **Proposed policy wording (not applied; legal text needs owner approval):** add to "What we collect": "When you request a free checklist we collect your name, work email and, if you give them, your company and role, which checklists you want and your language. We use them to send the checklists and may contact you once about that request. We add you to the Incident Brief only if you ask."
- The older `sendLead()` also saves a copy of each request in the visitor's own browser storage for the demo admin page. The policy only mentions saving the language choice. **The checklist form does not store anything in the browser**, so it does not widen that gap. The older behavior is pre-existing and is noted here for the owner, not changed.

## 2. The product: three checklist drafts

See `_checklists/README.md` and `_checklists/SOURCES.md`. Released as Rev. 1.0 in `assets/checklists/`. Sections 2 and 3 below describe the design as first proposed; the release replaced the DRAFT marks and the email-app form.

| Code | Checklist | Items | Pages (Letter) |
|---|---|---|---|
| GCS-FP-01 | Fall Protection Inspection | 19 | 3 |
| GCS-EX-01 | Excavation and Trenching Inspection | 19 | 3 |
| GCS-PT-01 | PPE and Daily Pre-Task Safety | 19, plus a 10 line crew sign-in | 4 |

Each has: GCS header and document code, a red **DRAFT: PENDING OWNER SAFETY REVIEW** stamp and watermark on every page, project and site fields, contractor, inspector, date, time, shift, weather, checklist-specific fields (for example depth, soil type, protective system and utility locate ticket for excavation), Pass / Fail / N/A for every item, findings with corrective action, responsible person, due date and closed date, a closeout with stop-work and verification questions and signatures, a reference key, and limitations.

**Accuracy rules followed:**
- 53 of the 57 items are requirements with a 29 CFR citation, each checked against eCFR text current as of 2026-12-01. The quote behind each is in `SOURCES.md`.
- 4 items are marked **Good practice** because no single standard requires them in that form; 2 of those say which requirement they support.
- Nothing states a rule that was not checked. Example: the 20 foot professional engineer rule for excavations is in the Subpart P appendices, which were not checked, so no item states it.
- Every checklist says it does not replace competent person inspections, permits, hazard assessments, engineering designs or site procedures, and does not certify compliance or workers.

**Usable on a phone and printable:** the HTML version has large Pass / Fail / N/A buttons and type-in fields on a phone (tested at 390 px, 0 horizontal scroll) and a "Print or save as PDF" button. The PDFs are generated from the same HTML, so both versions always match. Nothing typed into the HTML is sent anywhere.

**Where the drafts live:** `_checklist-drafts/`. Jekyll does not publish folders that start with `_`, so the drafts are **not reachable on gcsafetygroup.com even after a merge**. The repository is public, so they can be read on GitHub. If that is a concern, see option C in section 3.

## 3. The lead page and download workflow

### What was built

A new route `#checklists` ("Free checklists" in the Explore menu and in the footer Platform column):

1. Headline: "Practical tools for the people responsible for keeping the jobsite safe."
2. Honest status: "In final safety review. The pack is not ready to download yet. Request it now and we email it to you as soon as it is approved." No download link exists anywhere.
3. What the three checklists cover (3 cards), who they are for (4 roles), what you receive (6 points), why we made them, and the limitations line.
4. The request form: name and work email (required), company and role (optional), which checklists (all 3 checked), language, and an **unchecked, optional** Incident Brief box with a plain statement of how the details are used.
5. Validation in English and Spanish, then a confirmation panel.

### How a request reaches the business today

The form opens the visitor's email app with the request filled in, addressed to the business inbox (`LEAD_EMAIL`). **This has the same weakness that led to the Incident Brief moving to Jotform:** if the visitor does not tap Send, or has no email app on a desktop, nothing arrives. The confirmation screen says "Tap Send" and shows the inbox address as a fallback.

This was chosen for the first implementation because it needs no new service, account change or backend deploy, which all need owner approval.

### Recommended delivery workflow (needs owner approval)

| Option | How it works | Pros | Cons | Owner action |
|---|---|---|---|---|
| **A. New dedicated Jotform (recommended)** | A third form, "Free checklist pack request", with the same fields and a separate unchecked newsletter consent. Embedded on `#checklists` in place of the mailto button. After approval, Jotform's autoresponder emails the PDFs. | Reliable submissions, on-screen confirmation, a submissions table, automatic delivery, matches the Incident Brief pattern | One more form on the Jotform account. Check the plan's form and submission limits first. | Approve creating the form. Claude can draft it with the Jotform connector, unpublished, for review. |
| B. Supabase table and function | The site posts to a new Supabase function that stores the request and sends email. | Data in our own database, ready for a future customer account | A migration and a function deploy, both outside this work order and needing separate approval (see `docs/PHASE-1-DEPLOYMENT-PROPOSAL.md`). An email sender is also needed. | Separate work order. |
| C. Keep mailto (current PR) | As built. | Works now with zero setup | Depends on the visitor tapping Send. No list, no automatic delivery. | None. |

**Release steps once the drafts are approved:** (1) owner safety review and Spanish review; (2) remove the DRAFT stamps and set Rev. 1.0; (3) decide where the final PDFs live (the Jotform autoresponder attachment for A, or a public `assets/checklists/` folder if the owner wants a direct download); (4) change the page status text from "In final safety review" to the delivery wording. Until step 3, nothing links to a file.

## 4. Existing design decisions affected

| Decision | What changed | Why |
|---|---|---|
| D17 header (Explore, Toolbox, Business) | Explore gets a 4th item, "Free checklists", with a one-line description like the others | The pack is a free resource for the same audience as the library and intelligence pages. It is not a business service, so it does not go under Business. Header layout unchanged. |
| Footer Platform column | "Free checklists" added between Safety intelligence and Plans | Same reason |
| D16 Coffee & Toolbox | Not changed. The checklist page links to it; it does not link to the checklist page | Proposals only, see `docs/EDITORIAL-CONNECTIONS.md` |
| D12 Jotform prefill, production request form | Not changed | See section 1 |
| Incident Brief signup | Not changed. The checklist page links to it only after an explicit opt-in | See section 1 |
| Honest labels rule (CLAUDE.md) | New labels: "In final safety review" on the page, "DRAFT: PENDING OWNER SAFETY REVIEW" on every checklist page | Nothing is presented as available before it is |
| `sendLead()` | Not changed. The checklist form uses its own `ckMail()` and `sendChecklist()` and does not store the request in the browser | Avoids changing four older flows and avoids widening the privacy gap above |
| Prices, plan labels, Stripe links, `PLANS_LIVE`, `MARKET_LIVE`, Supabase | Not changed | Out of scope |
