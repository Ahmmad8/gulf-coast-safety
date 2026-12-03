# GCS checklists: source files

**Status: Rev. 1.0, approved for use by the owner on 2026-12-03.** The published files are in `assets/checklists/` (HTML and PDF, English and Spanish). This folder holds the source and is not published, because Jekyll skips folders that start with `_`.

| Code | Checklist | English | Spanish |
|---|---|---|---|
| GCS-FP-01 | Fall Protection Inspection | `fall-protection-en.html` / `.pdf` | `fall-protection-es.html` / `.pdf` |
| GCS-EX-01 | Excavation and Trenching Inspection | `excavation-en.html` / `.pdf` | `excavation-es.html` / `.pdf` |
| GCS-PT-01 | PPE and Daily Pre-Task Safety | `ppe-pretask-en.html` / `.pdf` | `ppe-pretask-es.html` / `.pdf` |

## How to edit

1. Change the wording or citations in `data/*.json`. Each item has `en`, `es` and `ref` (29 CFR paragraph). `"gp": true` marks a good practice item that no single OSHA standard requires in that form.
2. Run `python3 tools/build_checklists.py` to rebuild the HTML in `assets/checklists/`.
3. Run `node tools/checklists_pdf.js` to rebuild the PDFs.
4. Any change to an item needs owner approval and a new revision number (`REV` and `APPROVED` in `tools/build_checklists.py`).

`SOURCES.md` has the eCFR quote behind every citation (checked 2026-12-01).
