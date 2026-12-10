#!/usr/bin/env python3
"""Lichte variant van extra_woonplaats.py, voor een Mac zonder shapely en zonder PDOK-grenzen (9 dec 2026).

Geeft elke extra plek in nl/nl_extra.json een woonplaats (veld 'wp'):
1. de woonplaats die dezelfde plek (zelfde soort, zelfde coordinaat op 4 decimalen) al had in het vorige bestand;
2. anders de woonplaats van de dichtstbijzijnde speeltuin uit nl/nl_speeltuinen.json, binnen 2 km;
3. anders geen woonplaats (de plek komt dan op geen plaatskaart).

Gebruik: cp nl/nl_extra.json /tmp/oud.json; python3 nl/build_extra.py; python3 nl/extra_woonplaats_licht.py /tmp/oud.json
Het gewone script (extra_woonplaats.py, op PDOK-grenzen) is nauwkeuriger; gebruik dat waar shapely er is."""
import json, math, os, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__))
oud = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else []
nieuw = json.load(open(os.path.join(HERE, 'nl_extra.json')))
sp = json.load(open(os.path.join(HERE, 'nl_speeltuinen.json')))

sleutel = lambda x: (x['t'], round(x['lat'], 4), round(x['lon'], 4))
wp_oud = {sleutel(x): x['wp'] for x in oud if x.get('wp')}

raster = collections.defaultdict(list)          # cellen van ongeveer 2 km
for s in sp:
    if s.get('woonplaats'):
        raster[(int(s['lat'] * 50), int(s['lon'] * 30))].append((s['lat'], s['lon'], s['woonplaats']))

def dichtst(la, lo):
    best = (1e9, None)
    ci, cj = int(la * 50), int(lo * 30)
    for i in range(ci - 1, ci + 2):
        for j in range(cj - 1, cj + 2):
            for a, b, w in raster[(i, j)]:
                d = math.hypot((a - la) * 111000, (b - lo) * 67000)
                if d < best[0]:
                    best = (d, w)
    return best

n = collections.Counter()
for x in nieuw:
    w = wp_oud.get(sleutel(x))
    if w:
        x['wp'] = w; n['oud'] += 1; continue
    d, w = dichtst(x['lat'], x['lon'])
    if w and d < 2000:
        x['wp'] = w; n['dichtste speeltuin'] += 1
    else:
        x.pop('wp', None); n['zonder'] += 1
json.dump(nieuw, open(os.path.join(HERE, 'nl_extra.json'), 'w'), ensure_ascii=False)
print(dict(n))
