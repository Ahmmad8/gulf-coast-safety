# Connecting Coffee & Toolbox to checklists, training and requests

Status: **proposal only. Nothing in this file is built.** Owner decides. Related: `DECISIONS.md` D16 (Coffee & Toolbox rules), D19 (daily automation), D20 (checklist pack).

## The rule that protects the editorial section

Coffee & Toolbox is free, sourced safety news. Its value is that a reader trusts it is not selling them something. Every connection below follows 4 limits:

1. **One related block per article, after the crew questions and the source line.** Nothing inside the story, the headline or the crew questions.
2. **Only when the topic really matches.** A trench collapse links to the excavation checklist. A whistleblower story links to nothing. No match, no block.
3. **Free things first.** A checklist or the Incident Brief comes before any paid service.
4. **Labeled for what it is.** "Related from Gulf Coast Safety Solutions", so the reader can tell editorial from our own material.

## What each article could link to

| Article topic (toolbox.json `tag_en`, `std`) | Related checklist | Related training topic (catalog.json) | Incident Brief | Custom production |
|---|---|---|---|---|
| Falls, roofs, ladders, scaffolds, std 1926.50x or 1926.1053 | GCS-FP-01 Fall Protection | `fall`, `ladder`, `scaffold`, `roofedge` | Yes | No |
| Trench, excavation, cave-in, std 1926.65x | GCS-EX-01 Excavation and Trenching | `trench` | Yes | No |
| Struck-by, PPE, heat, flaggers, std 1926.95 to 1926.103 or 1926.201 | GCS-PT-01 PPE and Pre-Task | `hearing`, `respirator`, `heat`, `workzone` as they match | Yes | No |
| Big picture (AI, robots, workforce) | None | None | Yes | Optional, owner decides: one line, "Want this as a branded video for your crews?" |
| Anything else (whistleblower, legal, general news) | None | None | Yes | No |

Custom production never appears on a "Today in safety" news story. A news story about someone getting hurt is not the place to sell a service.

## How it would work (smallest build)

- Add an optional `related` field to each talk in `toolbox.json`, for example `"related": {"checklist": "excavation", "topic": "trench"}`. The daily automation would fill it only from a fixed map of `std` prefixes (above), never by guessing.
- `tools/check_toolbox.py` would accept the field and check that the values exist. Under D19 the daily run may only change `toolbox.json`, so this stays inside its rules.
- `V.toolbox` renders one small block after the source line, styled like the newspaper's "More talks" index, not like an ad.
- The home "Coffee & Toolbox" briefing strip stays as it is: no related block.

## Homepage

- **Recommended:** one line in the existing home Coffee & Toolbox briefing area, "Free: 3 bilingual inspection checklists", linking to `#checklists`. One line, no new section, so the home layout from D17 is unchanged.
- **Not recommended:** a pop-up, a banner over the hero, or an email gate on the talks. Each would trade reader trust for a small number of leads.

## How to measure it without trackers

The site has no analytics and the privacy page says it uses no ad trackers. To measure without changing that:
- Count checklist requests per week in the inbox, or in Jotform if option A in `docs/CHECKLIST-LEAD-MAGNET.md` is approved.
- Add an optional "Where did you hear about us?" select to the request form (Toolbox talk, Search, LinkedIn, A colleague, Other).
- Review after 30 days of requests, then decide whether the related blocks earn their place.
