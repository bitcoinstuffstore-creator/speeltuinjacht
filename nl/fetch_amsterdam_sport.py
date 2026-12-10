#!/usr/bin/env python3
"""Basketbal- en voetbalplekken van de gemeente Amsterdam die nog niet uit OpenStreetMap op de kaart staan (9 dec 2026).

Bron: API Sport van de gemeente Amsterdam (https://api.data.amsterdam.nl/v1/sport/), licentie CC BY 4.0.
Naamsvermelding staat in de voettekst van de Amsterdamse kaart en op de pagina Over.

Werkwijze:
- speeltoestellen met typeActiviteit Basketbal (soort bb), Voetbal of Voetbal/basketbal (soort tv: kooi of pannaveld);
- per speelplek en soort een punt (het eerste toestel);
- weg: speelplekken met school, kinderopvang of beperkte openingstijden in de naam (schoolpleinen, zie de melding
  'geen openbare speelplek'), en elk punt binnen 60 m van een plek van dezelfde soort in nl/nl_extra.json (OSM);
- woonplaats: die van de dichtstbijzijnde speeltuin uit nl/nl_speeltuinen.json.

Uitvoer: nl/extra_gemeente.json [{lat, lon, naam, t, wp, bron}]. gen_site.py voegt dit toe aan nl_extra.json.
Gebruik: python3 nl/fetch_amsterdam_sport.py   (opnieuw draaien na build_extra.py, want de ontdubbeling kijkt naar OSM)"""
import json, math, os, re, urllib.request, collections

HERE = os.path.dirname(os.path.abspath(__file__))
API = 'https://api.data.amsterdam.nl/v1/sport/{}/?_format=geojson&_pageSize=1000'
SOORT = {'Basketbal': 'bb', 'Voetbal': 'tv', 'Voetbal/basketbal': 'tv'}
NAAM = {'bb': 'Basketbalpleintje', 'tv': 'Trapveldje'}
SCHOOL = re.compile(r'\b(bs|school|schoolplein|kdv|kindcentrum|montessori|kinderopvang|ikc|spv|bso|creche|niet meenemen|gesloten|na \d|uur\))', re.I)

def haal(eind):
    url, uit = API.format(eind), []
    while url:
        req = urllib.request.Request(url, headers={'Accept-Crs': 'EPSG:4326', 'User-Agent': 'speeltuinjacht-build'})
        d = json.load(urllib.request.urlopen(req, timeout=60))
        uit += d.get('features', [])
        links = d.get('_links') or []
        url = next((l['href'] for l in links if l.get('rel') == 'next'), None) if isinstance(links, list) else None
    return uit

def m(a, b):
    return math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 67000)

plekken = {f['properties']['id']: (f['properties'].get('naam') or '') for f in haal('speelplekken')}
toestellen = haal('speeltoestellen')
osm = json.load(open(os.path.join(HERE, 'nl_extra.json')))
osm_per = collections.defaultdict(list)
for x in osm:
    osm_per[x['t']].append((x['lat'], x['lon']))
sp = [(s['lat'], s['lon'], s['woonplaats']) for s in json.load(open(os.path.join(HERE, 'nl_speeltuinen.json')))
      if s.get('woonplaats') and 52.2 < s['lat'] < 52.45 and 4.7 < s['lon'] < 5.1]

kand, n = {}, collections.Counter()
for f in toestellen:
    p = f['properties']; t = SOORT.get(p.get('typeActiviteit'))
    if not t or not f.get('geometry'):
        continue
    if SCHOOL.search(plekken.get(p.get('ligtInSpeelplekId'), '') or p.get('speelplekNaam') or ''):
        n['school'] += 1; continue
    lon, lat = f['geometry']['coordinates'][:2]
    kand.setdefault((p.get('ligtInSpeelplekId'), t), (round(lat, 5), round(lon, 5), t))

uit = []
for lat, lon, t in kand.values():
    if any(m((lat, lon), q) < 60 for q in osm_per[t]):
        n['al in OSM'] += 1; continue
    if any(m((lat, lon), (y['lat'], y['lon'])) < 40 and y['t'] == t for y in uit):
        n['dubbel'] += 1; continue
    d, wp = min(((m((lat, lon), (a, b)), w) for a, b, w in sp), default=(1e9, None))
    if not wp or d > 2000:
        n['geen woonplaats'] += 1; continue
    uit.append({'lat': lat, 'lon': lon, 'naam': NAAM[t], 't': t, 'wp': wp, 'bron': 'ams'})
    n['nieuw ' + t] += 1

json.dump(uit, open(os.path.join(HERE, 'extra_gemeente.json'), 'w'), ensure_ascii=False)
print(dict(n), collections.Counter(x['wp'] for x in uit))
