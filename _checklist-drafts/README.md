# GCS checklist drafts

**Status: DRAFT, PENDING OWNER SAFETY REVIEW. Not for field use or public download.**

| Code | Checklist | English | Spanish |
|---|---|---|---|
| GCS-FP-01 | Fall Protection Inspection | `html/fall-protection-en.html`, `pdf/fall-protection-en.pdf` | `html/fall-protection-es.html`, `pdf/fall-protection-es.pdf` |
| GCS-EX-01 | Excavation and Trenching Inspection | `html/excavation-en.html`, `pdf/excavation-en.pdf` | `html/excavation-es.html`, `pdf/excavation-es.pdf` |
| GCS-PT-01 | PPE and Daily Pre-Task Safety | `html/ppe-pretask-en.html`, `pdf/ppe-pretask-en.pdf` | `html/ppe-pretask-es.html`, `pdf/ppe-pretask-es.pdf` |

## Why this folder starts with an underscore

The site is published by GitHub Pages with Jekyll. Jekyll does not publish folders whose names start with `_`, so nothing here is reachable on gcsafetygroup.com, even after a merge. The repository itself is public, so anyone browsing GitHub can still read these files. If that is not acceptable, keep the drafts in a private location instead (see the PR for options).

## How to edit

1. Change the wording or citations in `data/*.json`. Each item has `en`, `es` and `ref` (29 CFR paragraph). `"gp": true` marks a good practice item that no single OSHA standard requires in that form.
2. Run `python3 tools/build_checklists.py` to rebuild the HTML.
3. Run `node tools/checklists_pdf.js` to rebuild the PDFs.

## Before release

- Owner safety review of every item, citation and limitation (see `SOURCES.md`).
- Spanish review by a qualified bilingual reviewer (see `docs/GLOSSARY-ES.md`).
- Owner approval to remove the DRAFT marks and publish.
