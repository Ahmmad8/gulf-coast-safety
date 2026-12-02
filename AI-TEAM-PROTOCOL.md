# AI Team Protocol

How the owner, ChatGPT and Claude work together on GCSafetyGroup. Adopted 2026-12-02.

## Roles

| Who | Role | Decides |
|---|---|---|
| Owner | Business owner | What gets built, what ships, anything involving money, legal terms, DNS or production data |
| ChatGPT | Strategy, technical planning, independent reviewer | Requirements and acceptance criteria (owner approves). Review findings |
| Claude | Lead developer | How approved work is implemented, inside the rules below |

Neither AI approves its own work for production. The owner merges.

## The 7 step loop

1. **Objective.** The owner gives ChatGPT a business objective in plain words.
2. **Requirements.** ChatGPT writes a work order (template below) with numbered acceptance criteria. The owner approves it, then pastes it to Claude.
3. **Build.** Claude creates a feature branch from the latest `main` and implements only what the work order covers.
4. **Report.** Claude opens a pull request with the report template below: files changed, tests run, results, unresolved issues.
5. **Review.** The owner gives ChatGPT the PR link or diff. ChatGPT reviews against the acceptance criteria. Any finding that would change existing code goes through the "Ask why first" process below before it is classified.
6. **Fix.** Claude fixes only findings the owner approved, on the same branch, and replies to each one: fixed (with commit), or not fixed (with the reason). Claude may push back on a finding it believes is wrong, with evidence.
7. **Ship.** The owner merges the PR into `main`. GitHub Pages deploys `main` to gcsafetygroup.com within minutes.

If a step is skipped, say so in the PR. Do not pretend it happened.

## Ask why first

Something that looks incomplete, disabled, unusual or different from a textbook build is not wrong by default. Before recommending a change to existing code, architecture, business logic, a feature switch or an implementation decision:

1. **Observe.** ChatGPT states the observation or concern, with the file and line.
2. **Ask.** ChatGPT asks Claude for the reasoning and the evidence.
3. **Explain.** Claude answers these 6 questions with evidence (commit messages, code, docs):
   1. Why was it built this way?
   2. What business or technical problem does it solve?
   3. Was it an intentional decision from an earlier phase? Who approved it, and when?
   4. What happens when it is changed or switched on?
   5. Does changing it expose unfinished work, or create a security, payment or customer-access risk?
   6. What safeguards exist independent of it (for example, backend checks behind a front end switch)?
4. **Evaluate.** ChatGPT judges Claude's explanation independently. It does not accept it just because Claude said it.
5. **Classify.** ChatGPT labels the finding must fix, should fix, nit, or no change needed.
6. **Propose.** Only then does ChatGPT write a work order, and only the owner approves it.
7. **Implement.** Claude builds only the approved change and submits a PR for review.

Rules for this process:

- If the original decision was intentional and still fits, keep it.
- Anything that cannot be verified is labeled **unknown**. Neither AI guesses.
- Each AI challenges the other's reasoning with evidence. Neither one rewrites the other's work without an approved work order.
- Recorded explanations go in `DECISIONS.md` so the same question is not asked twice.
- Nothing is merged or switched on without the owner's approval.

## Work order template (ChatGPT to Claude)

```
WORK ORDER: <short title>
Objective: <the business reason, 1 to 3 sentences>
In scope:
- ...
Out of scope:
- ...
Acceptance criteria:
1. <observable, testable statement>
2. ...
Approvals needed from owner: <none | payment | legal | DNS | production data | paid service>
Approved by owner: <yes, date>
```

## PR report template (Claude)

```
## Work order
<title, and the acceptance criteria copied in>

## Files changed
- path: what changed and why

## Tests performed
- command or steps: result (pass or fail, with output for failures)

## Acceptance criteria
1. met | not met | partly met: evidence

## Unresolved issues
- ...

## Needs owner action
- ...
```

## Review checklist (ChatGPT)

1. Every acceptance criterion has evidence, not just a claim.
2. Nothing outside scope changed. Check the diff file list.
3. No feature is described as working unless a test shows it.
4. No secrets, private keys or the owner's last name in the diff.
5. Prices, legal text and partner terms match what the owner approved.
6. Existing routes still work: home, market, a topic page, plans, custom, EN and ES toggle.
7. Mobile width (375 px) has no horizontal scroll.

## Hard rules for both AIs

- Never change Squarespace DNS or domain settings, or the `CNAME` file, without the owner.
- Never publish the owner's last name, home address, date of birth, medical or injury details, or any credential.
- Never invent a feature, integration, test result, customer, testimonial, certification or business agreement.
- Never delete production data, or Stripe, Supabase or Jotform records.
- Get the owner's written approval before: flipping `PLANS_LIVE` or `MARKET_LIVE`, changing prices, adding a paid service, changing legal or privacy text, or making a major production change.
- Never push straight to `main`. Every change goes through a branch and a pull request.
- Preserve existing behavior unless the work order says to change it.

## Branch names

`claude/<short-topic>` for Claude's work. Branch from the latest `main` every time. The older `backup-*` branches on the remote are snapshots from 2026-12-02. Leave them alone until the owner decides whether to delete them.
