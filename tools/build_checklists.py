#!/usr/bin/env python3
"""Build the GCS checklist drafts from _checklist-drafts/data/*.json.

Writes one HTML file per checklist and language to _checklist-drafts/html/.
The folder name starts with "_", so GitHub Pages (Jekyll) does not publish it.
Make PDFs afterwards with: node tools/checklists_pdf.js

Usage: python3 tools/build_checklists.py
"""
import html
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "_checklist-drafts" / "data"
OUT = ROOT / "_checklist-drafts" / "html"
REV = "0.1"
VERIFIED = {"en": "December 1, 2026", "es": "1 de diciembre de 2026"}

L = {
    "en": {
        "lang": "en", "other": "es", "other_label": "Versión en español",
        "brand": "Gulf Coast Safety Solutions", "draft": "DRAFT: PENDING OWNER SAFETY REVIEW",
        "draft_short": "Not for field use until approved.",
        "rev": "Rev.", "print": "Print or save as PDF",
        "how": "How to use", "how_t": "Mark every item Pass, Fail or N/A. Write each Fail in Findings with a corrective action and a responsible person. If a condition could cause serious injury, stop the work and correct it first.",
        "s1": "Inspection details", "s2": "Inspection items", "s3": "Findings and corrective actions",
        "s4": "Corrective action closeout", "s5": "Crew sign-in", "s6": "References and limitations",
        "f_project": "Project or site name", "f_addr": "Site address", "f_contractor": "Contractor",
        "f_inspector": "Inspector", "f_date": "Date", "f_time": "Time", "f_shift": "Shift",
        "f_weather": "Weather and site conditions",
        "item": "Inspection item", "ref": "Reference", "pass": "Pass", "fail": "Fail", "na": "N/A",
        "gp": "Good practice", "gp_supports": "Good practice, supports",
        "c_no": "Item no.", "c_finding": "Finding", "c_action": "Corrective action",
        "c_resp": "Responsible person", "c_due": "Due date", "c_closed": "Closed (date, initials)",
        "q_stop": "Was work stopped for any finding?", "q_all": "All findings corrected and verified?",
        "yes": "Yes", "no": "No",
        "v_by": "Corrections verified by", "sig": "Signature", "insp_sig": "Inspector signature",
        "c_name": "Name", "c_trade": "Trade or company",
        "key_cfr": "Citations are to OSHA construction standards, 29 CFR 1926, and to 29 CFR 1910.134, which 1926.103 applies to construction. All were checked against the eCFR text current as of {d}. A citation shows where a requirement is found. Read the full standard for exceptions and details.",
        "key_gp": "Good practice means no single OSHA standard requires the item in this form. Where a citation follows, the item supports that requirement.",
        "lim": [
            "This checklist helps organize an inspection. It does not replace the competent person inspections, permits, hazard assessments, engineering designs or site-specific procedures that OSHA standards or your site require.",
            "It covers selected federal OSHA construction requirements. It is not a complete list of every requirement that applies. State plans, owners, clients and manufacturers may require more.",
            "Completing this checklist does not certify compliance and does not certify any worker.",
            "Gulf Coast Safety Solutions is an independent company, not affiliated with or endorsed by OSHA.",
        ],
        "scope": "Scope",
        "page_note": "Draft document. Pending owner safety review.",
    },
    "es": {
        "lang": "es", "other": "en", "other_label": "English version",
        "brand": "Gulf Coast Safety Solutions", "draft": "BORRADOR: PENDIENTE DE REVISIÓN DE SEGURIDAD DEL DUEÑO",
        "draft_short": "No usar en campo hasta que se apruebe.",
        "rev": "Rev.", "print": "Imprimir o guardar como PDF",
        "how": "Cómo usarla", "how_t": "Marque cada punto Cumple, No cumple o N/A. Anote cada No cumple en Hallazgos con una acción correctiva y un responsable. Si una condición puede causar una lesión grave, pare el trabajo y corríjala primero.",
        "s1": "Datos de la inspección", "s2": "Puntos de inspección", "s3": "Hallazgos y acciones correctivas",
        "s4": "Cierre de acciones correctivas", "s5": "Registro de la cuadrilla", "s6": "Referencias y limitaciones",
        "f_project": "Nombre del proyecto u obra", "f_addr": "Dirección de la obra", "f_contractor": "Contratista",
        "f_inspector": "Inspector", "f_date": "Fecha", "f_time": "Hora", "f_shift": "Turno",
        "f_weather": "Clima y condiciones de la obra",
        "item": "Punto de inspección", "ref": "Referencia", "pass": "Cumple", "fail": "No cumple", "na": "N/A",
        "gp": "Buena práctica", "gp_supports": "Buena práctica, apoya",
        "c_no": "Punto no.", "c_finding": "Hallazgo", "c_action": "Acción correctiva",
        "c_resp": "Responsable", "c_due": "Fecha límite", "c_closed": "Cerrado (fecha, iniciales)",
        "q_stop": "¿Se paró el trabajo por algún hallazgo?", "q_all": "¿Todos los hallazgos se corrigieron y verificaron?",
        "yes": "Sí", "no": "No",
        "v_by": "Correcciones verificadas por", "sig": "Firma", "insp_sig": "Firma del inspector",
        "c_name": "Nombre", "c_trade": "Oficio o compañía",
        "key_cfr": "Las citas son de las normas de OSHA para construcción, 29 CFR 1926, y de 29 CFR 1910.134, que 1926.103 aplica a construcción. Todas fueron revisadas contra el texto del eCFR vigente al {d}. La cita indica dónde está el requisito. Lea la norma completa para ver excepciones y detalles.",
        "key_gp": "Buena práctica significa que ninguna norma de OSHA exige el punto en esta forma. Donde sigue una cita, el punto apoya ese requisito.",
        "lim": [
            "Esta lista ayuda a organizar una inspección. No reemplaza las inspecciones de la persona competente, los permisos, las evaluaciones de riesgos, los diseños de ingeniería ni los procedimientos propios de la obra que exigen las normas de OSHA o su obra.",
            "Cubre algunos requisitos federales de OSHA para construcción. No es una lista completa de todos los requisitos que aplican. Los planes estatales, dueños, clientes y fabricantes pueden exigir más.",
            "Llenar esta lista no certifica el cumplimiento ni certifica a ningún trabajador.",
            "Gulf Coast Safety Solutions es una compañía independiente, sin afiliación ni respaldo de OSHA.",
        ],
        "scope": "Alcance",
        "page_note": "Documento en borrador. Pendiente de revisión de seguridad del dueño.",
    },
}

CSS = """
:root{--ink:#111418;--mut:#5b6470;--line:#c9ced6;--soft:#f3f4f6;--band:#0b0d10;--gold:#f5c400;--red:#b4231a;--paper:#fff}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#e7e9ec;color:var(--ink);font:14px/1.45 Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
.doc{max-width:880px;margin:24px auto;background:var(--paper);box-shadow:0 10px 40px rgba(0,0,0,.12);position:relative;overflow:hidden}
.wm{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:0}
.wm span{font:700 120px/1 "Chakra Petch",Inter,sans-serif;color:rgba(180,35,26,.06);transform:rotate(-28deg);letter-spacing:8px}
.top{background:var(--band);color:#fff;display:flex;align-items:center;gap:16px;padding:18px 28px;position:relative;z-index:1}
.top img{width:46px;height:auto}
.top .b{flex:1;min-width:0}
.top .b b{display:block;font:700 15px/1.1 "Chakra Petch",Inter,sans-serif;letter-spacing:2px;text-transform:uppercase}
.top .b span{display:block;font-size:11px;color:#aeb6c2;letter-spacing:1.5px;text-transform:uppercase;margin-top:3px}
.top .code{text-align:right;font:600 12px/1.3 "Chakra Petch",Inter,sans-serif;letter-spacing:1px;color:#d6dbe2}
.top .code b{display:block;color:var(--gold);font-size:15px}
.bar{height:6px;background:repeating-linear-gradient(135deg,var(--gold) 0 14px,var(--band) 14px 28px)}
.stamp{margin:18px 28px 0;border:2px solid var(--red);color:var(--red);padding:8px 12px;font:700 12px/1.3 "Chakra Petch",Inter,sans-serif;letter-spacing:1.2px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;position:relative;z-index:1;background:#fff}
.stamp span{font-weight:600;letter-spacing:.3px;font-family:Inter,sans-serif}
.pad{padding:8px 28px 28px;position:relative;z-index:1}
h1{font:700 30px/1.1 "Chakra Petch",Inter,sans-serif;margin:16px 0 8px;letter-spacing:.3px}
.scope{color:var(--mut);margin:0 0 14px;max-width:70ch}
.tools{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 6px}
.tools a,.tools button{font:600 13px Inter,sans-serif;border:1px solid var(--ink);background:#fff;color:var(--ink);padding:9px 14px;border-radius:6px;cursor:pointer;text-decoration:none;min-height:40px}
.tools button{background:var(--ink);color:#fff}
.how{background:var(--soft);border-left:4px solid var(--gold);padding:10px 14px;margin:14px 0 4px;font-size:13px}
.how b{display:block;font:700 11px/1.2 "Chakra Petch",Inter,sans-serif;letter-spacing:1.4px;text-transform:uppercase;margin-bottom:3px}
h2{font:700 13px/1.2 "Chakra Petch",Inter,sans-serif;letter-spacing:1.6px;text-transform:uppercase;margin:24px 0 10px;padding-bottom:6px;border-bottom:2px solid var(--ink);display:flex;gap:10px;align-items:baseline}
h2 i{font-style:normal;color:#fff;background:var(--ink);padding:2px 7px;font-size:11px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border-top:1px solid var(--line);border-left:1px solid var(--line)}
.grid label{border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px 8px 4px;display:flex;flex-direction:column;min-height:50px}
.grid label.w2{grid-column:span 2}.grid label.w4{grid-column:span 4}
.grid span,.ft span{font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--mut);font-weight:600}
input[type=text],input[type=date],input[type=time],textarea{border:0;font:14px Inter,sans-serif;color:var(--ink);background:transparent;padding:4px 0;width:100%;outline:none}
input[type=text]:focus,textarea:focus{background:#fffbe6}
.grp{margin:16px 0 0}
.grp h3{margin:0;font:700 12px/1.2 "Chakra Petch",Inter,sans-serif;letter-spacing:1.2px;text-transform:uppercase;background:var(--soft);padding:7px 10px;border-left:4px solid var(--gold)}
.it{display:grid;grid-template-columns:34px 1fr 150px 162px;border-bottom:1px solid var(--line);align-items:center;break-inside:avoid}
.it .n{font:700 12px "Chakra Petch",Inter,sans-serif;color:var(--mut);padding:9px 0 9px 10px;align-self:start}
.it .t{padding:9px 10px 9px 0}
.it .r{font:600 11px/1.3 Inter,sans-serif;color:var(--mut);padding:9px 8px}
.it .r b{font-weight:600;white-space:nowrap}
.it .r em{font-style:normal;display:inline-block;border:1px solid var(--line);padding:1px 5px;border-radius:3px;font-size:10px;letter-spacing:.3px;margin-top:2px}
.pf{display:flex;gap:4px;padding:6px 8px 6px 0;justify-content:flex-end}
.pf label{position:relative;cursor:pointer}
.pf input{position:absolute;opacity:0;width:1px;height:1px}
.pf span{display:inline-flex;align-items:center;justify-content:center;min-width:48px;height:34px;padding:0 6px;border:1.5px solid var(--line);border-radius:5px;font:600 11px Inter,sans-serif;color:var(--mut);letter-spacing:.2px;text-align:center;line-height:1.1}
.pf input:focus-visible+span{outline:2px solid #2f8cff;outline-offset:1px}
.pf input:checked+span.p{background:#13703f;border-color:#13703f;color:#fff}
.pf input:checked+span.f{background:var(--red);border-color:var(--red);color:#fff}
.pf input:checked+span.x{background:#4b5563;border-color:#4b5563;color:#fff}
.head{display:grid;grid-template-columns:34px 1fr 150px 162px;font:600 10px Inter,sans-serif;letter-spacing:.8px;text-transform:uppercase;color:var(--mut);border-bottom:2px solid var(--ink);padding:0 0 5px}
.head span:last-child{text-align:right;padding-right:8px}
table.ft{width:100%;border-collapse:collapse;table-layout:fixed}
.ft th{font:600 10px Inter,sans-serif;letter-spacing:.8px;text-transform:uppercase;color:var(--mut);text-align:left;padding:6px;border:1px solid var(--line);background:var(--soft)}
.ft td{border:1px solid var(--line);height:42px;padding:2px 6px;vertical-align:top}
.ft td input{height:36px}
.ft col.c1{width:62px}
.close{display:grid;grid-template-columns:1fr 1fr;gap:0;border-top:1px solid var(--line);border-left:1px solid var(--line)}
.close>div{border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:8px 10px;min-height:56px}
.close>div span{font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--mut);font-weight:600;display:block}
.yn{display:flex;gap:6px;margin-top:6px}
.yn label{position:relative}.yn input{position:absolute;opacity:0}
.yn span{display:inline-flex;min-width:54px;height:32px;align-items:center;justify-content:center;border:1.5px solid var(--line);border-radius:5px;font:600 12px Inter,sans-serif;color:var(--mut);text-transform:none;letter-spacing:0}
.yn input:checked+span{background:var(--ink);color:#fff;border-color:var(--ink)}
.notes{font-size:12px;color:#2b3138}
.notes p{margin:0 0 8px}
.notes ol{margin:8px 0 0;padding-left:18px}
.notes li{margin:0 0 5px}
.foot{border-top:1px solid var(--line);margin-top:18px;padding-top:10px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font:600 10px Inter,sans-serif;letter-spacing:.8px;text-transform:uppercase;color:var(--mut)}
@media (max-width:700px){
 .doc{margin:0;box-shadow:none}
 .top{padding:14px 16px}.top .b b{font-size:13px}.top .code{font-size:11px}
 .stamp{margin:14px 16px 0}.pad{padding:6px 16px 22px}
 h1{font-size:24px}
 .grid{grid-template-columns:1fr 1fr}.grid label.w2,.grid label.w4{grid-column:span 2}
 .head{display:none}
 .it{grid-template-columns:28px 1fr;padding:6px 0}
 .it .r{grid-column:2;padding:0 0 4px}
 .pf{grid-column:2;justify-content:flex-start;padding:2px 0 8px}
 .pf span{min-width:84px;height:44px;font-size:13px}
 .yn span{height:44px;min-width:72px}
 .close{grid-template-columns:1fr}
 table.ft,table.ft tbody,table.ft tr,table.ft td{display:block;width:100%}
 table.ft thead,table.ft colgroup{display:none}
 table.ft tr{border:1px solid var(--line);margin:0 0 10px}
 table.ft td{border:0;border-bottom:1px solid var(--soft);height:auto;padding:6px 8px}
 table.ft td::before{content:attr(data-l);display:block;font:600 10px Inter,sans-serif;letter-spacing:.8px;text-transform:uppercase;color:var(--mut)}
 .wm span{font-size:64px}
}
@media print{
 @page{size:Letter;margin:.45in .45in .55in}
 body{background:#fff;font-size:11.5px}
 .doc{box-shadow:none;margin:0;max-width:none}
 .tools{display:none}
 .top,.bar,.how,.grp h3,.ft th,h2 i,.pf input:checked+span,.yn input:checked+span{-webkit-print-color-adjust:exact;print-color-adjust:exact}
 h1{font-size:24px;margin-top:10px}
 .pad{padding:4px 0 0}.top{padding:12px 16px}.stamp{margin:10px 0 0}
 .it .t,.it .r,.it .n{padding-top:4px;padding-bottom:4px}
 .how{padding:6px 10px;margin-top:8px}.scope{margin-bottom:8px}
 .grid label{min-height:40px}
 .notes{break-inside:avoid}.notes-wrap{break-inside:avoid}
 .foot{display:none}
 .it .r{font-size:9.5px}.it .r em{font-size:8.5px}
 .pf span{height:26px;min-width:44px}
 h2{break-after:avoid}.grp h3{break-after:avoid}
 .sec-find,.sec-close{break-inside:avoid}
 .ft td{height:34px}
}
"""


def e(s):
    return html.escape(s, quote=True)


def cfr(ref):
    parts = ref.split(", ")
    return "<b>29 CFR " + e(parts[0]) + "</b>" + "".join(", <wbr><b>" + e(x) + "</b>" for x in parts[1:])


def ref_html(item, t):
    ref = item.get("ref", "")
    if item.get("gp"):
        if ref:
            return f'<em>{e(t["gp_supports"])}</em><br>{cfr(ref)}'
        return f'<em>{e(t["gp"])}</em>'
    return cfr(ref)


def build(doc, lang):
    t = L[lang]
    other = f'{doc["slug"]}-{t["other"]}.html'
    n = 0
    groups = []
    for g in doc["groups"]:
        rows = []
        for it in g["items"]:
            n += 1
            name = f"i{n}"
            rows.append(
                f'<div class="it"><span class="n">{n:02d}</span><span class="t">{e(it[lang])}</span>'
                f'<span class="r">{ref_html(it, t)}</span>'
                f'<span class="pf" role="radiogroup" aria-label="{e(t["item"])} {n}">'
                f'<label><input type="radio" name="{name}" value="pass"><span class="p">{e(t["pass"])}</span></label>'
                f'<label><input type="radio" name="{name}" value="fail"><span class="f">{e(t["fail"])}</span></label>'
                f'<label><input type="radio" name="{name}" value="na"><span class="x">{e(t["na"])}</span></label>'
                f"</span></div>"
            )
        groups.append(f'<div class="grp"><h3>{e(g["t"][lang])}</h3>{"".join(rows)}</div>')

    base = [("f_project", "w2"), ("f_addr", "w2"), ("f_contractor", "w2"), ("f_inspector", "w2"),
            ("f_date", ""), ("f_time", ""), ("f_shift", ""), ("f_weather", "")]
    fields = [f'<label class="{c}"><span>{e(t[k])}</span><input type="text" autocomplete="off"></label>' for k, c in base]
    extra = doc["fields"]
    for i, f in enumerate(extra):
        span = "w4" if (len(extra) % 2 and i == len(extra) - 1) else "w2"
        fields.append(f'<label class="{span}"><span>{e(f[lang])}</span><input type="text" autocomplete="off"></label>')

    cols = [t["c_no"], t["c_finding"], t["c_action"], t["c_resp"], t["c_due"], t["c_closed"]]
    find_rows = "".join(
        "<tr>" + "".join(f'<td data-l="{e(c)}"><input type="text" aria-label="{e(c)}"></td>' for c in cols) + "</tr>"
        for _ in range(6)
    )
    findings = (
        f'<div class="sec-find"><h2><i>3</i>{e(t["s3"])}</h2><table class="ft"><colgroup><col class="c1"><col><col><col><col style="width:84px"><col style="width:96px"></colgroup>'
        f'<thead><tr>{"".join(f"<th>{e(c)}</th>" for c in cols)}</tr></thead><tbody>{find_rows}</tbody></table></div>'
    )

    def yn(q, nm):
        return (f'<div><span>{e(q)}</span><div class="yn"><label><input type="radio" name="{nm}"><span>{e(t["yes"])}</span></label>'
                f'<label><input type="radio" name="{nm}"><span>{e(t["no"])}</span></label></div></div>')

    def line(lbl):
        return f'<div><span>{e(lbl)}</span><input type="text" aria-label="{e(lbl)}"></div>'

    closeout = (
        f'<div class="sec-close"><h2><i>4</i>{e(t["s4"])}</h2><div class="close">'
        f'{yn(t["q_stop"], "stop")}{yn(t["q_all"], "all")}'
        f'{line(t["v_by"])}{line(t["sig"] + " / " + t["f_date"])}'
        f'{line(t["f_inspector"])}{line(t["insp_sig"] + " / " + t["f_date"])}</div></div>'
    )

    sec_no = 5
    crew = ""
    if doc.get("crew_signin"):
        ccols = [t["c_name"], t["c_trade"], t["sig"]]
        crow = "".join("<tr>" + "".join(f'<td data-l="{e(c)}"><input type="text" aria-label="{e(c)}"></td>' for c in ccols) + "</tr>" for _ in range(10))
        crew = (f'<div class="sec-find"><h2><i>{sec_no}</i>{e(t["s5"])}</h2><table class="ft"><thead><tr>{"".join(f"<th>{e(c)}</th>" for c in ccols)}</tr></thead>'
                f'<tbody>{crow}</tbody></table></div>')
        sec_no += 1

    lims = "".join(f"<li>{e(x)}</li>" for x in t["lim"])
    notes = (
        f'<div class="notes-wrap"><h2><i>{sec_no}</i>{e(t["s6"])}</h2><div class="notes"><p>{e(t["key_cfr"].format(d=VERIFIED[lang]))}</p>'
        f'<p>{e(t["key_gp"])}</p><ol>{lims}</ol></div></div>'
    )

    title = doc["title"][lang]
    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>{e(doc["code"])} {e(title)} ({e(t["draft"])})</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>{CSS}</style>
</head>
<body>
<div class="doc">
<div class="wm" aria-hidden="true"><span>{"DRAFT" if lang == "en" else "BORRADOR"}</span></div>
<header class="top"><img src="../../assets/logo-480.webp" alt="{e(t["brand"])}"><div class="b"><b>{e(t["brand"])}</b><span>{e(doc["short"][lang])}</span></div>
<div class="code"><b>{e(doc["code"])}</b>{e(t["rev"])} {REV}</div></header>
<div class="bar"></div>
<div class="stamp" role="note">{e(t["draft"])}<span>{e(t["draft_short"])}</span></div>
<main class="pad">
<h1>{e(title)}</h1>
<p class="scope"><b>{e(t["scope"])}:</b> {e(doc["scope"][lang])}</p>
<div class="tools"><button type="button" onclick="window.print()">{e(t["print"])}</button><a href="{e(other)}" hreflang="{t["other"]}">{e(t["other_label"])}</a></div>
<div class="how"><b>{e(t["how"])}</b>{e(t["how_t"])}</div>
<h2><i>1</i>{e(t["s1"])}</h2><div class="grid">{"".join(fields)}</div>
<h2><i>2</i>{e(t["s2"])}</h2>
<div class="head"><span>#</span><span>{e(t["item"])}</span><span>{e(t["ref"])}</span><span>{e(t["pass"])} · {e(t["fail"])} · {e(t["na"])}</span></div>
{"".join(groups)}
{findings}
{closeout}
{crew}
{notes}
<div class="foot"><span>{e(doc["code"])} · {e(t["rev"])} {REV} · {e(t["page_note"])}</span><span>{e(t["brand"])}</span></div>
</main>
</div>
</body>
</html>
"""


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    for p in sorted(SRC.glob("*.json")):
        doc = json.loads(p.read_text(encoding="utf-8"))
        for lang in ("en", "es"):
            for g in doc["groups"]:
                for it in g["items"]:
                    assert it.get("en") and it.get("es"), (p.name, it)
                    assert "—" not in it["en"] + it["es"], ("em dash", p.name)
            (OUT / f'{doc["slug"]}-{lang}.html').write_text(build(doc, lang), encoding="utf-8")
            count += 1
    print(f"wrote {count} files to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
