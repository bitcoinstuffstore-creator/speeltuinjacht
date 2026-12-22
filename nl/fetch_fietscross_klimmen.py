#!/usr/bin/env python3
"""Openbare fietscrossbanen (fc) en buiten klimmen (kl), met een handvol pumptracks die OSM als fietscross kent (22 dec 2026).

Uitvoer: nl/extra_fietscross_klimmen.json [{lat, lon, naam, t, wp}]; gen_site.py voegt dit toe aan nl_extra.json.
Invoer in $NL_BRON: ruw.json (Overpass, sport bmx/climbing/boulder in Nederland, out tags center) en maat.json (de gekozen wegen, out geom).
Regels: niet besloten, geen club, binnenbaan, winkel of betaalde plek. Een fietscrossbaan van 280 m of langer is bijna altijd van een club
en blijft weg, tenzij openbaarheid blijkt (OPENBAAR). Klimmen alleen met access=yes of fee=no, of een gewoon veldje midden in de stad (STAD).
De ouders vullen aan via 'Voeg een plek toe'."""
import json,re,math,collections,os
E=json.load(open(os.path.join(os.environ['NL_BRON'],'ruw.json')))['elements']
W=os.path.dirname(os.path.abspath(__file__))+'/'
X=json.load(open(W+'nl_extra.json'));S=json.load(open(W+'nl_speeltuinen.json'))
pos=lambda e:(e.get('lat') or e['center']['lat'],e.get('lon') or e['center']['lon'])
d=lambda a,b:math.hypot((a[0]-b[0])*111000,(a[1]-b[1])*67500)
CLUB=re.compile(r"\b(fcc|fcv|f\.c\.c|f\.c\.v|uwtc|bmx club|club|vereniging|crossclub)\b|crossers|club\b|durtrappers|kleydrivers|d'n urste|lion d'or|twentse ros|lochsprinters",re.I)
DICHT=('private','no','customers','members','permit')
def bmx(t): return 'bmx' in t.get('sport','') or bool(re.search(r'fietscross|bmx|crossbaan',t.get('name','').lower()))
def klim(t): return bool(re.search(r'climbing(?!_)|boulder',t.get('sport',''))) or 'climbing' in t
clubs=[pos(e) for e in E if bmx(e['tags']) and (e['tags'].get('club') or CLUB.search(' '.join(e['tags'].get(k,'') for k in('name','operator','description'))) or e['tags'].get('access') in DICHT or (e['tags'].get('leisure')=='sports_centre'))]
out=[];weg=collections.Counter()
for e in E:
    t=e['tags'];p=pos(e)
    if not(50.7<p[0]<53.7): weg['buiten NL']+=1;continue
    s='fc' if bmx(t) else 'kl' if klim(t) else None
    if not s: continue
    r=None
    if t.get('access') in DICHT: r='niet openbaar'
    elif t.get('club') or t.get('shop') or t.get('amenity') or CLUB.search(' '.join(t.get(k,'') for k in('name','operator','description'))): r='club/winkel'
    elif t.get('leisure') in('sports_centre','fitness_centre','sport','sports_hall','escape_game','miniature_golf','playground'): r='centrum of al speeltuin'
    elif t.get('indoor')=='yes' or t.get('building') or (t.get('covered')=='yes' and t.get('access')!='yes'): r='binnen'
    elif t.get('fee')=='yes' or 'opening_hours' in t and t['opening_hours']!='24/7': r='betaald/openingstijden'
    elif t.get('website') and t.get('access')!='yes': r='eigen website'
    elif s=='kl' and (t.get('playground') or 'route' in t.get('climbing','')): r='toestel/route'
    elif s=='fc' and any(d(p,c)<400 for c in clubs): r='bij club'
    elif s=='fc' and re.search('pump',(t.get('name','')+t.get('leisure','')).lower()): r='pumptrack'
    elif s=='fc' and 'skateboard' in t.get('sport',''): r='skatebaan'
    if r: weg[(s,r)]+=1;continue
    if any(o['t']==s and d(p,(o['lat'],o['lon']))<150 for o in out): weg[(s,'dubbel')]+=1;continue
    b=[x['naam'] for x in X if x['t'] in('pt','sk') and d(p,(x['lat'],x['lon']))<40]
    n=min(S,key=lambda q:d(p,(q['lat'],q['lon'])) if q['woonplaats'] else 1e9)
    out.append({'lat':round(p[0],5),'lon':round(p[1],5),'naam':t.get('name',''),'t':s,'_':[e['type'][0]+str(e['id']),n['woonplaats'],round(d(p,(n['lat'],n['lon']))),b,{k:v for k,v in t.items() if k not in('sport','name','source')}]})

OPENBAAR={'Bikepark Hulst','Bikepark Mook'}   # bestemmingsplan Hulst: openbaar bikepark; Mook: vrij te gebruiken volgens een fietsgids
STAD={(52.02318,4.29335),(52.37272,4.96702),(52.07507,4.32573)}
NIET={'John Frostbrug','Riff, PD#18245'}      # een brug en een kunstwerk: geen klimplek voor kinderen
G={e['id']:e['geometry'] for e in json.load(open(os.path.join(os.environ['NL_BRON'],'maat.json')))['elements'] if 'geometry' in e}
def lengte(i):
    p=[(x['lat'],x['lon']) for x in G.get(int(i[1:]),[])] if i[0]=='w' else []
    return sum(d(a,b) for a,b in zip(p,p[1:])) if p else None
uit=[]
for o in out:
    i,wp,af,buren,t=o['_']; n=o['naam']
    if o['t']=='fc':
        L=lengte(i)
        if n not in OPENBAAR and L is not None and (L>=280 or L<30): continue
        if any(re.search('pump',b.lower()) for b in buren): continue   # staat al als pumptrack
        k='pt' if t.get('cycling')=='pump_track' else 'fc'
        if k=='pt' and any(x['t']=='pt' and d((o['lat'],o['lon']),(x['lat'],x['lon']))<150 for x in X): continue
        naam=n or ('Pumptrack' if k=='pt' else 'Fietscrossbaan')
    else:
        k='kl'
        if n in NIET or not (t.get('access')=='yes' or t.get('fee')=='no' or (o['lat'],o['lon']) in STAD): continue
        naam=n or 'Klimwand'
    r={'lat':o['lat'],'lon':o['lon'],'naam':naam[:50],'t':k}
    if af<2000: r['wp']=wp
    uit.append(r)
json.dump(uit,open(W+'extra_fietscross_klimmen.json','w'),ensure_ascii=False,indent=0)
print(collections.Counter(x['t'] for x in uit))
for x in uit:
    if x['t']!='fc' or x['naam']!='Fietscrossbaan': print(x)
