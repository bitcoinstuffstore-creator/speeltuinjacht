#!/usr/bin/env python3
"""Zet een plaats klaar vanuit de landelijke dataset, in één commando.

Gebruik:
  python3 nl/maak_plaats.py Assen                 # woonplaats Assen (of gemeente als er geen woonplaats is)
  python3 nl/maak_plaats.py Dalfsen --gemeente    # hele gemeente Dalfsen (alle dorpen)
  python3 nl/maak_plaats.py "Den Haag" --slug den-haag
  python3 nl/maak_plaats.py --zoek assen          # zoeken in namen en aantallen tonen

Schrijft <slug>_data.json en registreert de slug in gen_site.py, de API en de statspagina.
Daarna: python3 gen_site.py && npx wrangler pages deploy
"""
import json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
SP = os.path.dirname(HERE)
data = json.load(open(os.path.join(HERE, 'nl_speeltuinen.json')))
args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = [a for a in sys.argv[1:] if a.startswith('--')]

def slugify(n):
    n = unicodedata.normalize('NFKD', n).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')

if '--zoek' in flags:
    q = (args[0] if args else '').lower()
    ov = json.load(open(os.path.join(HERE, 'nl_overzicht.json')))
    for soort in ('gemeenten', 'woonplaatsen'):
        hits = [(k, v) for k, v in ov[soort].items() if q in k.lower()]
        if hits: print(soort + ':'); [print(f'  {k}: {v}') for k, v in hits]
    sys.exit()

if not args: print(__doc__); sys.exit(1)
naam = args[0]
slug = None
if '--slug' in sys.argv: slug = sys.argv[sys.argv.index('--slug') + 1]
slug = slug or slugify(naam)
veld = 'gemeente' if '--gemeente' in flags else 'woonplaats'
sel = [x for x in data if x[veld].lower() == naam.lower()]
if not sel and veld == 'woonplaats':
    sel = [x for x in data if x['gemeente'].lower() == naam.lower()]; veld = 'gemeente'
if not sel:
    print(f'Niets gevonden voor "{naam}". Probeer: python3 nl/maak_plaats.py --zoek {naam}'); sys.exit(1)
if veld == 'woonplaats' and len({x['gemeente'] for x in sel}) > 1:
    # dezelfde plaatsnaam in meerdere gemeenten (Den Ham ligt in Twenterand en in Westerkwartier): alleen de grootste, tenzij --in <gemeente>
    import collections
    tel = collections.Counter(x['gemeente'] for x in sel)
    kies = sys.argv[sys.argv.index('--in') + 1] if '--in' in sys.argv else tel.most_common(1)[0][0]
    print(f'Let op: "{naam}" komt voor in {dict(tel)}; gekozen: {kies} (anders: --in <gemeente>)')
    sel = [x for x in sel if x['gemeente'].lower() == kies.lower()]
naam = sel[0][veld]  # officiële schrijfwijze
lats = [x['lat'] for x in sel]; lons = [x['lon'] for x in sel]
out = {'playgrounds': [{'lat': x['lat'], 'lon': x['lon'], 'street': x['street'],
                        'wijk': x['wijk'] or x['woonplaats'], 'tags': x['tags']} for x in sel],
       'roads': [], 'waters': [], 'rails': [],
       'bbox': [min(lats)-0.005, min(lons)-0.008, max(lats)+0.005, max(lons)+0.008],
       'bron': f'nl_speeltuinen.json ({veld} {naam})'}
json.dump(out, open(os.path.join(SP, f'{slug}_data.json'), 'w'), ensure_ascii=False)
print(f'{slug}_data.json: {len(sel)} speeltuinen ({veld} {naam})')

def patch(pad, oud, nieuw, al):
    s = open(pad).read()
    if al in s: print(f'  {os.path.basename(pad)}: {slug} stond er al'); return
    assert oud in s, f'ankertekst niet gevonden in {pad}'
    open(pad, 'w').write(s.replace(oud, nieuw, 1)); print(f'  {os.path.basename(pad)}: {slug} toegevoegd')

patch(os.path.join(SP, 'gen_site.py'), "\n]\n\nMAJOR=",
      f"\n    {{'slug':'{slug}','naam':'{naam}','data':'{slug}_data.json'}},\n]\n\nMAJOR=", f"'slug':'{slug}'")
patch(os.path.join(SP, 'functions/api/[[path]].js'), "];\nconst EVENTS", f", '{slug}'];\nconst EVENTS", f"'{slug}'")
st = os.path.join(SP, 'stats_template.html'); s = open(st).read()
if f"'{slug}'" in s or f"{slug}:" in s.split('const NAMEN=')[1].split('\n')[0]:
    print(f'  stats_template.html: {slug} stond er al')
else:
    s2 = re.sub(r"^(const NAMEN=\{.*)\};$", lambda m: m.group(1) + f",'{slug}':'{naam}'}};", s, count=1, flags=re.M)
    assert s2 != s, 'NAMEN-regel niet gevonden in stats_template.html'
    open(st, 'w').write(s2); print(f'  stats_template.html: {slug} toegevoegd')
print('Nu: python3 gen_site.py && npx wrangler pages deploy')
