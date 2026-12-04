# Employee Safety Briefing Completion Portal

One portal at https://gcsafetygroup.com/complete. The system is CATEGORY based: each safety category (Fall
Protection, Electrical, Confined Space...) has one permanent QR, `/complete?briefing=<ID>` (for example FALL001),
and one 5 question Knowledge Check, shared by every video in that category. The Knowledge Check is versioned when
the category's training changes. Employees may tick which of the category's videos they watched; that is self
reported and never treated as proof. Plain `/complete` still works and lets the employee pick a category.
(Database tables keep the name `portal_briefings` for categories.)
It is a supplemental completion and acknowledgment record. It does not prove the full video was watched, is
not an OSHA certification and is not an LMS.

## Parts
- `complete/index.html`: employee portal (EN/ES). `PORTAL_LIVE = true` (live since Dec 4, 2026). Set it to false to show the holding page again.
- `complete/admin/index.html`: sign in with an emailed 6 digit code. Company safety admins see only their own company's records (search, CSV, print/PDF). GCSG admins (`profiles.is_admin`) also get Briefings and quizzes, and Companies.
- `supabase/migrations/20261204000000_completion_portal.sql`: tables, row level security, quiz rules.
- `supabase/functions/portal/`: verify code, load quiz, score on the server, save, email the company.
- Tests: `supabase/tests/portal.test.ts` (run with `supabase/tests/run.sh`).

## Rules the database enforces
- Briefing IDs: category letters plus 3 digits (FALL001), unique and permanent.
- Each quiz version: exactly 5 questions, 3 choices each, one correct answer. Saved as a draft; only a GCSG admin publishes. One published version per briefing. Published versions cannot be edited; records keep the version they were taken on.
- The company comes from the access code, checked on the server. Wrong codes are rate limited (10 per 15 minutes per IP).
- Only the server writes records. Company A's admins cannot read Company B's rows. Access code hashes are not readable by any browser role.
- Every completion is saved in GCSG's database (master record) before the company email is sent. A failed email is flagged on the record (`notify_error`).

## Adding a new category (no code change)
1. Admin page > Categories and knowledge checks > Add a safety category (ID, name).
2. New knowledge check version: paste the approved script(s), enter 5 questions with 3 choices, mark the answers. Saved as draft.
3. Owner reviews, then Publish.
4. Generate the category QR for `https://gcsafetygroup.com/complete?briefing=<ID>` once, test it, use it in every outro for that category.
5. Companies > add the category for each buyer (or add the company, which shows its access code once).

## Adding another video to an existing category
Admin page > Add video under that category. Same QR, same Knowledge Check; nothing else changes.

## Owner steps before go live (no cost beyond the approved Supabase Pro plan)
1. Supabase Pro active on project GcSafety (free plan pauses after 7 idle days).
2. Google Workspace Admin console: add the alternate email `records@gcsafetygroup.com` to the business user (free). In that Gmail, Settings > Accounts > Send mail as > add records@.
3. Google Account > Security: 2 Step Verification on, then create an App password named "GCSG portal".
4. Supabase > Edge Functions > Secrets: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=<your Google Workspace login>`, `SMTP_PASS=<app password>`, `PORTAL_FROM=GCSG Records <records@gcsafetygroup.com>`, `PORTAL_GCSG_COPY=records@gcsafetygroup.com`.
5. Supabase > Authentication > SMTP: the same Gmail SMTP settings (sender records@). Email template "Magic Link" must include `{{ .Token }}` so admins get a 6 digit code.
6. Separate yes to apply the migration and deploy `portal` with verify_jwt = false. Then set the owner's `profiles.is_admin = true`.
7. After an end to end test with two test companies, flip `PORTAL_LIVE` to true.

## Go live record (Dec 4, 2026)

- Migrations applied: completion_portal, seed_fall001, portal_service_role_grants, portal_table_grants.
- Function `portal` deployed from `supabase/dist/portal.ts` with JWT verification off.
- Live tests with two test companies passed: wrong code refused (403), failed knowledge check saved as an attempt, the answer key never sent to the browser, employee ID enforced, both completions saved and emailed, Company A's admin saw only Company A's records, a user with no company saw nothing. Test companies and their records were then deleted.
- Lesson: this Supabase project grants table and function access per object. The local test database grants everything (`supabase/tests/grants.sql`), so a missing grant only shows up in production. Add explicit grants with every new table or function.
