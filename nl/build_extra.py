#!/usr/bin/env python3
"""Extra speelplekken die geen speeltuin zijn: speelfonteinen/bedriegertjes (w) en pumptracks (pt).
Uitvoer: nl/nl_extra.json [{lat, lon, naam, t}]"""
import osmium, re, json, os, math
TV_NAAM=re.compile(r'trapveld|pannakooi|panna|voetbalkooi|cruyff|krajicek|voetbalveldje|speelveld|playground|multicourt|multi ?court|sportkooi')
TV_CLUB=re.compile(r'\b(vv|sv|fc|sc|rkvv|vvv|csv|asc|dvs|hsv)\b|voetbalvereniging|sportpark|hoofdveld|veld \d|school|college|lyceum|gymnasium')
def opp(pts):
    a=0
    for i in range(len(pts)):
        (y1,x1),(y2,x2)=pts[i],pts[(i+1)%len(pts)]
        a+=(x1*67000)*(y2*111000)-(x2*67000)*(y1*111000)
    return abs(a)/2
HERE=os.path.dirname(os.path.abspath(__file__))
BRON = os.environ.get("NL_BRON", HERE)   # grote bronbestanden (pbf, PDOK-grenzen); standaard nl/, liefst buiten Google Drive
WATER=re.compile(r'bedriegertjes|speel|splash|spuit|spetter|kinder|water_?speel|waterpret')
out=[]
fp=(osmium.FileProcessor(os.path.join(BRON, 'netherlands-latest.osm.pbf'), osmium.osm.NODE|osmium.osm.WAY)
      .with_locations().with_filter(osmium.filter.KeyFilter('amenity','fountain','leisure','sport','name','tourism','landuse','natural')))
WEG=0
def mid(o):
    if o.is_node(): return o.location.lat,o.location.lon
    pts=[(nd.lat,nd.lon) for nd in o.nodes if nd.location.valid()]
    if not pts: return None
    return sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts)
for o in fp:
    tg=o.tags
    txt=(tg.get('name','')+' '+tg.get('description','')+' '+tg.get('fountain','')+' '+tg.get('sport','')+' '+tg.get('leisure','')).lower()
    t=None
    if (tg.get('amenity')=='fountain' or tg.get('fountain') in ('splash_pad','bubbler') or tg.get('leisure')=='water_park') and WATER.search(txt): t='w'
    elif ('pump' in txt and 'track' in txt) or tg.get('sport') in ('pump_track','pumptrack'): t='pt'
    elif 'skateboard' in (tg.get('sport') or '') or 'skate' in tg.get('name','').lower() or tg.get('leisure')=='skatepark': t='sk'
    elif tg.get('leisure')=='pitch' and any(s in (tg.get('sport') or '') for s in ('soccer','multi')):
        # trapveldje: klein en openbaar; clubvelden en schoolvelden vallen af
        nm=tg.get('name','').lower()
        if TV_CLUB.search(nm) or tg.get('club') or (tg.get('operator','').lower().startswith(('vv','sv','fc'))) or tg.get('access') in ('private','no'): continue
        A=0
        if not o.is_node():
            pts=[(nd.lat,nd.lon) for nd in o.nodes if nd.location.valid()]
            if len(pts)<3: continue
            A=opp(pts)
        if TV_NAAM.search(nm) or 'multi' in (tg.get('sport') or '') or 0<A<2200: t='tv'
        else: continue
    elif (tg.get('tourism')=='zoo' and tg.get('zoo') in ('petting_zoo','children_zoo')) or 'kinderboerderij' in tg.get('name','').lower() \
         or 'hertenkamp' in tg.get('name','').lower() or (tg.get('landuse')=='animal_keeping' and re.search(r'hert|dieren|geit|schap',tg.get('name','').lower())) or tg.get('attraction')=='animal':
        t='di'   # dieren: kinderboerderij, hertenkamp, dierenweide
    elif tg.get('leisure') in ('swimming_area','beach_resort') or (tg.get('natural')=='beach' and tg.get('access') not in ('private','no')):
        # zwemplek of strandje; naaktstranden horen niet op een kinderkaart
        if tg.get('nudism') in ('yes','designated','obligatory') or re.search(r'naakt|nudist|naturist',tg.get('name','').lower()): continue
        t='zw'
    elif tg.get('leisure')!='playground' and re.search(r'belevingsbos|belevenisbos|natuurbelevenis|beleefbos|speelbos|natuurspeel|speelnatuur',tg.get('name','').lower()) \
         and (tg.get('landuse') in ('forest','recreation_ground','grass') or tg.get('leisure') in ('park','nature_reserve','recreation_ground') or tg.get('natural') in ('wood','scrub','heath')):
        t='bos'   # benoemd speel- of belevingsbos dat niet als speeltuin is getagd
    elif tg.get('leisure')=='pitch' and 'basketball' in (tg.get('sport') or ''):
        # basketbalpleintje: openbaar, geen school of club
        nm=tg.get('name','').lower()
        if TV_CLUB.search(nm) or tg.get('club') or tg.get('access') in ('private','no'): continue
        t='bb'
    elif tg.get('leisure')=='pitch' and 'table_tennis' in (tg.get('sport') or '').split(';'):
        # tafeltennistafel buiten (9 dec 2026, tip van Bart): openbaar, niet overdekt, geen school of club
        nm=tg.get('name','').lower()
        if TV_CLUB.search(nm) or tg.get('club') or tg.get('access') in ('private','no','customers') \
           or tg.get('indoor')=='yes' or tg.get('covered')=='yes': continue
        t='tt'
    elif tg.get('leisure')=='pitch' and any(s in ('boules','petanque','pétanque') for s in (tg.get('sport') or '').split(';')):
        # jeu-de-boulesbaan buiten (9 dec 2026): openbaar, geen vereniging, club of school
        nm=tg.get('name','').lower()
        if TV_CLUB.search(nm) or re.search(r'vereniging|club|\bjbv\b|\bbv\b',nm) or tg.get('club') \
           or tg.get('access') in ('private','no','customers','members') or tg.get('indoor')=='yes' or tg.get('covered')=='yes': continue
        t='jb'
    elif tg.get('leisure')=='fitness_station' or (tg.get('leisure')=='pitch' and 'fitness' in (tg.get('sport') or '').split(';')):
        # buitenfitness (9 dec 2026): toestellen in de openbare ruimte; sportscholen (fitness_centre) vallen erbuiten
        nm=tg.get('name','').lower()
        if TV_CLUB.search(nm) or re.search(r'basic.?fit|sportschool|fitnesscentrum|\bgym\b',nm) or tg.get('club') or tg.get('access') in ('private','no','customers','members') \
           or tg.get('indoor')=='yes' or tg.get('covered')=='yes': continue
        t='fi'
    if not t: continue
    m=mid(o)
    if not m: continue
    naam=tg.get('name') or ('Bedriegertjes' if 'bedrieg' in txt else 'Speelfontein' if t=='w' else 'Pumptrack' if t=='pt' else 'Skatebaan' if t=='sk' else 'Trapveldje' if t=='tv' else 'Basketbalpleintje' if t=='bb' else 'Tafeltennistafel' if t=='tt' else 'Jeu-de-boulesbaan' if t=='jb' else 'Buitenfitness' if t=='fi' else ('Kinderboerderij' if t=='di' and 'kinderboerderij' in txt else 'Hertenkamp' if t=='di' and 'hert' in txt else 'Dierenweide' if t=='di' else 'Zwemplek' if t=='zw' else 'Speelbos'))
    out.append({'lat':round(m[0],5),'lon':round(m[1],5),'naam':naam[:50],'t':t})
# dubbelen (zelfde plek als node én vlak) samenvoegen binnen ~40 m
uniek=[]
for x in out:
    if any(abs(x['lat']-y['lat'])*111000<40 and abs(x['lon']-y['lon'])*67000<40 and x['t']==y['t'] for y in uniek): continue
    uniek.append(x)
json.dump(uniek,open(os.path.join(HERE,'nl_extra.json'),'w'),ensure_ascii=False)
import collections; print(collections.Counter(x['t'] for x in uniek))
