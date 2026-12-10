#!/usr/bin/env python3
"""Geeft elke extra speelplek in nl/nl_extra.json (zwemplek, trapveldje, skatebaan...) zijn woonplaats volgens PDOK (veld 'wp').
gen_site toont extra plekken dan alleen binnen de woonplaats van de speeltuinen, niet in een rechthoek eromheen
(Biddinghuizen kreeg zo plekken van de Gelderse kant van het Veluwemeer, 15 sep 2026).
Draaien na build_extra.py: python3 nl/extra_woonplaats.py"""
import json, os
from shapely.geometry import shape, Point
from shapely.strtree import STRtree
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)   # grote bronbestanden (pbf, PDOK-grenzen); standaard nl/, liefst buiten Google Drive
pad = os.path.join(HERE, 'nl_extra.json')
extra = json.load(open(pad))
fs = json.load(open(os.path.join(BRON, 'woonplaatsen.json')))['features']
geoms = [shape(f['geometry']) for f in fs]
namen = [f['properties']['woonplaats'] for f in fs]
tree = STRtree(geoms); prepared = {}
gevonden = 0
for e in extra:
    pt = Point(e['lon'], e['lat']); e['wp'] = ''
    for j in tree.query(pt):
        j = int(j)
        pg = prepared.get(j) or prepared.setdefault(j, prep(geoms[j]))
        if pg.contains(pt):
            e['wp'] = namen[j]; gevonden += 1; break
json.dump(extra, open(pad, 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'{gevonden} van {len(extra)} extra plekken aan een woonplaats gekoppeld')
