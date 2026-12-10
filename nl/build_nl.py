#!/usr/bin/env python3
"""Bouwt de landelijke speeltuinen-dataset, volledig offline.

Invoer:  nl/netherlands-latest.osm.pbf (Geofabrik), nl/gemeenten.json, nl/wijken.json,
         nl/woonplaatsen.json (PDOK, via fetch_pdok.py)
Uitvoer: nl/nl_speeltuinen.json  (lijst met lat, lon, street, wijk, gemeente, woonplaats, tags)
         nl/nl_overzicht.json    (aantallen per gemeente en per woonplaats)

Gebruik: python3 nl/build_nl.py
"""
import json, math, os, re, sys, time
import osmium
from shapely.geometry import shape, Point, LineString
from shapely.strtree import STRtree
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)   # grote bronbestanden (pbf, PDOK-grenzen); standaard nl/, liefst buiten Google Drive
PBF = os.path.join(BRON, 'netherlands-latest.osm.pbf')
STREET_TYPES = {"motorway","trunk","primary","secondary","tertiary","residential",
                "unclassified","living_street","pedestrian","service","cycleway","footway","path"}
t0 = time.time()
def log(m): print(f'[{time.time()-t0:5.0f}s] {m}', flush=True)

# 1. speeltuinen en straten uit het pbf-bestand (filtering in C++, alleen relevante objecten naar Python)
pg, streets = [], []
log('pbf lezen (duurt enkele minuten)...')
fp = (osmium.FileProcessor(PBF, osmium.osm.NODE | osmium.osm.WAY)
        .with_locations()
        .with_filter(osmium.filter.KeyFilter('leisure', 'highway')))
n = 0
for o in fp:
    n += 1
    if n % 500000 == 0: log(f'  {n} objecten, {len(pg)} speeltuinen, {len(streets)} straten')
    tags = o.tags
    if o.is_node():
        if tags.get('leisure') == 'playground':
            pg.append((o.location.lat, o.location.lon, dict(tags)))
        continue
    if tags.get('leisure') == 'playground':
        pts = [(nd.lat, nd.lon) for nd in o.nodes if nd.location.valid()]
        if pts:
            pg.append((sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts), dict(tags)))
    elif tags.get('highway') in STREET_TYPES and 'name' in tags:
        pts = [(nd.lon, nd.lat) for nd in o.nodes if nd.location.valid()]
        if len(pts) > 1:
            streets.append((tags['name'], pts))
class _H: pass
h = _H(); h.pg = pg; h.streets = streets
log(f'{len(h.pg)} speeltuinen ruw, {len(h.streets)} straatsegmenten met naam')

# 2. dedup binnen 40 m (rasterbenadering)
def dist(a, b): return math.hypot((a[0]-b[0])*111000, (a[1]-b[1])*67000)
cel = {}
merged = []
for lat, lon, tags in h.pg:
    key = (int(lat*2500), int(lon*1500))   # cel van ~44 m
    dubbel = False
    for dk in ((0,0),(1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
        for m in cel.get((key[0]+dk[0], key[1]+dk[1]), []):
            if dist((lat,lon), (m['lat'],m['lon'])) < 40:
                dubbel = True; m['tags'].update({k:v for k,v in tags.items() if k not in m['tags']}); break
        if dubbel: break
    if not dubbel:
        rec = {'lat': lat, 'lon': lon, 'tags': tags}
        merged.append(rec); cel.setdefault(key, []).append(rec)
log(f'{len(merged)} speeltuinen na dedup')

# 3. gebiedsindeling via PDOK-grenzen
def laad(naam, veldnaam, extra=()):
    fc = json.load(open(os.path.join(BRON, naam + '.json')))
    geoms, props = [], []
    for f in fc['features']:
        p = f['properties']
        if p.get('water') == 'JA': continue
        g = shape(f['geometry'])
        if g.is_empty: continue
        geoms.append(g); props.append({'naam': p.get(veldnaam), **{k: p.get(k) for k in extra}})
    return STRtree(geoms), geoms, props

def koppel(tree, geoms, props, pts):
    prepared = {}
    out = [None]*len(pts)
    for i, pt in enumerate(pts):
        for j in tree.query(pt):
            j = int(j)
            pg = prepared.get(j) or prepared.setdefault(j, prep(geoms[j]))
            if pg.contains(pt): out[i] = props[j]; break
    return out

pts = [Point(m['lon'], m['lat']) for m in merged]
for naam, veld, extra, doel in (('gemeenten','gemeentenaam',('gemeentecode',),'gemeente'),
                                 ('wijken','wijknaam',(),'wijk'),
                                 ('woonplaatsen','woonplaats',(),'woonplaats')):
    log(f'{naam} laden en koppelen...')
    tree, geoms, props = laad(naam, veld, extra)
    res = koppel(tree, geoms, props, pts)
    for m, r in zip(merged, res):
        m[doel] = (r or {}).get('naam') or ''
        if doel == 'gemeente': m['gemeentecode'] = (r or {}).get('gemeentecode') or ''
    log(f'  {sum(1 for r in res if r)} van {len(res)} gekoppeld')

# 4. dichtstbijzijnde straat met naam (binnen 200 m)
log('straten indexeren...')
lines = [LineString(p) for _, p in h.streets]
names = [n for n, _ in h.streets]
stree = STRtree(lines)
R = 200/111000
ok = 0
for m, pt in zip(merged, pts):
    best, bd = '', 1e9
    for j in stree.query(pt.buffer(R)):
        d = lines[int(j)].distance(pt)
        if d < bd: bd, best = d, names[int(j)]
    m['street'] = best; ok += bool(best)
log(f'straatnaam voor {ok} van {len(merged)}')

# 5. opschonen en wegschrijven
def wijknaam(w):
    return re.sub(r'^Wijk \d+\s*', '', w or '').strip()
out = []
for m in merged:
    out.append({'lat': round(m['lat'],5), 'lon': round(m['lon'],5), 'street': m['street'],
                'wijk': wijknaam(m['wijk']), 'gemeente': m['gemeente'], 'gemeentecode': m['gemeentecode'],
                'woonplaats': m['woonplaats'],
                'tags': {k:v for k,v in m['tags'].items() if k != 'leisure'}})
out.sort(key=lambda x: (x['gemeente'], x['woonplaats'], x['wijk'], x['street']))
json.dump(out, open(os.path.join(HERE, 'nl_speeltuinen.json'), 'w'), ensure_ascii=False)

per_g, per_w = {}, {}
for x in out:
    per_g[x['gemeente'] or '?'] = per_g.get(x['gemeente'] or '?', 0) + 1
    per_w[x['woonplaats'] or '?'] = per_w.get(x['woonplaats'] or '?', 0) + 1
json.dump({'totaal': len(out), 'gemeenten': dict(sorted(per_g.items())), 'woonplaatsen': dict(sorted(per_w.items()))},
          open(os.path.join(HERE, 'nl_overzicht.json'), 'w'), ensure_ascii=False, indent=1)
log(f'KLAAR: {len(out)} speeltuinen, {len(per_g)} gemeenten, {len(per_w)} woonplaatsen')
