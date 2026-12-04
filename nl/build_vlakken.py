#!/usr/bin/env python3
"""Grootte en toestellen per speeltuinvlak (25 nov 2026, advies Fable spoor A).

Invoer:  $NL_BRON/netherlands-latest.osm.pbf (Geofabrik)
Uitvoer: nl/nl_vlakken.json: lijst [lat, lon, m2, {toestel: aantal}] per speeltuinvlak (way met leisure=playground).
         lat/lon is het gemiddelde van de knopen, net als in build_nl.py, zodat gen_site.py een speeltuin op afstand kan koppelen.

Waarom apart van build_nl.py: dat script opnieuw draaien ververst de hele landelijke set (en kan nummers en plaatsen
verschuiven). Dit script voegt alleen informatie toe; gen_site.py koppelt die bij het bouwen.
Losse toestellen zijn in OSM knopen of vlakken met playground=<soort> binnen het speeltuinvlak; telling 25 nov 2026:
Meppel 1 van 76 vlakken, Den Haag 205 van 1007. Daarom is de grootte de hoofdzaak en zijn toestellen een aanvulling.

Gebruik: NL_BRON=~/speeltuinjacht-bron python3 nl/build_vlakken.py
"""
import json, math, os, time
import osmium

HERE = os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)
PBF = os.path.join(BRON, 'netherlands-latest.osm.pbf')
t0 = time.time()
def log(m): print(f'[{time.time()-t0:5.0f}s] {m}', flush=True)

def opp(ring):   # m2, equirectangulair rond het midden van het vlak
    lat0 = sum(p[0] for p in ring) / len(ring); kx = 111320 * math.cos(math.radians(lat0)); ky = 110540
    s = 0.0
    for (a1, o1), (a2, o2) in zip(ring, ring[1:] + ring[:1]): s += (o1 * kx) * (a2 * ky) - (o2 * kx) * (a1 * ky)
    return abs(s) / 2

def binnen(y, x, ring):
    c = False; j = len(ring) - 1
    for i in range(len(ring)):
        yi, xi = ring[i]; yj, xj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-15) + xi: c = not c
        j = i
    return c

vlakken, toestellen = [], []
log('pbf lezen...')
fp = (osmium.FileProcessor(PBF, osmium.osm.NODE | osmium.osm.WAY)
        .with_locations()
        .with_filter(osmium.filter.KeyFilter('leisure', 'playground')))
for o in fp:
    t = o.tags
    if o.is_node():
        if 'playground' in t: toestellen.append((o.location.lat, o.location.lon, t['playground']))
        continue
    pts = [(nd.lat, nd.lon) for nd in o.nodes if nd.location.valid()]
    if not pts: continue
    if t.get('leisure') == 'playground':
        ring = pts[:-1] if len(pts) > 3 and pts[0] == pts[-1] else pts
        if len(ring) >= 3:
            vlakken.append({'lat': sum(p[0] for p in pts) / len(pts), 'lon': sum(p[1] for p in pts) / len(pts), 'ring': ring, 'm2': opp(ring), 't': {}})
    elif 'playground' in t:   # toestel als vlak (zandbak, klimrek met omtrek): het midden telt
        toestellen.append((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), t['playground']))
log(f'{len(vlakken)} speeltuinvlakken, {len(toestellen)} toestellen')

# toestellen in hun vlak plaatsen: raster op de omhullende rechthoek van elk vlak
CEL = 0.002
raster = {}
for i, v in enumerate(vlakken):
    la = [p[0] for p in v['ring']]; lo = [p[1] for p in v['ring']]
    v['bb'] = (min(la), max(la), min(lo), max(lo))
    for a in range(int(min(la) / CEL), int(max(la) / CEL) + 1):
        for b in range(int(min(lo) / CEL), int(max(lo) / CEL) + 1):
            raster.setdefault((a, b), []).append(i)
geplaatst = 0
for lat, lon, soort in toestellen:
    for i in raster.get((int(lat / CEL), int(lon / CEL)), []):
        v = vlakken[i]; bb = v['bb']
        if bb[0] <= lat <= bb[1] and bb[2] <= lon <= bb[3] and binnen(lat, lon, v['ring']):
            for s in soort.split(';'):
                s = s.strip()
                if s: v['t'][s] = v['t'].get(s, 0) + 1
            geplaatst += 1; break
log(f'{geplaatst} toestellen binnen een speeltuinvlak')
uit = [[round(v['lat'], 6), round(v['lon'], 6), round(v['m2']), v['t']] for v in vlakken]
json.dump(uit, open(os.path.join(HERE, 'nl_vlakken.json'), 'w'), separators=(',', ':'))
met = sum(1 for v in vlakken if v['t'])
log(f'klaar: nl_vlakken.json, {len(uit)} vlakken, {met} met toestellen')
