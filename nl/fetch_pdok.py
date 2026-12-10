"""Haalt gemeente-, wijk- en woonplaatsgrenzen op via PDOK WFS (gratis, overheid).
Uitvoer: nl/gemeenten.json, nl/wijken.json, nl/woonplaatsen.json (GeoJSON, WGS84)."""
import json, sys, urllib.request, urllib.parse, os
HERE = os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)   # grote bronbestanden (pbf, PDOK-grenzen); standaard nl/, liefst buiten Google Drive
BRONNEN = {
  'gemeenten':     ('https://service.pdok.nl/cbs/wijkenbuurten/2024/wfs/v1_0', 'wijkenbuurten:gemeenten', ['gemeentecode','gemeentenaam','water']),
  'wijken':        ('https://service.pdok.nl/cbs/wijkenbuurten/2024/wfs/v1_0', 'wijkenbuurten:wijken', ['wijkcode','wijknaam','gemeentecode','gemeentenaam','water']),
  'woonplaatsen':  ('https://service.pdok.nl/lv/bag/wfs/v2_0', 'bag:woonplaats', ['woonplaats','identificatie']),
}
def haal(naam):
    base, typ, props = BRONNEN[naam]
    feats, start = [], 0
    while True:
        q = {'service':'WFS','version':'2.0.0','request':'GetFeature','typeName':typ,
             'outputFormat':'json','srsName':'EPSG:4326','count':500,'startIndex':start}
        url = base + '?' + urllib.parse.urlencode(q)
        with urllib.request.urlopen(url, timeout=300) as r:
            d = json.load(r)
        f = d.get('features', [])
        for x in f:
            x['properties'] = {k: x['properties'].get(k) for k in props}
        feats += f
        print(f'[{naam}] {len(feats)}', flush=True)
        if len(f) < 500: break
        start += 500
    out = {'type':'FeatureCollection','features':feats}
    json.dump(out, open(f'{BRON}/{naam}.json','w'))
    print(f'[{naam}] klaar: {len(feats)} features, {os.path.getsize(f"{BRON}/{naam}.json")//1e6:.0f} MB')
for n in (sys.argv[1:] or BRONNEN): haal(n)
