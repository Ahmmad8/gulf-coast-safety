#!/usr/bin/env python3
"""Checks toolbox.json before any talk is published (D16, D19).
Usage: python3 tools/check_toolbox.py [path] [--base old_toolbox.json]
With --base, also checks that existing talks were not changed or removed
except by owner request (reported, not blocked) and that new talks are dated."""
import json, re, sys
from urllib.parse import urlparse

REQ = ['id', 'kind', 'date', 'tag_en', 'tag_es', 'title_en', 'title_es', 'what_en', 'what_es',
       'why_en', 'why_es', 'qs_en', 'qs_es', 'src', 'url']
BANNED = re.compile(r'\b(guaranteed|certified by OSHA|OSHA approved|OSHA-approved)\b', re.I)

def fail(errs, m): errs.append(m)

def check(path, base=None):
    errs, notes = [], []
    try:
        data = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return [f'not valid JSON: {e}'], notes
    talks = data.get('talks')
    if not isinstance(talks, list) or not talks:
        return ['"talks" must be a non-empty list'], notes
    ids = set()
    for i, t in enumerate(talks):
        w = f"talk {i} ({t.get('id', '?')})"
        for k in REQ:
            if k not in t or t[k] in ('', None, []):
                fail(errs, f'{w}: missing {k}')
        if t.get('id') in ids: fail(errs, f'{w}: duplicate id')
        ids.add(t.get('id'))
        if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', str(t.get('id', ''))): fail(errs, f'{w}: id must be lowercase words joined by hyphens')
        if t.get('kind') not in ('today', 'big'): fail(errs, f"{w}: kind must be 'today' or 'big'")
        if not re.fullmatch(r'\d{4}(-\d{2}-\d{2})?', str(t.get('date', ''))): fail(errs, f'{w}: date must be YYYY-MM-DD, or YYYY when the day is unknown')
        for k in ('qs_en', 'qs_es'):
            q = t.get(k)
            if not (isinstance(q, list) and len(q) == 3 and all(isinstance(x, str) and x.strip() for x in q)):
                fail(errs, f'{w}: {k} must be exactly 3 questions')
        u = urlparse(str(t.get('url', '')))
        if u.scheme != 'https' or not u.netloc: fail(errs, f'{w}: url must be a full https link to the original source')
        for k, v in t.items():
            if isinstance(v, str):
                if '<' in v or '>' in v: fail(errs, f'{w}: {k} contains < or > (no HTML)')
                if '—' in v: fail(errs, f'{w}: {k} contains an em dash')
                if BANNED.search(v): fail(errs, f'{w}: {k} makes a certification or guarantee claim')
        for a, b in (('title_en', 'title_es'), ('what_en', 'what_es'), ('why_en', 'why_es')):
            if t.get(a) and t.get(a) == t.get(b): fail(errs, f'{w}: {b} is not translated')
        if t.get('std') and not t.get('std_es'): notes.append(f'{w}: std has no std_es (English shows in Spanish)')
    if base:
        old = {t['id']: t for t in json.load(open(base, encoding='utf-8')).get('talks', [])}
        new = {t.get('id'): t for t in talks}
        for k in old:
            if k not in new: fail(errs, f'talk {k} was removed (only the owner removes talks)')
            elif old[k] != new[k]: fail(errs, f'talk {k} was changed (published talks are not edited without the owner)')
        added = [k for k in new if k not in old]
        notes.append(f'{len(added)} new talk(s): {", ".join(added) or "none"}')
    return errs, notes

if __name__ == '__main__':
    a = sys.argv[1:]
    base = None
    if '--base' in a:
        i = a.index('--base'); base = a[i + 1]; del a[i:i + 2]
    errs, notes = check(a[0] if a else 'toolbox.json', base)
    for n in notes: print('NOTE', n)
    for e in errs: print('FAIL', e)
    print('OK' if not errs else f'{len(errs)} problem(s)')
    sys.exit(1 if errs else 0)
