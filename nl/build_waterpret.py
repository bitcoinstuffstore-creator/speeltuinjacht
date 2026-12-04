#!/usr/bin/env python3
"""Speelfonteinen en bedriegertjes uit het Nederland-bestand (geen speeltuinen, wel speelplekken met water).
Uitvoer: nl/nl_waterpret.json [{lat, lon, naam}]"""
import osmium, re, json, os
HERE=os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)   # grote bronbestanden (pbf, PDOK-grenzen); standaard nl/, liefst buiten Google Drive
PAT=re.compile(r'bedriegertjes|speel|splash|spuit|spetter|kinder|water_?speel|waterpret')
out=[]
fp=(osmium.FileProcessor(os.path.join(BRON, 'netherlands-latest.osm.pbf'), osmium.osm.NODE|osmium.osm.WAY)
      .with_locations().with_filter(osmium.filter.KeyFilter('amenity','fountain','leisure')))
for o in fp:
    tg=o.tags
    if not (tg.get('amenity')=='fountain' or tg.get('fountain') in ('splash_pad','bubbler') or tg.get('leisure')=='water_park'): continue
    txt=(tg.get('name','')+' '+tg.get('description','')+' '+tg.get('fountain','')).lower()
    if not PAT.search(txt): continue
    if o.is_node(): lat,lon=o.location.lat,o.location.lon
    else:
        pts=[(nd.lat,nd.lon) for nd in o.nodes if nd.location.valid()]
        if not pts: continue
        lat=sum(p[0] for p in pts)/len(pts); lon=sum(p[1] for p in pts)/len(pts)
    naam=tg.get('name') or ('Bedriegertjes' if 'bedrieg' in txt else 'Speelfontein')
    out.append({'lat':round(lat,5),'lon':round(lon,5),'naam':naam[:50]})
json.dump(out,open(os.path.join(HERE,'nl_waterpret.json'),'w'),ensure_ascii=False)
print(f'{len(out)} waterpret-plekken')
