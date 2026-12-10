#!/usr/bin/env python3
"""Haalt OSM-data voor 1 gemeente op (tiles via api.openstreetmap.org),
filtert speeltuinen + context, verrijkt via Nominatim, schrijft <slug>_data.json.
Gebruik: python3 fetch_gemeente.py <slug> <lat0> <lon0> <lat1> <lon1>"""
import json, math, os, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

SP = os.path.dirname(os.path.abspath(__file__))
SLUG, LAT0, LON0, LAT1, LON1 = sys.argv[1], *map(float, sys.argv[2:6])
DLON, DLAT = 0.020, 0.011
ROAD_KEEP = {"motorway","trunk","primary","secondary","tertiary","residential",
             "unclassified","living_street","cycleway"}

playgrounds, roads, waters, rails = {}, [], [], []

def frange(a,b,step):
    x=a
    while x < b - 1e-9:
        yield x; x+=step

def parse_tile(path):
    nodes={}
    root=ET.parse(path).getroot()
    for n in root.findall('node'):
        nodes[n.get('id')]=(float(n.get('lat')),float(n.get('lon')))
        tags={t.get('k'):t.get('v') for t in n.findall('tag')}
        if tags.get('leisure')=='playground':
            playgrounds[('n',n.get('id'))]={'lat':float(n.get('lat')),'lon':float(n.get('lon')),'tags':tags}
    for w in root.findall('way'):
        tags={t.get('k'):t.get('v') for t in w.findall('tag')}
        refs=[nd.get('ref') for nd in w.findall('nd')]
        pts=[nodes[r] for r in refs if r in nodes]
        if not pts: continue
        if tags.get('leisure')=='playground':
            la=sum(p[0] for p in pts)/len(pts); lo=sum(p[1] for p in pts)/len(pts)
            playgrounds[('w',w.get('id'))]={'lat':la,'lon':lo,'tags':tags}
        hw=tags.get('highway')
        if hw in ROAD_KEEP and len(pts)>1:
            roads.append({'id':w.get('id'),'t':hw,'pts':[[round(p[0],5),round(p[1],5)] for p in pts]})
        if tags.get('waterway') in ('river','canal') or tags.get('natural')=='water' or tags.get('water'):
            waters.append({'id':w.get('id'),'closed':refs[0]==refs[-1] if refs else False,
                           'pts':[[round(p[0],5),round(p[1],5)] for p in pts]})
        if tags.get('railway')=='rail':
            rails.append({'id':w.get('id'),'pts':[[round(p[0],5),round(p[1],5)] for p in pts]})

tiles=[(lo,la) for lo in frange(LON0,LON1,DLON) for la in frange(LAT0,LAT1,DLAT)]
print(f"[{SLUG}] {len(tiles)} tegels")
for i,(lo,la) in enumerate(tiles):
    bbox=f"{lo:.3f},{la:.3f},{min(lo+DLON,LON1):.3f},{min(la+DLAT,LAT1):.3f}"
    path=os.path.join(SP,f'tile_{SLUG}.xml')
    for attempt in range(2):
        r=subprocess.run(['curl','-s','-m','180','-o',path,'-w','%{http_code}',
            f"https://api.openstreetmap.org/api/0.6/map?bbox={bbox}"],capture_output=True,text=True)
        if r.stdout.strip()=='200': break
        time.sleep(3)
    else:
        print(f"[{SLUG}] tegel {i+1}: HTTP {r.stdout.strip()}, overslaan"); continue
    try: parse_tile(path)
    except ET.ParseError as e:
        print(f"[{SLUG}] tegel {i+1}: parse-fout"); continue
    os.remove(path)
    if (i+1)%10==0: print(f"[{SLUG}] tegel {i+1}/{len(tiles)}, speeltuinen: {len(playgrounds)}")

def dedup(lst):
    seen={}; out=[]
    for x in lst:
        k=x['id']
        if k in seen:
            if len(x['pts'])>len(out[seen[k]]['pts']): out[seen[k]]=x
        else: seen[k]=len(out); out.append(x)
    for x in out: x.pop('id',None)
    return out

def dist(a,b): return math.hypot((a['lat']-b['lat'])*111000,(a['lon']-b['lon'])*67000)
merged=[]
for p in playgrounds.values():
    for m in merged:
        if dist(p,m)<40: break
    else: merged.append(p)
print(f"[{SLUG}] {len(merged)} speeltuinen na dedup (ruw {len(playgrounds)}); verrijken...")

for i,p in enumerate(merged):
    url=(f"https://nominatim.openstreetmap.org/reverse?lat={p['lat']}&lon={p['lon']}"
         f"&format=json&zoom=18&accept-language=nl")
    req=urllib.request.Request(url,headers={'User-Agent':'speeltuinjacht-poc/0.2'})
    try:
        r=json.load(urllib.request.urlopen(req,timeout=20))
        a=r.get('address',{})
        p['street']=a.get('road') or a.get('pedestrian') or a.get('footway') or ''
        p['wijk']=a.get('quarter') or a.get('suburb') or a.get('neighbourhood') or a.get('village') or a.get('hamlet') or a.get('town') or ''
    except Exception:
        p['street']=''; p['wijk']=''
    if (i+1)%25==0: print(f"[{SLUG}] verrijkt {i+1}/{len(merged)}")
    time.sleep(1.05)

data={'playgrounds':[{'lat':round(v['lat'],5),'lon':round(v['lon'],5),
        'street':v.get('street',''),'wijk':v.get('wijk',''),
        'tags':{k:t for k,t in v['tags'].items() if k!='leisure'}} for v in merged],
      'roads':dedup(roads),'waters':dedup(waters),'rails':dedup(rails),
      'bbox':[LAT0,LON0,LAT1,LON1]}
json.dump(data,open(f"{SP}/{SLUG}_data.json",'w'),ensure_ascii=False)
print(f"[{SLUG}] KLAAR: {len(data['playgrounds'])} speeltuinen, {len(data['roads'])} wegen")
