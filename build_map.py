#!/usr/bin/env python3
"""Genereert speeltuinjacht.html: zelfstandige interactieve kaart van Meppel."""
import json, math, os

SP = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(f"{SP}/meppel_data.json"))
LAT0, LON0, LAT1, LON1 = d['bbox']

K = 100000  # schaal
COSL = math.cos(math.radians((LAT0+LAT1)/2))
def proj(lat, lon):
    return ((lon-LON0)*COSL*K, (LAT1-lat)*K)
W, H = proj(LAT0, LON1)

def rdp(pts, eps):
    if len(pts) < 3: return pts
    (x0,y0),(x1,y1) = pts[0], pts[-1]
    dx,dy = x1-x0, y1-y0
    L = math.hypot(dx,dy) or 1e-9
    imax, dmax = 0, -1
    for i in range(1,len(pts)-1):
        px,py = pts[i]
        dd = abs(dx*(y0-py)-dy*(x0-px))/L
        if dd > dmax: imax,dmax = i,dd
    if dmax > eps:
        a = rdp(pts[:imax+1],eps); b = rdp(pts[imax:],eps)
        return a[:-1]+b
    return [pts[0],pts[-1]]

def path(ways, eps, close=False):
    parts=[]
    for w in ways:
        pts=[proj(la,lo) for la,lo in w['pts']]
        pts=rdp(pts,eps)
        if len(pts)<2: continue
        s="M"+ " L".join(f"{x:.0f} {y:.0f}" for x,y in pts)
        if close and w.get('closed'): s+="Z"
        parts.append(s)
    return " ".join(parts)

MAJOR={'motorway','trunk','primary','secondary','tertiary'}
roads_major=[r for r in d['roads'] if r['t'] in MAJOR]
roads_minor=[r for r in d['roads'] if r['t'] not in MAJOR and r['t']!='cycleway']
water_area=[w for w in d['waters'] if w.get('closed')]
water_line=[w for w in d['waters'] if not w.get('closed')]

svg_ground = f'''
<path class="wA" d="{path(water_area,6,close=True)}"/>
<path class="wL" d="{path(water_line,6)}"/>
<path class="rail" d="{path(d['rails'],8)}"/>
<path class="rMin" d="{path(roads_minor,5)}"/>
<path class="rMaj" d="{path(roads_major,5)}"/>
'''

pgs=[]
for i,p in enumerate(sorted(d['playgrounds'], key=lambda p:(p.get('wijk',''),p.get('street','')))):
    x,y=proj(p['lat'],p['lon'])
    naam = p.get('street') or 'Onbekende straat'
    wijk = p.get('wijk') or 'Meppel'
    pgs.append({'id':i,'x':round(x),'y':round(y),'s':naam,'w':wijk})

data_js=json.dumps(pgs,ensure_ascii=False,separators=(',',':'))
base=open(f"{SP}/template.html").read()
base=base.replace('__W__',f"{W:.0f}").replace('__H__',f"{H:.0f}")
base=base.replace('__GROUND__',svg_ground).replace('__DATA__',data_js)
base=base.replace('__COUNT__',str(len(pgs)))
base=base.replace('__LON0__',repr(LON0)).replace('__LAT1__',repr(LAT1)).replace('__COSL__',f"{COSL:.8f}")

base=base.replace('__PLAATS__','Meppel')
base=base.replace('__API__','').replace('__SLUG__','')
base=base.replace('__TITLE__','Speeltuinjacht Meppel').replace('__SEOMETA__','').replace('__ANALYTICS__','')
FULL_URL='https://claude.ai/code/artifact/aebb0765-795d-4924-8d17-a22769868538'
DEMO_URL=os.environ.get('SJ_DEMO_URL','')
full=base.replace('__DEMO__','false').replace('__SHAREURL__',FULL_URL)
demo=base.replace('__DEMO__','true').replace('__SHAREURL__',DEMO_URL)
open(f"{SP}/speeltuinjacht.html",'w').write(full)
open(f"{SP}/speeltuinjacht-demo.html",'w').write(demo)
print(f"geschreven: {len(pgs)} speeltuinen, {os.path.getsize(SP+'/speeltuinjacht.html')//1024}KB, canvas {W:.0f}x{H:.0f}, demo-share='{DEMO_URL or 'eigen url'}'")
