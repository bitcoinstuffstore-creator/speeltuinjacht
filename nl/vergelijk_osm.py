#!/usr/bin/env python3
"""Vergelijkt de oude landelijke dataset (osm/oud/) met de nieuwe (code/nl/) per plaats-slug, zoals gen_site groepeert.
Toont: plaatsen die verdwijnen of een andere slug krijgen, en per geopende plaats speeltuinen erbij/weg
(zelfde speeltuin = binnen 25 m, net als stabiele_ids). Gebruik: NL_BRON=~/.builds/speeltuinjacht/osm python3 nl/vergelijk_osm.py .  (vooraf: cp nl/nl_*.json $NL_BRON/oud/)"""
import json, math, os, re, sys, unicodedata, collections
CODE = sys.argv[1]; OUD = os.path.join(os.environ.get('NL_BRON', os.path.dirname(os.path.abspath(__file__))), 'oud')   # kopie van de oude nl_*.json, voor het opnieuw bouwen gemaakt
MIN = 5

def slug_(n):
    n = unicodedata.normalize('NFKD', n).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')

def groepen(pad):
    nl = json.load(open(pad)); g = collections.defaultdict(list)
    for x in nl:
        if x['woonplaats']: g[(x['woonplaats'], x['gemeente'])].append(x)
    namen = collections.Counter(k[0] for k, v in g.items() if len(v) >= MIN)
    out = {}
    for (wp, gem), l in g.items():
        if len(l) < MIN: continue
        out[slug_(wp) if namen[wp] == 1 else slug_(wp) + '-' + slug_(gem)] = l
    return out, len(nl)

def match(a, b):
    """aantal uit a zonder buur in b binnen 25 m"""
    weg = []
    for p in a:
        if not any(math.hypot((p['lat']-q['lat'])*111000, (p['lon']-q['lon'])*67000) < 25 for q in b): weg.append(p)
    return weg

oud, n_oud = groepen(os.path.join(OUD, 'nl_speeltuinen.json'))
nieuw, n_nieuw = groepen(os.path.join(CODE, 'nl', 'nl_speeltuinen.json'))
print(f'Landelijk: {n_oud} -> {n_nieuw} speeltuinen; woonplaatsen >= {MIN}: {len(oud)} -> {len(nieuw)}')
verdwenen = sorted(set(oud) - set(nieuw)); erbij = sorted(set(nieuw) - set(oud))
print(f'Slugs weg ({len(verdwenen)}): {verdwenen}')
print(f'Slugs nieuw ({len(erbij)}): {erbij}')
# slugs met bestaande ids-bestanden die niet meer gebouwd worden (voortgang van gebruikers!)
ids = {f[:-9] for f in os.listdir(os.path.join(CODE, 'ids')) if f.endswith('_ids.json')}
files = {f[:-10] for f in os.listdir(CODE) if f.endswith('_data.json')}
print(f'ids-bestanden zonder plaats in de nieuwe bouw: {sorted(ids - set(nieuw) - files)}')
open_ = [x['slug'] for x in json.load(open(os.path.join(CODE, 'auto_plaatsen.json')))]
print('\nGeopende plaatsen (auto) erbij/weg:')
tot_b = tot_w = 0
for s in sorted(open_):
    if s in files: continue
    a, b = oud.get(s, []), nieuw.get(s, [])
    w = match(a, b); e = match(b, a); tot_b += len(e); tot_w += len(w)
    if w or e or not b: print(f'  {s}: {len(a)} -> {len(b)} (+{len(e)} / -{len(w)})')
print(f'  totaal +{tot_b} / -{tot_w}')
