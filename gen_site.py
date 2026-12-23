#!/usr/bin/env python3
"""Genereert de Speeltuinjacht-site (landing + per gemeente een app-pagina) in site/."""
import json, math, os, atexit, sys, time

SP = os.path.dirname(os.path.abspath(__file__))

# Bouwlog buiten Google Drive (19 sep 2026). 'gen_site.py > bouw.log' in deze map liep vast op de
# Drive-synchronisatie (time-out). De bouw schrijft zijn uitvoer nu zelf naar ~/.builds/speeltuinjacht/bouw.log,
# naast de sitemap (site/ is daar al een symlink naartoe), en toont hem ook gewoon in de terminal.
# BOUW_LOG=<pad> kiest een ander bestand. Alleen logging: de site zelf verandert hier niet door.
BOUW_LOG = os.environ.get('BOUW_LOG') or os.path.expanduser('~/.builds/speeltuinjacht/bouw.log')
class _Tee:
    def __init__(self, *strooms): self.strooms = strooms
    def write(self, s):
        for st in self.strooms: st.write(s)
        return len(s)
    def flush(self):
        for st in self.strooms: st.flush()
    def __getattr__(self, naam): return getattr(self.strooms[0], naam)
def _log_openen():
    try:
        os.makedirs(os.path.dirname(BOUW_LOG), exist_ok=True)
        f = open(BOUW_LOG, 'w', buffering=1, encoding='utf-8')
    except OSError as e:
        print(f"[log] kan {BOUW_LOG} niet openen ({e}); alleen uitvoer in de terminal", file=sys.stderr)
        return
    sys.stdout = _Tee(sys.__stdout__, f)
    sys.stderr = _Tee(sys.__stderr__, f)
    def _sluiten():
        sys.stdout.flush(); sys.stderr.flush()
        sys.stdout, sys.stderr = sys.__stdout__, sys.__stderr__
        f.close()
    atexit.register(_sluiten)
_log_openen()

# Slot tegen twee bouwen tegelijk (16 sep 2026). Twee gelijktijdige bouwen lezen en schrijven dezelfde
# ids/<plaats>_ids.json, en dan kan een bouw een half weggeschreven bestand lezen (JSONDecodeError) of,
# erger, nieuwe nummers uitdelen. Die nummers zitten in de opgeslagen voortgang van gebruikers, dus dat
# mag niet gebeuren. Een tweede bouw stopt nu direct met een duidelijke melding.
_SLOT = os.path.join(SP, '.bouw.lock')
def _slot_nemen():
    try:
        fd = os.open(_SLOT, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        try:
            info = open(_SLOT).read().strip()
            pid = int(info.split()[0])
        except Exception:
            info, pid = '', None
        nog_bezig = False
        if pid:
            try:
                os.kill(pid, 0)
                nog_bezig = True
            except OSError:
                nog_bezig = False
        if nog_bezig:
            sys.exit(f"Er loopt al een sitebouw ({info}). Wacht tot die klaar is: twee bouwen tegelijk "
                     f"kunnen de vaste speeltuinnummers in ids/ beschadigen.")
        print(f"[slot] oud slot van een gestopte bouw opgeruimd ({info or 'onbekend'})")
        os.remove(_SLOT)
        fd = os.open(_SLOT, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    os.write(fd, f"{os.getpid()} gestart {time.strftime('%d-%m %H:%M:%S')}\n".encode())
    os.close(fd)
    atexit.register(lambda: os.path.exists(_SLOT) and os.remove(_SLOT))
_slot_nemen()
SITE = os.environ.get('SITE_DIR') or os.path.join(SP, 'site')   # SITE_DIR=site_v2 bouwt in een aparte map (proefbouw naast de schone live-bouw)
BASE_URL = 'https://speeltuinjacht.nl'
ANALYTICS = ('\n<script defer src="https://static.cloudflareinsights.com/beacon.min.js" '
             'data-cf-beacon=\'{"token": "7d72bdd5200b47738a37a968adfe6cb6"}\'></script>')

ONTDEK_LIVE = False   # verhaalpagina /ontdek/ pas live na akkoord van Mario
LANDING_KAART = os.environ.get('LANDING_KAART','1') == '1'   # sinds 6 sep 2026 standaard aan (akkoord Mario); LANDING_KAART=0 bouwt de oude kaartjeslijst   # startpagina met landkaart van Nederland (kies_kaart.html) i.p.v. de kaartjeslijst; concept 6 sep 2026
STEUNKAART = os.environ.get('STEUNKAART','1') == '1'   # sinds 8 sep 2026 standaard aan (akkoord Mario)   # steunkaartje in de app op het moment van trots (prototype 7 sep 2026); STEUNKAART=1 bouwt het mee
OFFLINE = os.environ.get('OFFLINE','1') == '1'   # 25 nov 2026 (advies Fable spoor B): service worker bewaart pagina's, /lib/ en bekeken kaarttegels voor gebruik zonder bereik. OFFLINE=0 is de noodknop: de service worker wist dan bij de volgende activering al zijn opslag
PUSH = os.environ.get('PUSH','1') == '1'   # LIVE sinds 11 sep 2026 (besluit Mario); PUSH=0 bouwt zonder.   # seintje bij speelweer (proef 10 sep 2026, akkoord Mario voor proto): PUSH=1 bouwt sw.js, de vraag, het Uitleg-blok, de privacyregel en de dashboardsectie mee. Standaard uit, dus een gewone live-bouw neemt niets mee
# speeltuinen die ouders als weggehaald melden: per plaats {id: 'reden en datum'}. Ze verdwijnen van de kaart en uit de telling,
# maar hun nummer blijft gereserveerd (stabiele_ids), zodat voortgang, foto's en opmerkingen van andere speeltuinen niet verschuiven.
# Weer tonen = regel weghalen. Daarna ook OpenStreetMap bijwerken, anders komt hij bij een nieuwe landelijke bouw niet terug maar blijft hij daar fout.
WEG = {
    'meppel': {82: 'Oosterbroekenweg: "Speelattributen zijn weggehaald" (ouder, 10 sep 2026, akkoord Mario)',
               85: 'Roerdomp: "Speeltuin is weggehaald" (ouder, 10 sep 2026, akkoord Mario)'},
    'vinkeveen': {4: 'Centaur: "Is een pleintje zonder speelattributen" (ouder, 4 sep 2026, akkoord Mario 10 sep)'},
    # Walibi: speelplekken in wachtrijen en bij uitgangen van attracties, alleen met een toegangskaartje (besluit Mario 15 sep 2026)
    'biddinghuizen': {16:'Walibi, uitgang Lost Gravity', 17:'Walibi, uitgang Slash Battle', 18:'Walibi, wachtrij YoY Chill', 19:'Walibi, wachtrij Wind Seekers'},
    # Deventer is ooit met een rechthoek opgehaald: deze liggen in Twello en Terwolde (gemeente Voorst) en Epse (Lochem), niet in Deventer (besluit Mario 15 sep 2026).
    # Sinds 8 okt 2026 komt Deventer uit de landelijke set (woonplaats, besluit Mario), dus deze nummers komen niet meer voor; blijft staan als vangnet
    'deventer': {i:'andere gemeente (Voorst of Lochem)' for i in (2,14,15,64,65,66,67,76,77,78,79,80,81,82,83,84,85,86,108,109,120,121)},
}
KAART2 = os.environ.get('KAART2','1') == '1'   # speeltuinkaart: cijfer en leeftijdsblok zichtbaar vóór het afvinken, tik op gezichtje vinkt af. Sinds 10 sep 2026 standaard aan (akkoord Mario); KAART2=0 bouwt de oude kaart
LIJST = os.environ.get('LIJST','1') == '1'   # SEO, live sinds 11 sep 2026 (akkoord Mario): alle speeltuinen per wijk als tekst in het Uitleg-paneel + ItemList in de JSON-LD. standaard aan; LIJST=0 bouwt zonder
KAARTEERST = os.environ.get('KAARTEERST','1') == '1'   # 25 nov 2026, LIVE sinds 25 nov (akkoord Mario 'alles live'; advies Fable punt 5): geen uitlegvenster bij het eerste bezoek, kaart meteen zichtbaar, één regel uitleg in de eerste speeltuinkaart. KAARTEERST=0 bouwt het oude gedrag (uitleg opent vanzelf)
UITLEG2 = os.environ.get('UITLEG2','1') == '1'   # korter Uitleg-paneel (3 stappen bovenaan, rest ingeklapt), live sinds 11 sep 2026 (akkoord Mario); UITLEG2=0 bouwt het oude paneel
WIL = os.environ.get('WIL','1') == '1'   # veldfeedback 11 sep 2026, live sinds 11 sep (akkoord Mario): 'Hier wil ik heen' lijstje op de speeltuinkaart, ster op de pin, chip Lijstje, locatieknop wijst eerst naar het lijstje
VOORSTEL2 = os.environ.get('VOORSTEL2','1') == '1'   # veldfeedback 11 sep 2026, live sinds 11 sep (akkoord Mario): voorstel-popup met deelknop 'Vraag een ouder om te bevestigen', link #v=<id> opent het voorstel, grotere Ja/Nee-knoppen
FOTO2 = os.environ.get('FOTO2','1') == '1'   # 11 sep 2026, live sinds 11 sep (akkoord Mario): meerdere foto's tegelijk kiezen bij een speeltuin (multiple op de bestandskiezer); de lus die ze één voor één plaatst staat altijd aan
BANKJE = os.environ.get('BANKJE','1') == '1'   # 12 sep 2026, live sinds 12 sep (akkoord Mario): eigenschap 'bankje' (tip van twee oudere dames bij een speeltuin: een bankje om te zitten)
FAV = os.environ.get('FAV','1') == '1'   # 12 sep 2026, live sinds 12 sep (akkoord Mario): dezelfde sterknop wordt na het afvinken 'Favoriet' (store[id].f), los geteld van 'Hier wil ik heen'
OG = os.environ.get('OG','1') == '1'   # 13 sep 2026, live sinds 13 sep (akkoord Mario): deelafbeelding (og:image) per plaats, 1200x630, gemaakt bij de bouw in site/og/
PUSH2 = os.environ.get('PUSH2','1') == '1'   # 14 sep 2026, live sinds 14 sep (akkoord Mario; zelf controle over meldingen): knop 'Seintje uitzetten' in de melding, balk 'Beheren' na een tik op een melding, regel bovenin Uitleg zolang het aan staat. PUSH2=0 bouwt zonder
NIEUWS = os.environ.get('NIEUWS','1') == '1'   # 14 sep 2026, live sinds 14 sep (akkoord Mario): pagina /nieuw/ 'Wat is er nieuw' (releasenotes) uit nieuws.json + nieuws_plaatsen.json, met RSS en voettekstlink. NIEUWS=0 bouwt zonder
SITEMAP_ALLE = os.environ.get('SITEMAP_ALLE','1') == '1'   # 16 sep 2026, LIVE (akkoord Mario): ook de ruim 800 klaarstaande woonplaatsen in de sitemap en zonder noindex, voor zoekverkeer op 'speeltuinen <plaats>'. SITEMAP_ALLE=0 bouwt alleen de geopende plaatsen in de sitemap en zet noindex op de rest
STIJL_A = os.environ.get('STIJL_A','1') == '1'   # 8 dec 2026, LIVE na 'zet live' van Mario: stijl A uit stijl_a.html (koppen Nunito, pillen, feestkaart Gevonden). De tekstpagina's rekenen sinds 23 dec 2026 op huisstijl.html, stijl_a.html en basis.html samen; met STIJL_A=0 of HUISSTIJL=0 missen ze hun opmaak, terug kan alleen via git
HUISSTIJL = os.environ.get('HUISSTIJL','1') == '1'   # 7 okt 2026, LIVE na akkoord Mario: witte huisstijl met vaste kop (ook compact in het spel, voetbalk daar weg), witte app-iconen, og-afbeeldingen, manifest en 404 mee. HUISSTIJL=0 bouwt de oude groengrijze stijl
AEO = os.environ.get('AEO','1') == '1'   # 14 dec 2026, gebouwd op verzoek van Mario na de AEO-scan (vindbaarheid in zoekmachines en AI-antwoorden), nog niet live: Mario zet het zelf live. Wijzigingsdatum per pagina uit gewijzigd.json (lastmod in beide sitemaps, dateModified in de JSON-LD); echte adressen in de speeltuinlijst en de ItemList van een geopende plaats; het openbare deel van /gemeente/ ook zonder script in de HTML; titels en beschrijvingen op lengte (titel 50 tot 60 tekens, beschrijving tot 155); vragen en antwoorden op de startpagina en /over/, met FAQPage in de JSON-LD; de plaatsenlijst van de startpagina als lijst in een nav; een WebPage in de JSON-LD van de vaste pagina's die er geen hadden. AEO=0 bouwt de site zoals daarvoor en laat gewijzigd.json met rust
V2 = os.environ.get('V2','1') == '1'   # 15 sep 2026, LIVE sinds 15 sep (akkoord Mario 'ziet er goed uit'); V2=0 bouwt de oude versie. Feedbackronde: template_v2/landing_template_v2/kies_kaart_v2/privacy_template_v2, kiezen voor registreren op de speeltuinkaart, kaartgroepen, kaart/lijst, startdoel, goedgekeurde voorstellen in de telling, natuurlijker namen, geen 'alle'-claims. V2=0 (standaard) bouwt de huidige site
GEMEENTE_CTA = False  # blok 'Werkt u bij een gemeente?' op de startpagina (gemeente_cta.html); aanzetten rond oktober 2026 als er genoeg data is
# PROTO=1 python3 gen_site.py  → bouwt de proefversie (speelbossen, extra eigenschappen, waterpret, proefplaatsen)
PROTO = os.environ.get('PROTO','1') == '1'   # sinds 3 sep 2026 standaard aan (akkoord Mario); PROTO=0 bouwt zonder proeffuncties
PROTO_PLAATSEN = set()   # plaatsen die alleen op de proefomgeving mogen (nu geen)
ALLE_PLAATSEN = True     # alle woonplaatsen met >=5 speeltuinen als verborgen pagina's bouwen (zelf een plaats openen)
MIN_SPEELTUINEN = 5
# donatielinks voor /over/; leeg = knop verborgen. Invullen zodra Mario ze aanlevert.
# IBAN: leeg sinds 10 dec 2026 (was de priverekening van Mario); doneren loopt via de Mollie-betaallink in IDEAL.
# TNV = tenaamstelling. Leeg = blok verborgen.
DONATIES = {'IBAN': '', 'TNV': '', 'IDEAL': 'https://payment-links.mollie.com/payment/U29BFWk5VP3E3goVHgGFr', 'PETJEAF': '', 'LIGHTNING': ''}

GEMEENTES = [
    {'slug':'meppel','naam':'Meppel','data':'meppel_data.json'},
    {'slug':'hoogeveen','naam':'Hoogeveen','data':'hoogeveen_data.json'},
    {'slug':'zwolle','naam':'Zwolle','data':'zwolle_data.json'},
    {'slug':'nieuwleusen','naam':'Nieuwleusen','data':'nieuwleusen_data.json'},
    {'slug':'deventer','naam':'Deventer','data':'deventer_data.json'},
    {'slug':'zutphen','naam':'Zutphen','data':'zutphen_data.json'},
    {'slug':'echten','naam':'Echten','data':'echten_data.json'},
    {'slug':'veeningen','naam':'Veeningen','data':'veeningen_data.json'},
    {'slug':'staphorst','naam':'Staphorst','data':'staphorst_data.json'},
    {'slug':'gorinchem','naam':'Gorinchem','data':'gorinchem_data.json'},
    {'slug':'biddinghuizen','naam':'Biddinghuizen','data':'biddinghuizen_data.json'},
    {'slug':'houten','naam':'Houten','data':'houten_data.json'},
    {'slug':'vinkeveen','naam':'Vinkeveen','data':'vinkeveen_data.json'},
    {'slug':'heerde','naam':'Heerde','data':'heerde_data.json'},
    {'slug':'aalsmeer','naam':'Aalsmeer','data':'aalsmeer_data.json'},
    {'slug':'den-ham','naam':'Den Ham','data':'den-ham_data.json'},
    {'slug':'kampen','naam':'Kampen','data':'kampen_data.json'},
    {'slug':'wapenveld','naam':'Wapenveld','data':'wapenveld_data.json'},
    # 21 sep 2026: OSM kent er maar 3, aangevuld met de beweegkaart van Meppel Actief (verzoek buurtsportcoach gemeente Meppel)
    {'slug':'nijeveen','naam':'Nijeveen','data':'nijeveen_data.json'},
]

# merkteken (kaartpin met lachgezichtje), zelfde vorm als de pins; bron: maak_logo.py
MERKJE = ('<svg class="mrk" viewBox="41 85 430 430" width="1em" height="1em" aria-hidden="true" focusable="false"><path d="M130.000 232.000a126.000 126.000 0 1 1 252.000 0c0 37.800 -21.420 75.600 -65.520 128.520L256.000 490.300l-60.480 -129.780C151.420 307.600 130.000 269.800 130.000 232.000z" fill="#E4572E" stroke="#FBFCF9" stroke-width="25.20" stroke-linejoin="round"/><circle cx="215.17" cy="197.00" r="15.75" fill="#FBFCF9"/><circle cx="296.83" cy="197.00" r="15.75" fill="#FBFCF9"/><path d="M202.33 258.83C217.50 283.33 236.17 293.83 256.00 293.83S294.50 283.33 309.67 258.83" fill="none" stroke="#FBFCF9" stroke-width="26.83" stroke-linecap="round"/></svg>')

MAJOR={'motorway','trunk','primary','secondary','tertiary'}

def rdp(pts,eps):
    if len(pts)<3: return pts
    (x0,y0),(x1,y1)=pts[0],pts[-1]
    dx,dy=x1-x0,y1-y0
    L=math.hypot(dx,dy) or 1e-9
    imax,dmax=0,-1
    for i in range(1,len(pts)-1):
        px,py=pts[i]
        dd=abs(dx*(y0-py)-dy*(x0-px))/L
        if dd>dmax: imax,dmax=i,dd
    if dmax>eps:
        a=rdp(pts[:imax+1],eps); b=rdp(pts[imax:],eps)
        return a[:-1]+b
    return [pts[0],pts[-1]]

# Lezen en schrijven van ids/<plaats>_ids.json (16 sep 2026). Deze bestanden bevatten de vaste nummers
# waaraan de opgeslagen voortgang van gebruikers hangt, dus ze mogen nooit half of leeg op schijf staan.
# Eerder ging een bouw twee keer onderuit met een JSONDecodeError: json.dump(open(pad,'w')) maakt het bestand
# eerst leeg, en wie op dat moment leest (een tweede bouw, of de Google Drive-synchronisatie van deze map)
# ziet nul bytes. Schrijven gaat daarom via een tijdelijk bestand en os.replace (dat is ondeelbaar), en lezen
# probeert het een paar keer opnieuw. Onleesbaar blijven betekent stoppen met een duidelijke melding: nooit
# stil terugvallen op {'next': 0}, want dan zou de hele plaats hernummerd worden.
def ids_lezen(pad):
    if not os.path.exists(pad): return {'next':0,'ids':{}}
    for poging in range(5):
        try:
            with open(pad) as f: m=json.load(f)
            if isinstance(m,dict) and 'next' in m and 'ids' in m: return m
            raise ValueError('onverwachte inhoud')
        except Exception as e:
            fout=e
            time.sleep(0.3)
    raise SystemExit(f"{pad} is niet te lezen ({fout}). De vaste speeltuinnummers staan hierin, dus ik stop "
                     f"in plaats van nieuwe nummers uit te delen. Loopt er een andere bouw of synchroniseert "
                     f"Google Drive nog? Probeer het over een halve minuut opnieuw; herstel eventueel de "
                     f"versiegeschiedenis van dit bestand in Drive.")

def ids_schrijven(pad,m):
    tmp=f"{pad}.tmp{os.getpid()}"
    with open(tmp,'w') as f:
        json.dump(m,f,indent=0); f.flush(); os.fsync(f.fileno())
    os.replace(tmp,pad)

# Wijzigingsdatum per pagina (14 dec 2026, AEO). De scan vond nergens een datum: geen lastmod in de sitemaps en geen
# dateModified in de JSON-LD. De brongegevens (OpenStreetMap-uittreksel, voorstellen van ouders) hebben geen datum per
# speeltuin, en de bouwdatum op elke pagina zetten zegt niets. Daarom houdt de bouw zelf bij wanneer de inhoud van een
# pagina voor het laatst veranderde: gewijzigd.json bewaart per pagina een kenmerk (hash) van de inhoud en een datum, en
# de datum schuift alleen op als het kenmerk verandert. De eerste keer dat een pagina wordt vastgelegd krijgt hij de datum
# van die bouw; dat klopt voor de eerste AEO-bouw, want die verandert de inhoud van elke soort pagina. De bouw maakt het
# bestand zelf. Net als ids/ hoort het daarna in git: raakt het kwijt, dan krijgt elke pagina opnieuw de datum van die bouw.
# Wat telt als inhoud: plaatspagina = de speelplekken, de naam en de plaatsen in de buurt; speeltuinpagina = de gegevens
# van die ene speelplek; vaste pagina = de leesbare tekst (zonder stijl, script en de gedeelde kop en voettekst).
# Vorm, compact voor ruim 25.000 speeltuinen: {"/": {pad: "kenmerk datum"}, slug: {"p": "kenmerk datum", "s": {datum: {nr: kenmerk}}}}.
# Speeltuinen worden alleen bijgehouden voor geopende plaatsen (dezelfde als in sitemap-speeltuinen.xml). Een plaats die in
# deze bouw niet meedoet, blijft ongemoeid staan, zodat een bouw zonder .stats_key.txt geen datums weggooit.
#TESTBAAR-GW (tests/gewijzigd.test.js voert dit blok los uit)
GW_PAD = os.path.join(SP, 'gewijzigd.json')
LASTMOD = {}   # adres -> datum, voor de sitemaps; gevuld tijdens de bouw
_GW = None
_GW_VUIL = False
def _gw():
    global _GW
    if _GW is None:
        _GW = json.load(open(GW_PAD, encoding='utf-8')) if os.path.exists(GW_PAD) else {}
    return _GW
def _gw_vandaag():
    import datetime as _dt
    return _dt.date.today().isoformat()
def gw_kenmerk(inhoud):
    import hashlib
    if not isinstance(inhoud, str): inhoud = json.dumps(inhoud, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha1(inhoud.encode('utf-8')).hexdigest()[:6]
def gw_datum(groep, sleutel, inhoud):
    """Datum waarop deze pagina voor het laatst veranderde; legt een nieuw kenmerk vast met de datum van vandaag."""
    global _GW_VUIL
    g = _gw().setdefault(groep, {}); k = gw_kenmerk(inhoud)
    oud = g.get(sleutel, '').split(' ')
    if len(oud) == 2 and oud[0] == k: return oud[1]
    g[sleutel] = f"{k} {_gw_vandaag()}"; _GW_VUIL = True
    return _gw_vandaag()
def gw_speeltuinen(slug, pgs):
    """Per speelplek van een geopende plaats de datum van de laatste wijziging: {nr: datum}. Nummers die niet meer bestaan vervallen."""
    global _GW_VUIL
    g = _gw().setdefault(slug, {})
    oud = {int(nr): (k, d) for d, m in g.get('s', {}).items() for nr, k in m.items()}
    uit = {}; nieuw = {}
    for p in pgs:
        # een nummer dat twee keer voorkomt (twee plekken vlak bij elkaar): de eerste telt, want die toont functions/speeltuin
        if p['id'] in uit: continue
        k = gw_kenmerk(p); o = oud.get(p['id'])
        d = o[1] if o and o[0] == k else _gw_vandaag()
        uit[p['id']] = d; nieuw.setdefault(d, {})[str(p['id'])] = k
    nieuw = {d: dict(sorted(m.items(), key=lambda x: int(x[0]))) for d, m in sorted(nieuw.items())}
    if nieuw != g.get('s'): g['s'] = nieuw; _GW_VUIL = True
    return uit
def gw_schrijven():
    """Eén regel per plaats, op volgorde, zodat een wijziging in git alleen de regels van de veranderde plaatsen raakt."""
    if not _GW_VUIL: return
    regels = [json.dumps(k, ensure_ascii=False) + ':' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in sorted(_gw().items())]
    tmp = f"{GW_PAD}.tmp{os.getpid()}"
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write('{\n' + ',\n'.join(regels) + '\n}\n'); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, GW_PAD)
def gw_groepen(datums):
    """{nr: datum} als {datum: [nrs]}: zo staat het compact in <plaats>/data.json voor functions/speeltuin."""
    uit = {}
    for nr, d in sorted(datums.items()): uit.setdefault(d, []).append(nr)
    return dict(sorted(uit.items()))
def zichtbare_tekst(h):
    """Leesbare tekst van een pagina, zonder stijl, script en opmaak: het kenmerk van een vaste pagina."""
    h = _re.sub(r'<(script|style)\b[\s\S]*?</\1>', ' ', h)
    return _re.sub(r'\s+', ' ', _re.sub(r'<[^>]+>', ' ', h)).strip()
#/TESTBAAR-GW
def faq_ld(h, pad):
    """AEO (14 dec 2026): maakt van het blok <section class="faq"> op de pagina (h3 = vraag, p = antwoord) een FAQPage in de
    JSON-LD. De tekst komt uit de pagina zelf, dus wat een bezoeker leest en wat een zoekmachine krijgt is letterlijk gelijk."""
    import html as _h
    sec = _re.search(r'<section class="faq"[^>]*>([\s\S]*?)</section>', h)
    if not sec: return h
    kaal = lambda t: _h.unescape(_re.sub(r'<[^>]+>', '', t)).strip()
    paren = [(kaal(v), kaal(a)) for v, a in _re.findall(r'<h3>([\s\S]*?)</h3>\s*<p>([\s\S]*?)</p>', sec.group(1))]
    assert paren and len(paren) == sec.group(1).count('<h3>'), f'vragenblok op {pad}: elke vraag (h3) moet één antwoord (p) hebben'
    ld = {'@context': 'https://schema.org', '@type': 'FAQPage', '@id': f'{BASE_URL}{pad}#vragen', 'url': BASE_URL + pad, 'inLanguage': 'nl',
          'isPartOf': {'@id': f'{BASE_URL}/#site'},
          'mainEntity': [{'@type': 'Question', 'name': v, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for v, a in paren]}
    script = '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + '</script>\n'
    return h.replace('</head>', script + '</head>', 1)
def aeo_ld(h, pad, datum=None):
    """AEO (14 dec 2026): legt de wijzigingsdatum van een vaste pagina vast (voor de sitemap) en zet hem als dateModified in de
    JSON-LD. Aanroepen op de pagina zelf, vóór de gedeelde kop en voettekst erbij komen. datum: een echte datum uit de
    gegevens gaat voor (bij /nieuw/ de datum van het laatste bericht)."""
    if not AEO: return h
    d = datum or gw_datum('/', pad, zichtbare_tekst(h)); LASTMOD[BASE_URL + pad] = d
    # een pagina zonder eigen WebPage in de JSON-LD (/nieuw/, /gemeente/, /scholen/ en de andere vaste pagina's) krijgt een
    # eenvoudige, uit zijn eigen titel en beschrijving en in dezelfde vorm als de plaatspagina's; de startpagina in haar @graph
    import html as _h
    t = _re.search(r'<title>(.*?)</title>', h); b = _re.search(r'<meta name="description" content="([^"]*)"', h)
    assert t and b, f'titel of beschrijving ontbreekt op {pad}'
    eigen = {'@type': 'WebPage', 'name': _h.unescape(t.group(1)).replace(' | Speeltuinjacht', ''), 'url': BASE_URL + pad,
             'description': _h.unescape(b.group(1)), 'inLanguage': 'nl', 'isPartOf': {'@id': f'{BASE_URL}/#site'}}
    m = _re.search(r'<script type="application/ld\+json">([\s\S]*?)</script>', h)
    if not m:
        script = '<script type="application/ld+json">' + json.dumps({'@context': 'https://schema.org', **eigen, 'dateModified': d}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + '</script>\n'
        return faq_ld(h.replace('</head>', script + '</head>', 1), pad)
    ld = json.loads(m.group(1))
    pagina = next((x for x in ld.get('@graph', [ld]) if x.get('@type') in ('WebPage', 'AboutPage')), None)
    if pagina is None:
        assert '@graph' in ld, f'onverwachte JSON-LD op {pad}'
        pagina = {**eigen, '@id': f'{BASE_URL}{pad}#pagina'}; ld['@graph'].append(pagina)
    pagina['dateModified'] = d
    return faq_ld(h[:m.start(1)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + h[m.end(1):], pad)

def vragen_vouw(h):
    """Veelgestelde vragen ingeklapt (23 dec 2026): de startpagina was op een telefoon 3.800 pixels hoog en de antwoorden herhalen wat er
    al staat. Elke h3 met zijn p komt in een <details>; de stijl gaat naar de head. Aanroepen na aeo_ld: die leest h3 en p uit de
    template, dus de tekst op de pagina en de FAQPage in de JSON-LD blijven gelijk."""
    m = _re.search(r'(<section class="faq"[^>]*>)([\s\S]*?)(</section>)', h)
    if not m: return h
    binnen, n = _re.subn(r'<h3>([\s\S]*?)</h3>\s*<p>([\s\S]*?)</p>', r'<details><summary><h3>\1</h3></summary><p>\2</p></details>', m.group(2))
    assert n and n == m.group(2).count('<h3>'), 'vragenblok: elke vraag (h3) moet één antwoord (p) hebben'
    stijl = '<style>.faq details{border-bottom:1px solid var(--line)}.faq summary{padding:var(--s2) 0}.faq summary h3{margin:0}.faq details p{margin-bottom:var(--s4)}</style>\n'
    return (h[:m.start()] + m.group(1) + binnen + m.group(3) + h[m.end():]).replace('</head>', stijl + '</head>', 1)

def nr_sleutel(p): return f"{round(p['lat'],5):.5f},{round(p['lon'],5):.5f}"

def nr_afstand(k,p):
    """Afstand in meters tussen een sleutel 'lat,lon' en een plek."""
    la,lo=map(float,k.split(','))
    return math.hypot((la-p['lat'])*111000,(lo-p['lon'])*67000)

def nr_nieuw(m):
    """Volgende vrije nummer. Vanaf 9000 zijn de nummers van goedgekeurde voorstellen (functions/api), daar mag een bouw nooit in komen."""
    i=m['next']
    if i>=9000: raise SystemExit('Vaste nummers zijn op: 9000 en hoger is voor goedgekeurde voorstellen van ouders.')
    m['next']=i+1
    return i

def stabiele_ids(g, lijst):
    """Vast nummer per speeltuin, bewaard in <slug>_ids.json onder 'ids' (sleutel = coördinaten).
    Bestaande nummers blijven behouden bij nieuwe data; onbekende speeltuinen krijgen
    het volgende vrije nummer. Zonder bestand worden nummers in volgorde uitgedeeld
    (gelijk aan de oude werkwijze), zodat opgeslagen voortgang van gebruikers geldig blijft.
    Alleen voor speeltuinen; andere soorten krijgen hun nummer uit soort_ids()."""
    os.makedirs(f"{SP}/ids",exist_ok=True)
    pad=f"{SP}/ids/{g['slug']}_ids.json"
    m=ids_lezen(pad)
    # een nieuwe speeltuin mag geen nummer overnemen van een andere speeltuin in deze lijst of van een andere soort
    bezet={m['ids'][k] for k in map(nr_sleutel,lijst) if k in m['ids']}|set(m.get('soort',{}).values())
    out=[]; nieuw=0; hersteld=0
    for p in lijst:
        k=nr_sleutel(p); i=m['ids'].get(k)
        if i is None:
            # zelfde speeltuin, iets verschoven coördinaat (binnen 25 m)?
            kand=[(nr_afstand(kk,p),kk,ii) for kk,ii in m['ids'].items() if ii not in bezet and nr_afstand(kk,p)<25]
            if kand:
                i=min(kand)[2]; hersteld+=1
            else:
                i=nr_nieuw(m); nieuw+=1
            m['ids'][k]=i
        bezet.add(i); out.append(i)
    m['next']=max([m['next']]+[i+1 for i in m['ids'].values()])
    ids_schrijven(pad,m)
    if nieuw or hersteld: print(f"[{g['slug']}] ids: {nieuw} nieuw, {hersteld} hersteld via afstand, {len(m['ids'])} bekend")
    return out

def soort_ids(g, lijst, speeltuinen):
    """Vast nummer per andere speelplek (basketbal, trapveldje, tafeltennis enz.), bewaard in <slug>_ids.json
    onder 'soort' (sleutel = soort:coördinaten). speeltuinen = de nummers die speeltuinen in deze plaats gebruiken.
    Tot 22 dec 2026 liep dit via stabiele_ids(), waardoor een veldje binnen 25 m van een speeltuin hetzelfde nummer
    kreeg (2.248 keer in 479 plaatsen): afvinken telde dan voor allebei. De speeltuin houdt altijd zijn nummer,
    want daaraan hangen voortgang, foto's en meldingen; het veldje krijgt een eigen nummer."""
    pad=f"{SP}/ids/{g['slug']}_ids.json"
    m=ids_lezen(pad)
    eerste='soort' not in m
    reg=m.setdefault('soort',{})
    sleutels=[]
    for w in lijst:
        basis=k=f"{w.get('t','w')}:{nr_sleutel(w)}"; n=1
        while k in sleutels: n+=1; k=f"{basis}#{n}"   # twee plekken van dezelfde soort op precies hetzelfde punt
        sleutels.append(k)
    uit={}; bezet=set(speeltuinen); nieuw=0
    def geef(n,i): uit[n]=i; bezet.add(i); reg[sleutels[n]]=i
    # 1. al bekend onder deze soort en dit punt
    for n,k in enumerate(sleutels):
        if k in reg and reg[k] not in bezet: geef(n,reg[k])
    # 2. zelfde soort, iets verschoven coördinaat (binnen 25 m); de oude sleutel vervalt
    for n,w in enumerate(lijst):
        if n in uit: continue
        kand=[(d,kk) for kk,i in reg.items() if kk not in sleutels and i not in bezet and kk.split(':')[0]==w.get('t','w')
              for d in (nr_afstand(kk.split(':')[1].split('#')[0],w),) if d<25]
        if kand: geef(n,reg.pop(min(kand)[1]))
    # 3. eenmalig bij de overgang: een nummer uit de oude gezamenlijke lijst blijft, zolang geen speeltuin het gebruikt.
    #    Deelden twee veldjes een nummer, dan houdt de plek die er het eerst stond het.
    if eerste:
        plek={k:x for x,k in enumerate(m['ids'])}
        for _,n in sorted((plek[nr_sleutel(w)],n) for n,w in enumerate(lijst) if n not in uit and nr_sleutel(w) in plek):
            i=m['ids'][nr_sleutel(lijst[n])]
            if i not in bezet: geef(n,i)
    # 4. de rest krijgt een nieuw nummer
    m['next']=max([m['next']]+[i+1 for i in [*m['ids'].values(),*reg.values()]])
    for n in range(len(lijst)):
        if n not in uit: geef(n,nr_nieuw(m)); nieuw+=1
    ids_schrijven(pad,m)
    if nieuw: print(f"[{g['slug']}] ids andere soorten: {nieuw} nieuw, {len(reg)} bekend")
    return [uit[n] for n in range(len(lijst))]

def dubbele_nummers(pgs):
    """Nummers die op meer dan één plek van dezelfde plaats staan. Hoort leeg te zijn."""
    gezien=set(); return sorted({p['id'] for p in pgs if p['id'] in gezien or gezien.add(p['id'])})

import re as _re
_BOS=_re.compile(r'speelbos|natuurspeel|speelnatuur|natuurspeeltuin|belevingsbos|speeldernis|speelweide')
def is_bos(p):
    t=p.get('tags',{}) or {}
    txt=(t.get('name','')+' '+t.get('description','')).lower()
    return bool(_BOS.search(txt)) or t.get('playground:theme')=='nature' or t.get('surface')=='woodchips'

_WATER=_re.compile(r'water|bedriegertjes|fontein|spuit|splash|spetter')
def eig_uit_data(p):
    t=p.get('tags',{}) or {}; e={}
    if t.get('surface')=='sand' or 'playground:sandpit' in t: e['zb']=1
    if t.get('playground:theme')=='water' or _WATER.search((t.get('name','')+' '+t.get('description','')).lower()): e['wa']=1
    if t.get('playground')=='zipwire' or t.get('playground:zipwire') or t.get('playground:zip_wire'): e['kb']=1
    if BANKJE and (t.get('bench') in ('yes','1') or t.get('amenity')=='bench'): e['bk']=1
    # bereikbaar met rolstoel (18 sep 2026, tip uit feedback van een gebruiker): alleen een volmondig ja uit OpenStreetMap telt.
    # 'limited' laten we weg: een ouder die erop rekent moet niet voor een drempel staan. Landelijk 363 van de 30.172.
    if t.get('wheelchair') in ('yes','designated'): e['rs']=1
    return e
_WP=None
EXTRABRON=' · sportplekken © <a href="https://data.amsterdam.nl/">Gemeente Amsterdam</a> (<a href="https://creativecommons.org/licenses/by/4.0/deed.nl">CC BY 4.0</a>)'
def waterpret_in(bbox,woonplaatsen=None):
    global _WP
    if _WP is None:
        pad=f"{SP}/nl/nl_extra.json"; _WP=json.load(open(pad)) if os.path.exists(pad) else []
        # plus plekken uit open data van gemeenten die OSM nog mist (nl/fetch_amsterdam_sport.py, 9 dec 2026), met veld bron
        # plus de beoordeelde fietscross- en klimplekken (nl/fetch_fietscross_klimmen.py, 22 dec 2026)
        for f in ('extra_gemeente','extra_fietscross_klimmen'):
            pad=f"{SP}/nl/{f}.json"; _WP=_WP+(json.load(open(pad)) if os.path.exists(pad) else [])
    la0,lo0,la1,lo1=bbox
    binnen=[w for w in _WP if la0<=w['lat']<=la1 and lo0<=w['lon']<=lo1]
    # alleen plekken in de woonplaats(en) van de speeltuinen zelf (veld wp uit nl/extra_woonplaats.py); anders telde de rechthoek
    # eromheen ook plekken van buurplaatsen mee, zoals de Gelderse kant van het Veluwemeer bij Biddinghuizen (15 sep 2026)
    return [w for w in binnen if w.get('wp') in woonplaatsen] if woonplaatsen else binnen

_SPWP=None
def woonplaatsen_van(lijst):
    """Woonplaatsen (PDOK) waarin de speeltuinen van een plaats liggen, via de landelijke speeltuinlijst op coördinaat."""
    global _SPWP
    if _SPWP is None:
        pad=f"{SP}/nl/nl_speeltuinen.json"
        _SPWP={(round(p['lat'],4),round(p['lon'],4)):p['woonplaats'] for p in (json.load(open(pad)) if os.path.exists(pad) else []) if p.get('woonplaats')}
    return {_SPWP[k] for k in ((round(p['lat'],4),round(p['lon'],4)) for p in lijst) if k in _SPWP}

def og_standaard(h,pad):
    """Deelvoorbeeld (titel, beschrijving, afbeelding) voor losse pagina's zonder eigen og-tags, uit <title> en de description."""
    if 'og:title' in h: return h
    t=_re.search(r'<title>(.*?)</title>',h); d=_re.search(r'<meta name="description" content="([^"]*)"',h)
    if not t: return h
    tags=(f'<meta property="og:type" content="website">\n<meta property="og:title" content="{t.group(1)}">\n'
          +(f'<meta property="og:description" content="{d.group(1)}">\n' if d else '')
          +f'<meta property="og:url" content="{BASE_URL}{pad}">\n<meta property="og:image" content="{BASE_URL}/og/home.png">\n'
          '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n')
    return h.replace('</head>',tags+'</head>',1)

def voettekst(h):
    """Gedeelde voettekst van de startpagina (voettekst.html) op de plek van __VOETTEKST__; stijl gaat naar de head."""
    if '__VOETTEKST__' not in h: return h
    stijl,markup=open(f"{SP}/voettekst.html").read().split('</style>',1)
    if not NIEUWS: markup=_re.sub(r'\s*<li id="vNieuw">.*?</li>','',markup)
    return h.replace('</head>',stijl+'</style>\n</head>',1).replace('__VOETTEKST__',markup.strip())

def gemeente_tabs(h, pad):
    """Tabbladen Inzicht en rapport / Teksten en logo's (gemeente_tabs.html) op de plek van __GEMEENTE_TABS__; stijl naar de head (11 dec 2026)."""
    if '__GEMEENTE_TABS__' not in h: return h
    stijl,markup=open(f"{SP}/gemeente_tabs.html").read().split('</style>',1)
    markup=markup.strip().replace(f'<a href="{pad}">',f'<a href="{pad}" aria-current="page">',1)
    return h.replace('</head>',stijl+'</style>\n</head>',1).replace('__GEMEENTE_TABS__',markup)

#TESTBAAR-GEMEENTE (tests/aeo.test.js voert dit blok los uit)
def gemeente_statisch(h):
    """AEO (14 dec 2026): het openbare deel van /gemeente/ staat ook zonder script in de HTML. De scan vond in de kale HTML
    27 woorden en geen enkele kop: alles kwam uit login() in het script. De bouw neemt de opmaak uit die functie over (één bron,
    dus de tekst kan niet uit elkaar lopen) en zet hem op de plek van 'Laden…'; het script zet daarna dezelfde opmaak neer en
    hangt de formulieren en het voorbeeld van Meppel eraan. Wat achter een
    gemeentecode zit (het rapport) komt nog steeds alleen uit de API: met een code in het adres staat er meteen weer 'Laden…'."""
    begin="function login(msg){\n  el.innerHTML=`"; eind="`;\n  voorbeeldMeppel();"
    assert h.count(begin)==1,'login() in gemeente_template.html niet gevonden'
    a=h.index(begin)+len(begin); b=h.index(eind,a)
    opmaak=h[a:b]
    assert opmaak.count('<h2>')==5 and opmaak.count('<h1>')==1,'verwacht 1 h1 en 5 koppen in login()'
    # wat per bezoeker verschilt (link naar de eigen omgeving, foutmelding) hoort niet in de vaste HTML
    vast,n1=_re.subn(r"\$\{bewaard\?`[^`]*`:''\}",'',opmaak); vast,n2=_re.subn(r"\$\{msg\?`[^`]*`:''\}",'',vast)
    assert n1==1 and n2==1 and '${' not in vast and '`' not in vast and '\\' not in vast,'onverwachte code in de opmaak van login()'
    assert vast.count('>Even laden…</div>')==1,'plek voor het voorbeeld niet gevonden'
    vast=vast.replace('>Even laden…</div>','></div>')   # het voorbeeld vult het script
    leeg='<div id="inhoud"><p class="leeg">Laden…</p></div>'; assert h.count(leeg)==1,'plek voor de inhoud niet gevonden'
    h=h.replace(leeg,'<div id="inhoud">'+vast+'</div>')
    lees="try{ if(code) localStorage.setItem('sj-gemcode',code); else bewaard=localStorage.getItem('sj-gemcode')||''; }catch(e){}\n"; assert h.count(lees)==1,'begin van het script niet gevonden'
    return h.replace(lees,lees+"if(code)el.innerHTML='<p class=\"leeg\">Laden…</p>';   // AEO: de openbare tekst staat al in de HTML; met een code komt hier het rapport\n")
#/TESTBAAR-GEMEENTE

def banner(h):
    """Gedeelde banner (banner.html, zelfde beeld als de LinkedIn-banner) op de plek van __BANNER__; stijl gaat naar de head (10 okt 2026)."""
    if '__BANNER__' not in h: return h
    stijl,markup=open(f"{SP}/banner.html").read().split('</style>',1)
    return h.replace('</head>',stijl+'</style>\n</head>',1).replace('__BANNER__',markup.strip())

def huisstijl(h, pad=None, kop=True, spel=False):
    """Met HUISSTIJL=1 de stijl uit huisstijl.html achteraan in de head; met kop ook de vaste kop direct na <body> (pad = actief menu-item).
    spel: de spelpagina krijgt een compacte kop, de voetbalk vervalt en de OSM-vermelding (met ODbL) staat in de hoek van de kaart.
    De tekstpagina's krijgen ook basis.html (23 dec 2026): koppen, tekst, blokken, knoppen en velden voor alle pagina's op één plek. Daar staat het
    geheel vóór de stijl van de pagina zelf, zodat die alleen hoeft toe te voegen wat er bijzonder is; in het spel blijft het erachter (template_v2.html
    heeft nog zijn eigen kleuren, die hier worden overschreven)."""
    if not HUISSTIJL: return h
    stijl,markup=open(f"{SP}/huisstijl.html").read().split('</style>',1)
    if not kop: stijl=stijl.split('/*KOP*/')[0]
    if STIJL_A: stijl+=open(f"{SP}/stijl_a.html").read().split('<style>',1)[1].split('</style>',1)[0]
    # voor de laatste </head>: de voettekststijl noemt '</head>' in een commentaar
    voor,na=h.rsplit('</head>',1)
    if kop and not spel:
        stijl+=open(f"{SP}/basis.html").read().split('<style>',1)[1].split('</style>',1)[0]
        i=voor.find('<style>'); i=len(voor) if i<0 else i
        voor,stijl=voor[:i]+stijl.strip()+'</style>\n'+voor[i:],''
    else: stijl+='</style>\n'
    h=(voor+stijl+'</head>'+na).replace('content="#FBFCF9"','content="#FFFFFF"')
    h=_re.sub(r'/iconen/(icon-(?:180|192))\.png\?v=2',r'/iconen/\1-wit.png?v=3',h)   # app-icoon op wit (iconen/*-wit.png)
    if not kop: return h
    if pad: markup=markup.replace(f'<a href="{pad}"',f'<a href="{pad}" aria-current="page"',1)
    if spel:
        markup=markup.replace('<header class="sjkop">','<header class="sjkop spel">',1)
        h,n=_re.subn(r'<footer>[\s\S]*?</footer>\n?','',h,count=1); assert n==1,'voetbalk spel niet gevonden'
        osm="attribution:'© <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a>'"
        assert osm in h,'OSM-vermelding spel niet gevonden'
        h=h.replace(osm,osm[:-1]+"-bijdragers (<a href=\"https://opendatacommons.org/licenses/odbl/\">ODbL</a>)'")
    if spel: h=h.replace('<body>','<body class="spel">',1)
    return _re.sub(r'<body([^>]*)>',lambda m:m.group(0)+markup.strip(),h,count=1)

def kaartbasis(h):
    """Tegels, bronvermelding en zoomknoppen van de landkaarten (kaartbasis.js) op de plek van /*KAARTBASIS*/ (23 dec 2026): start en /kaart/."""
    assert h.count('/*KAARTBASIS*/')==1,'plek voor kaartbasis.js niet gevonden'
    return h.replace('/*KAARTBASIS*/',open(f"{SP}/kaartbasis.js").read().strip())

def push_blok(h):
    """Zonder PUSH=1 de blokken /*PUSH*/.../*/PUSH*/ en <!--PUSH-->...<!--/PUSH--> weghalen."""
    if PUSH: return h
    h=_re.sub(r'/\*PUSH\*/[\s\S]*?/\*/PUSH\*/','',h)
    return _re.sub(r'<!--PUSH-->[\s\S]*?<!--/PUSH-->','',h)

def og_beeld(naam, aantal, pad, zonder_alle=False):
    """Deelafbeelding 1200x630 voor WhatsApp, LinkedIn en Facebook (13 sep 2026)."""
    from PIL import Image, ImageDraw, ImageFont
    WIT=(251,252,249); INK=(36,46,32); ORANJE=(228,87,46); ZACHT=(92,102,86)
    if HUISSTIJL: WIT,INK,ZACHT=(255,255,255),(19,48,74),(76,96,116)
    F=lambda t: ImageFont.truetype(f"{SP}/logo/fredoka-semibold.ttf", t)
    W,H=1200,630; k=Image.new('RGB',(W,H),WIT); d=ImageDraw.Draw(k)
    d.rectangle([0,0,W,10],fill=ORANJE)
    wm=Image.open(f"{SP}/logo/wordmark-transparant-1622.png").convert('RGBA'); w=420   # logo/ is sinds 7 okt 2026 wit met nachtblauw (maak_logo.py)
    wm=wm.resize((w,int(wm.height*w/wm.width)),Image.LANCZOS); k.paste(wm,(70,60),wm)
    if zonder_alle: d.text((70,210), f"{aantal} speeltuinen" if naam else "Speeltuinen", font=F(74), fill=INK)
    else: d.text((70,210), f"Alle {aantal} speeltuinen" if naam else "Alle speeltuinen", font=F(74), fill=INK)
    if naam: d.text((70,300), f"in {naam}", font=F(74), fill=ORANJE)
    else: d.text((70,300), "van je woonplaats", font=F(74), fill=ORANJE)
    y=430
    for r in ["Vink af waar je was, laat je kind een cijfer geven","en maak wijk voor wijk compleet. Gratis, zonder account."]:
        d.text((70,y), r, font=F(34), fill=ZACHT); y+=52
    pin=Image.open(f"{SP}/logo/merk-transparant-1024.png").convert('RGBA'); p=300
    pin=pin.resize((p,p),Image.LANCZOS)
    k.paste(pin,(W-p-80,H-p-70),pin)
    os.makedirs(os.path.dirname(pad), exist_ok=True); k.save(pad, optimize=True)

_SPEELWOORD=_re.compile(r'speel|tuin|veld|park|bos|plein|basket|kooi|trap|skate|pump|hof|weide|natuur', _re.I)
def weergavenaam(p):
    """Leesbare naam voor een speeltuin (15 sep 2026). Brongegevens blijven ongewijzigd:
    eigen naam uit OSM als die er is; een straat wordt 'Speeltuin <straat>'; een naam die zelf al zegt wat het is
    (bijv. 'Basketball veldje' uit een voorstel) blijft staan zonder 'Speeltuin' ervoor."""
    if p.get('nm'): return p['nm']
    s=(p.get('s') or '').strip()
    if not s or s=='Onbekende straat': return 'Speeltuin zonder straatnaam'
    if _SPEELWOORD.search(s): return s[0].upper()+s[1:]
    return 'Speeltuin '+s

def onderscheid(pgs):
    """Gelijknamige speeltuinen in dezelfde wijk (15 sep 2026): ze liggen echt op verschillende plekken (60 tot 200 m uit elkaar),
    maar OSM geeft geen naam of huisnummer. We voegen alleen een windrichting toe die uit de echte coördinaten volgt
    (noord/zuid of oost/west ten opzichte van elkaar), niets verzonnen. Veld p['o']; ids en bron blijven ongemoeid."""
    groepen={}
    for p in pgs:
        if p.get('t'): continue
        groepen.setdefault((p['w'],p.get('n') or p['s']),[]).append(p)
    RICHT8=['oost','noordoost','noord','noordwest','west','zuidwest','zuid','zuidoost']
    for lijst in groepen.values():
        if len(lijst)<2: continue
        cy=sum(p['lat'] for p in lijst)/len(lijst); cx=sum(p['lon'] for p in lijst)/len(lijst)
        if len(lijst)==2:
            a,b=lijst
            if abs(a['lat']-b['lat'])*111000>=abs(a['lon']-b['lon'])*68000:
                a['o'],b['o']=('noord','zuid') if a['lat']>b['lat'] else ('zuid','noord')
            else:
                a['o'],b['o']=('oost','west') if a['lon']>b['lon'] else ('west','oost')
            continue
        labels=[]
        for p in lijst:
            hoek=math.degrees(math.atan2((p['lat']-cy)*111000,(p['lon']-cx)*68000))
            labels.append(RICHT8[int(((hoek+22.5)%360)//45)])
        if len(set(labels))==len(labels):
            for p,l in zip(lijst,labels): p['o']=l
        else:
            # richtingen vallen samen: nummeren van west naar oost (stabiel, uit de coördinaten)
            for i,p in enumerate(sorted(lijst,key=lambda p:(p['lon'],p['lat']))): p['o']=f"{i+1} van {len(lijst)}"

def voorstellen_ok(slug):
    """Goedgekeurde voorstellen van ouders (nr >= 9000) uit de publieke API, zodat titel, voettekst en teller dezelfde telling gebruiken.
    Laatste geslaagde lijst staat in voorstellen_cache.json als de API niet bereikbaar is."""
    global _VCACHE
    pad=f"{SP}/voorstellen_cache.json"
    if _VCACHE is None: _VCACHE=json.load(open(pad)) if os.path.exists(pad) else {}
    try:
        import urllib.request
        req=urllib.request.Request(f"{BASE_URL}/api/{slug}/voorstellen",headers={'User-Agent':'speeltuinjacht-gen_site'})
        lijst=[{'nr':v['nr'],'lat':v['lat'],'lon':v['lon'],'s':v.get('s') or 'Nieuwe speeltuin','k':v.get('k') or ''} for v in json.load(urllib.request.urlopen(req,timeout=15)) if v.get('st')=='ok' and v.get('nr')]
        _VCACHE[slug]=lijst; json.dump(_VCACHE,open(pad,'w'),ensure_ascii=False)
        return lijst
    except Exception as e:
        print(f"[{slug}] voorstellen ophalen mislukt ({e}); cache gebruikt"); return _VCACHE.get(slug,[])
_VCACHE=None

def aeo_blok(h):
    """AEO (14 dec 2026): in de sjablonen staat de nieuwe tekst tussen <!--AEO--> en de oude tussen <!--AEO0-->; de schakelaar kiest."""
    return blok(blok(h,'AEO',AEO),'AEO0',not AEO)

def blok(h, naam, aan):
    """Proefblokken /*NAAM*/.../*/NAAM*/ en <!--NAAM-->...<!--/NAAM--> weghalen als de schakelaar uit staat."""
    if aan: return _re.sub(r'/\*/?'+naam+r'\*/|<!--/?'+naam+r'-->','',h)
    h=_re.sub(r'/\*'+naam+r'\*/[\s\S]*?/\*/'+naam+r'\*/','',h)
    return _re.sub(r'<!--'+naam+r'-->[\s\S]*?<!--/'+naam+r'-->','',h)

# Roepnamen (25 nov 2026, advies Fable): de officiële woonplaatsnaam uit de BAG is niet wat ouders typen of in Google zoeken.
# Op de pagina, in de titel en in plaatsen.json staat de roepnaam; de officiële naam blijft zoekbaar (veld 'a') en staat in de beschrijving.
# De slug blijft gelijk, zodat links, voortgang en ids niet veranderen; /den-haag/ en /den-bosch/ sturen door via _redirects.
ROEPNAAM = {'s-gravenhage':'Den Haag','s-hertogenbosch':'Den Bosch'}
REDIRECTS = {'den-haag':'s-gravenhage','denhaag':'s-gravenhage','den-bosch':'s-hertogenbosch','denbosch':'s-hertogenbosch'}
def roepnaam(g): return ROEPNAAM.get(g['slug'], g['naam'])
# Plaatsen in de buurt (25 nov 2026, advies Fable): 664 van de 851 plaatspagina's kregen geen enkele interne link.
# main() vult BUURT vóór het bouwen: per slug de dichtstbijzijnde plaatsen als (slug, roepnaam, aantal).
BUURT = {}
BUURT_N = 6
def buurt_bepalen(punten):
    """punten: lijst (slug, naam, lat, lon, n). Per plaats de BUURT_N dichtstbijzijnde; een plaats waar dan nog niemand
    naar linkt, komt bij zijn dichtstbijzijnde buur in de lijst, zodat elke pagina minstens één link binnen krijgt."""
    ok=[x for x in punten if x[2] is not None]
    def km(a,b): return math.hypot((a[2]-b[2])*111.0,(a[3]-b[3])*111.0*math.cos(math.radians(52)))
    uit={}
    for a in ok:
        uit[a[0]]=sorted((b for b in ok if b[0]!=a[0]),key=lambda b:km(a,b))[:BUURT_N]
    binnen={b[0] for l in uit.values() for b in l}
    for a in ok:
        if a[0] in binnen: continue
        buur=min((b for b in ok if b[0]!=a[0]),key=lambda b:km(a,b),default=None)
        if buur: uit[buur[0]].append(a)
    return {k:[(b[0],b[1],b[4]) for b in v] for k,v in uit.items()}

# landelijke stippen met versie in de naam (25 nov 2026, advies Fable): /lib/ wordt 30 dagen bewaard
_NLP=None
def nl_punten_pad():
    global _NLP
    if _NLP is None:
        import hashlib
        pad=f"{SP}/nl/ontdek_data.json"
        _NLP='/lib/nl_punten-'+(hashlib.sha1(open(pad,'rb').read()).hexdigest()[:8] if os.path.exists(pad) else '0')+'.bin'
    return _NLP

# Grootte en toestellen per speeltuin (25 nov 2026, advies Fable spoor A): uit nl/nl_vlakken.json (nl/build_vlakken.py).
# Een speeltuin krijgt het vlak waarvan het midden binnen 30 m ligt. p['g']: 1 klein (< 150 m2), 2 middel, 3 groot (>= 1000 m2);
# p['m2'] de oppervlakte; p['ts'] de losse toestellen {soort: aantal}. Speeltuinen die in OSM alleen een punt zijn, krijgen niets.
GROOTTE = os.environ.get('GROOTTE','1') == '1'
KLEIN_M2, GROOT_M2 = 150, 1000
_VLAK=None
def vlak_bij(lat, lon):
    global _VLAK
    if _VLAK is None:
        _VLAK={}
        pad=f"{SP}/nl/nl_vlakken.json"
        if GROOTTE and os.path.exists(pad):
            for v in json.load(open(pad)): _VLAK.setdefault((int(v[0]*1000),int(v[1]*1000)),[]).append(v)
    best=None; bd=30.0
    for a in (-1,0,1):
        for b in (-1,0,1):
            for v in _VLAK.get((int(lat*1000)+a,int(lon*1000)+b),[]):
                d=math.hypot((v[0]-lat)*111000,(v[1]-lon)*67000)
                if d<bd: bd=d; best=v
    return best

# Eigen adres per speeltuin: /speeltuin/<plaats>/<nr>-<naam>/ (functions/speeltuin/[[path]].js). Zelfde slugify en naam als daar.
SPEELTUIN_ADRES = os.environ.get('SPEELTUIN_ADRES','1') == '1'
def slugify(t):
    import unicodedata as _ud
    t=_ud.normalize('NFKD',str(t or '')).encode('ascii','ignore').decode().lower()
    return _re.sub(r'[^a-z0-9]+','-',t).strip('-')[:60].rstrip('-')
def speeltuin_naam(p):
    s=p.get('s')
    return (p.get('n') or p.get('nm') or ('Speeltuin '+s if s and s!='Onbekende straat' else 'Speeltuin zonder straatnaam'))+(f" ({p['o']})" if p.get('o') else '')

# Spelcode en -stijl los van de pagina (25 nov 2026, advies Fable spoor B): het grote script (/*SPEL*/) en de stijl
# (/*SPELSTIJL*/) gaan naar /lib/spel.<kenmerk>.js en .css. /lib/ wordt 30 dagen bewaard, dus een tweede plaats of een
# tweede bezoek haalt alleen nog de kleine pagina op. Het kenmerk is een hash van de inhoud: nieuwe code is een nieuwe naam.
SPEL_LOS = os.environ.get('SPEL_LOS','1') == '1'
_SPEL_GESCHREVEN=set()
def _lib_bestand(inhoud, ext):
    import hashlib
    naam=f"/lib/spel.{hashlib.sha1(inhoud.encode()).hexdigest()[:10]}.{ext}"
    if naam not in _SPEL_GESCHREVEN:
        os.makedirs(f"{SITE}/lib",exist_ok=True); open(f"{SITE}{naam}",'w').write(inhoud); _SPEL_GESCHREVEN.add(naam)
    return naam
def spel_los(h):
    if not SPEL_LOS: return h
    m=_re.search(r'<script>/\*SPEL\*/([\s\S]*?)</script>',h); assert m,'SPEL-script niet gevonden'
    h=h[:m.start()]+f'<script src="{_lib_bestand(m.group(1),"js")}" defer></script>'+h[m.end():]
    m=_re.search(r'<style>/\*SPELSTIJL\*/([\s\S]*?)</style>',h); assert m,'SPELSTIJL niet gevonden'
    h=h[:m.start()]+f'<link rel="stylesheet" href="{_lib_bestand(m.group(1),"css")}">'+h[m.end():]
    return h

def build_page(g, tmpl):
    naam=roepnaam(g)
    d=g['_data'] if '_data' in g else json.load(open(f"{SP}/{g['data']}"))
    pgs=[]
    lijst=sorted(d['playgrounds'],key=lambda p:(p.get('wijk') or '',p.get('street') or ''))
    ids=stabiele_ids(g,lijst)
    for i,p in zip(ids,lijst):
        e={'id':i,'lat':round(p['lat'],5),'lon':round(p['lon'],5),
           's':p.get('street') or 'Onbekende straat',
           'w':p.get('wijk') or g['naam']}
        if PROTO:
            if is_bos(p): e['b']=1
            ed=eig_uit_data(p)
            if ed: e['e']=ed
            nm=(p.get('tags') or {}).get('name')
            if nm and (is_bos(p) or 'wa' in ed): e['nm']=nm[:50]
        pgs.append(e)
    # waterpret: speelfonteinen en bedriegertjes binnen het gebied van deze plaats (eigen categorie, telt niet mee voor de medailles)
    lats=[p['lat'] for p in lijst]; lons=[p['lon'] for p in lijst]
    zicht=[p for i,p in zip(ids,lijst) if i not in WEG.get(g['slug'],{})]
    wp=waterpret_in((min(lats)-0.01,min(lons)-0.015,max(lats)+0.01,max(lons)+0.015),woonplaatsen_van(zicht)) if (lijst and PROTO) else []
    # benoemde speel-/belevingsbossen die niet als speeltuin getagd zijn: tellen mee als speeltuin (met boompje)
    bossen=[w for w in wp if w.get('t')=='bos']
    wp=[w for w in wp if w.get('t')!='bos']
    if bossen:
        import math as _m
        def dichtbij(w): return any(_m.hypot((w['lat']-p['lat'])*111000,(w['lon']-p['lon'])*67000)<80 for p in lijst)
        nieuw=[w for w in bossen if not dichtbij(w)]
        if nieuw:
            for w in nieuw:
                # wijk van de dichtstbijzijnde speeltuin overnemen
                p0=min(lijst,key=lambda p:_m.hypot((w['lat']-p['lat'])*111000,(w['lon']-p['lon'])*67000)) if lijst else None
                lijst.append({'lat':w['lat'],'lon':w['lon'],'street':w['naam'],'wijk':(p0 or {}).get('wijk') or g['naam'],'tags':{'name':w['naam']}})
            lijst.sort(key=lambda p:(p.get('wijk') or '',p.get('street') or ''))
            ids=stabiele_ids(g,lijst); pgs=[]
            for i,p in zip(ids,lijst):
                e={'id':i,'lat':round(p['lat'],5),'lon':round(p['lon'],5),'s':p.get('street') or 'Onbekende straat','w':p.get('wijk') or g['naam']}
                if is_bos(p): e['b']=1
                ed=eig_uit_data(p)
                if ed: e['e']=ed
                nm=(p.get('tags') or {}).get('name')
                if nm and (is_bos(p) or 'wa' in ed): e['nm']=nm[:50]
                pgs.append(e)
            print(f"[{g['slug']}] belevingsbos erbij: "+", ".join(w['naam'] for w in nieuw))
    # ook zonder andere plekken aanroepen: dan staat vast dat de overgang van 22 dec 2026 voor deze plaats is gedaan
    wids=soort_ids(g,wp,set(ids)|set(WEG.get(g['slug'],{}))) if PROTO else []
    if wp:
        for i,w in zip(wids,wp):
            t=w.get('t','w')
            e={'id':i,'lat':w['lat'],'lon':w['lon'],'s':w['naam'],'w':{'w':'Waterpret','pt':'Pumptrack','sk':'Skatebaan','tv':'Trapveldje','bb':'Basketbal','tt':'Tafeltennis','jb':'Jeu de boules','fi':'Buitenfitness','fc':'Fietscross','kl':'Klimmen','di':'Dieren','zw':'Zwemplek'}.get(t,'Extra'),'t':t,'nm':w['naam']}
            if t=='w': e['e']={'wa':1}
            pgs.append(e)
        print(f"[{g['slug']}] extra: "+", ".join(f"{k} {sum(1 for w in wp if w.get('t','w')==k)}" for k in ('w','pt','sk','tv','bb','tt','jb','fi','fc','kl','di','zw') if any(w.get('t','w')==k for w in wp)))
    weg=WEG.get(g['slug'],{})
    if weg:
        pgs=[p for p in pgs if p['id'] not in weg]
        print(f"[{g['slug']}] verborgen (gemeld als weggehaald): "+", ".join(f"#{i}" for i in sorted(weg)))
    if V2 and not g.get('verborgen'):
        # goedgekeurde voorstellen tellen mee als speeltuin, wijk van de dichtstbijzijnde (zelfde regel als de kaart in de browser)
        ids_=set(p['id'] for p in pgs)
        for v in voorstellen_ok(g['slug']):
            if v['nr'] in ids_: continue
            gew=[p for p in pgs if not p.get('t')]
            d0=min(gew,key=lambda p:math.hypot(p['lat']-v['lat'],p['lon']-v['lon'])) if gew else None
            pgs.append({'id':v['nr'],'lat':round(v['lat'],5),'lon':round(v['lon'],5),'s':v['s'],'w':d0['w'] if d0 else g['naam'],'nieuw':1})
    dub=dubbele_nummers(pgs)
    if dub: print(f"[{g['slug']}] LET OP, dubbele nummers: "+", ".join(f"#{i}" for i in dub))
    if V2:
        for p in pgs:
            if not p.get('t'): p['n']=weergavenaam(p)
        onderscheid(pgs)
    if GROOTTE:
        for p in pgs:
            if p.get('t') or p.get('nieuw'): continue
            v=vlak_bij(p['lat'],p['lon'])
            if not v: continue
            p['m2']=v[2]; p['g']=1 if v[2]<KLEIN_M2 else 3 if v[2]>=GROOT_M2 else 2
            if v[3]: p['ts']=v[3]
    h=tmpl
    if not STEUNKAART: h=_re.sub(r'/\*STEUN\*/[\s\S]*?/\*/STEUN\*/','',h)
    h=push_blok(h)
    h=blok(h,'AEO',AEO)
    h=blok(h,'PUSH2',PUSH2 and PUSH); h=blok(h,'WIL',WIL); h=blok(h,'VOORSTEL2',VOORSTEL2); h=blok(h,'FOTO2',FOTO2); h=blok(h,'BANKJE',BANKJE); h=blok(h,'FAV',FAV); h=blok(h,'KAARTEERST',KAARTEERST); h=blok(h,'UITLEGAUTO',not KAARTEERST)
    h=_re.sub(r'\s*<!--UITLEG1-->[\s\S]*?<!--/UITLEG1-->' if UITLEG2 else r'\s*<!--UITLEG2-->[\s\S]*?<!--/UITLEG2-->','',h)
    h=_re.sub(r'\s*<!--/?UITLEG[12]-->','',h)
    if not PROTO:
        # proefknoppen (zandbak, water, schaduw, speelbos) niet in de live versie
        h=_re.sub(r'\s*<button data-w="(zb|wa|sc|sb)">[^<]*</button>','',h)
    for k_,v_ in DONATIES.items(): h=h.replace('__'+k_+'__',v_)
    h=h.replace('__ROBOTS__','<meta name="robots" content="noindex">' if (g.get('verborgen') and not SITEMAP_ALLE) else '')
    h=h.replace('__NLPUNTEN__',nl_punten_pad())
    h=h.replace('__DATA__',json.dumps(pgs,ensure_ascii=False,separators=(',',':')))
    # plaatsgegevens voor de losse spelcode (spoor B): data, naam, slug en deeladres
    # naamsvermelding (CC BY 4.0) waar plekken uit de open data van de gemeente Amsterdam op de kaart staan (9 dec 2026);
    # via SJ en niet in het script zelf, zodat elke plaats dezelfde gebundelde spel-js houdt
    bron=EXTRABRON if any(w.get('bron')=='ams' for w in wp) else ''
    h=h.replace('__EXTRABRON__',bron)
    h=h.replace('__SJCONFIG__',json.dumps({'data':pgs,'plaats':naam,'slug':g['slug'],'share':f"{BASE_URL}/{g['slug']}/",**({'bron':bron} if bron else {})},ensure_ascii=False,separators=(',',':')).replace('</','<\\/'))
    # SEO (11 sep 2026): alle speeltuinen als tekst per wijk in de HTML (uniek per plaats) + ItemList in de JSON-LD
    def _esc(t): return str(t).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;').replace('"','&quot;')
    def _naam(p): return (p.get('n') or p.get('nm') or (p['s'] if p['s']!='Onbekende straat' else 'Speeltuin zonder straatnaam'))+(f" ({p['o']})" if p.get('o') else '')
    sp_lijst=[p for p in pgs if not p.get('t')]
    wijken={}
    for p in sp_lijst: wijken.setdefault(p['w'],[]).append(p)
    # AEO (14 dec 2026): in een geopende plaats wijzen de lijst en de ItemList naar het eigen adres van elke speeltuin
    # (/speeltuin/<plaats>/<nr>-<naam>/, dezelfde adressen als in sitemap-speeltuinen.xml). De scan telde 112 links '#s=N' op
    # /meppel/: de ruim 25.000 speeltuinpagina's kregen daardoor vrijwel geen interne links. Het nummer staat in data-s, zodat een
    # tik in het spel hetzelfde doet als voorheen (template_v2.html). Klaarstaande plaatsen houden '#s=N': hun speeltuinen staan
    # ook niet in de sitemap.
    eigen_adres=AEO and SPEELTUIN_ADRES and not g.get('verborgen')
    def _adres(p): return f"/speeltuin/{g['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/"
    def _li(p):
        if eigen_adres: return '<li><a href="%s" data-s="%d">%s</a></li>' % (_adres(p), p['id'], _esc(_naam(p)))
        return '<li><a href="#s=%d">%s</a></li>' % (p['id'], _esc(_naam(p)))
    lijst_html=''.join('<h4>%s <span>(%d)</span></h4><ul>%s</ul>' % (_esc(w), len(ps), ''.join(_li(p) for p in ps)) for w,ps in wijken.items())
    if LIJST: h=h.replace('__LIJST__',lijst_html)
    else: h=_re.sub(r'\s*(<h3 class="wkop">Alle __COUNT__ speeltuinen[\s\S]*?</details>|<details class="wmeer wlijst">[\s\S]*?</details>)','',h)
    # ItemList beperkt tot 120 items (Amsterdam heeft 1081; de volledige lijst staat als tekst in de HTML)
    itemlist=json.dumps({"@type":"ItemList","name":f"Speeltuinen in {naam}","numberOfItems":len(sp_lijst),"itemListElement":[
        {"@type":"ListItem","position":i+1,"item":{"@type":"Place","name":(_naam(p) if V2 else f"Speeltuin {_naam(p)}"),"url":(BASE_URL+_adres(p) if eigen_adres else f"{BASE_URL}/{g['slug']}/#s={p['id']}"),
         "address":{"@type":"PostalAddress","streetAddress":p['s'],"addressLocality":g['naam'],"addressCountry":"NL"},
         "geo":{"@type":"GeoCoordinates","latitude":p['lat'],"longitude":p['lon']}}} for i,p in enumerate(sp_lijst[:120])]},ensure_ascii=False,separators=(',',':'))
    n_sp=len([p for p in pgs if not p.get('t')])
    h=h.replace('__COUNT__',str(n_sp))
    h=h.replace('__PLAATS__',naam)
    h=h.replace('__DEMO__','true').replace('__SHAREURL__',f"{BASE_URL}/{g['slug']}/")
    h=h.replace('__API__','/api').replace('__SLUG__',g['slug']).replace('__KAART2__','true' if KAART2 else 'false')
    url=f"{BASE_URL}/{g['slug']}/"
    # AEO (14 dec 2026): wijzigingsdatum van de plaatspagina en, voor geopende plaatsen, van elke speeltuinpagina (zie gewijzigd.json)
    gw=None
    if AEO:
        gw={'p':gw_datum(g['slug'],'p',{'naam':naam,'speeltuinen':pgs,'buurt':BUURT.get(g['slug'],[])})}
        LASTMOD[url]=gw['p']
        if not g.get('verborgen'): gw['s']=gw_groepen(gw_speeltuinen(g['slug'],pgs))
    ogbeeld=''
    if OG and not g.get('verborgen'):
        og_beeld(naam, n_sp, f"{SITE}/og/{g['slug']}.png", zonder_alle=V2)
        ogbeeld=('\n<meta property="og:image" content="%s/og/%s.png">'
                 '\n<meta property="og:image:width" content="1200">'
                 '\n<meta property="og:image:height" content="630">') % (BASE_URL, g['slug'])
    titel=f"Speeltuinen in {naam}: {n_sp} op de kaart | Speeltuinjacht" if V2 else f"Speeltuinen in {naam}: alle {n_sp} op de kaart | Speeltuinjacht"
    # AEO (14 dec 2026): met een lange plaatsnaam liep de titel tot 74 tekens. Boven de 60 eerst een kortere vorm, en past ook
    # die niet, dan vervalt de sitenaam erachter
    if AEO and V2 and len(titel)>60:
        titel=f"Speeltuinen in {naam} ({n_sp}) | Speeltuinjacht"
        if len(titel)>60: titel=f"Speeltuinen in {naam}: {n_sp} op de kaart"
    # beschrijving per plaats (25 nov 2026, advies Fable): de grootste wijken erin, zodat elke plaats een eigen tekst heeft
    tel_w={}
    for p in sp_lijst:
        if p['w'] and p['w'] not in (g['naam'],naam): tel_w[p['w']]=tel_w.get(p['w'],0)+1
    top_w=[w for w,_ in sorted(tel_w.items(),key=lambda x:(-x[1],x[0]))[:3]]
    wijktekst=(', onder meer in '+', '.join(top_w[:-1])+' en '+top_w[-1]) if len(top_w)>=2 else ''
    officieel=f" ({g['naam']})" if naam!=g['naam'] else ''
    if V2:
        beschrijving_t=(f"{n_sp} speeltuinen in {naam}{officieel} op één kaart{wijktekst}. "
          "Vink af waar je kind speelde, kies een smiley en vind de dichtstbijzijnde speeltuin met fietsroute. Gratis en zonder account.")
    else:
        beschrijving_t=(f"Ontdek alle {n_sp} speeltuinen in {naam} op één kaart. "
          "Vink af waar je was, geef een smiley, bekijk foto's en vind de dichtstbijzijnde speeltuin met route. Gratis en zonder account.")
    if AEO and V2:
        # AEO (14 dec 2026): de scan mat 223 tekens op /meppel/; zoekmachines tonen er ongeveer 155. De tekst wordt daarom uit hele
        # zinsdelen opgebouwd en nooit afgekapt: eerst zoveel mogelijk wijken (die maken de tekst eigen aan de plaats), dan het
        # lange of het korte slot. Past niets binnen de 155 tekens (heel lange namen), dan de kortste vorm.
        begin=f"{n_sp} speeltuinen in {naam}{officieel} op één kaart"
        wijk_vormen=list(dict.fromkeys(', onder meer in '+', '.join(w[:-1])+' en '+w[-1] for w in (top_w[:3],top_w[:2]) if len(w)>=2))
        if len(top_w)>=2: wijk_vormen.append(', onder meer in '+top_w[0])
        lang=" Vink af waar je kind speelde en vind de dichtstbijzijnde met fietsroute. Gratis en zonder account."
        kort=" Vink af waar je kind speelde. Gratis en zonder account."
        vormen=[begin+w+'.'+s for s in (lang,kort) for w in wijk_vormen]+[begin+'.'+lang,begin+'.'+kort]
        beschrijving_t=next((v for v in vormen if len(v)<=155),vormen[-1])
    beschrijving=_esc(beschrijving_t)
    beschrijving_ld=json.dumps(beschrijving_t,ensure_ascii=False)[1:-1]
    # plaatsen in de buurt als gewone links (interne links voor Google, en handig voor wie op familiebezoek is)
    buren=BUURT.get(g['slug'],[])
    buurt_html=('<h3 class="wkop">Speeltuinen in de buurt</h3><p class="klein buurt">'
        +' · '.join(f'<a href="/{b_slug}/">{_esc(b_naam)}</a>' for b_slug,b_naam,_ in buren)+'</p>') if buren else ''
    h=h.replace('__BUURT__',buurt_html)
    seo=f'''
<meta name="description" content="{beschrijving}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:title" content="{titel}">
<meta property="og:description" content="{beschrijving}">
<meta property="og:url" content="{url}">
<meta property="og:locale" content="nl_NL">{ogbeeld}
<meta name="twitter:card" content="{'summary_large_image' if OG else 'summary'}">
<script type="application/ld+json">
{{"@context":"https://schema.org","@type":"WebPage","name":"Speeltuinen in {naam}","url":"{url}",
 "description":"{beschrijving_ld}","inLanguage":"nl","isPartOf":{{"@id":"{BASE_URL}/#site"}},{(f'"dateModified":"{gw["p"]}",' if gw else '')}
 "about":{{"@type":"Place","name":"{naam}, Nederland"}},
{(' "mainEntity":'+itemlist+',') if LIJST else ''}
 "breadcrumb":{{"@type":"BreadcrumbList","itemListElement":[
  {{"@type":"ListItem","position":1,"name":"Speeltuinjacht","item":"{BASE_URL}/"}},
  {{"@type":"ListItem","position":2,"name":"{naam}","item":"{url}"}}]}}}}
</script>'''
    h=h.replace('__TITLE__',titel).replace('__SEOMETA__',seo)
    h=h.replace('__ANALYTICS__',ANALYTICS)
    # site-specifiek: terugknop naar de landing + echte doctype
    h='<!doctype html>\n<html lang="nl">\n<head>'+h.split('</style>')[0].replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#FBFCF9">')+'</style>\n</head>\n<body>'+h.split('</style>',1)[1]+'</body>\n</html>'
    os.makedirs(f"{SITE}/{g['slug']}",exist_ok=True)
    open(f"{SITE}/{g['slug']}/index.html",'w').write(spel_los(huisstijl(h,'/kaart/',spel=True)))
    # kale speeltuinlijst voor de gemeente-omgeving (/gemeente/) en andere hergebruikers
    # gw (AEO): wijzigingsdatum van de pagina (p) en per speelplek ({datum: [nrs]}), voor dateModified in functions/speeltuin
    json.dump({'naam':naam,'slug':g['slug'],'n':n_sp,'speeltuinen':pgs,**({'gw':gw} if gw else {})},open(f"{SITE}/{g['slug']}/data.json",'w'),ensure_ascii=False,separators=(',',':'))
    return n_sp

AUTO_PLAATSEN = True   # zelf geopende plaatsen (aanvraag via het zoekveld) bij de bouw als volwaardige plaats meenemen

KLEIN = []   # woonplaatsen met 1 tot MIN_SPEELTUINEN-1 speeltuinen, gevuld door nl_groepen()
def nl_groepen():
    """Alle woonplaatsen uit de landelijke dataset, gegroepeerd; slug = woonplaats (+ gemeente bij dubbele namen)."""
    import unicodedata as _ud, collections as _co
    def _slug(n):
        n=_ud.normalize('NFKD',n).encode('ascii','ignore').decode(); return _re.sub(r'[^a-z0-9]+','-',n.lower()).strip('-')
    pad=f"{SP}/nl/nl_speeltuinen.json"
    if not os.path.exists(pad): return {}
    nl=json.load(open(pad))
    groepen=_co.defaultdict(list)
    for x in nl:
        if x['woonplaats']: groepen[(x['woonplaats'],x['gemeente'])].append(x)
    namen=_co.Counter(k[0] for k,v in groepen.items() if len(v)>=MIN_SPEELTUINEN)
    out={}
    KLEIN.clear()
    for (wp,gem),lijst in sorted(groepen.items()):
        if len(lijst)<MIN_SPEELTUINEN:
            # te klein voor een eigen kaart; wel bekend, zodat het zoekveld de weg kan wijzen (advies Fable punt 7)
            KLEIN.append({'naam':wp,'gemeente':gem,'n':len(lijst),'lat':round(sum(x['lat'] for x in lijst)/len(lijst),3),'lon':round(sum(x['lon'] for x in lijst)/len(lijst),3)})
            continue
        slug=_slug(wp) if namen[wp]==1 else _slug(wp)+'-'+_slug(gem)
        lats=[x['lat'] for x in lijst]; lons=[x['lon'] for x in lijst]
        data={'playgrounds':[{'lat':x['lat'],'lon':x['lon'],'street':x['street'],'wijk':x['wijk'] or x['woonplaats'],'tags':x['tags']} for x in lijst],
              'roads':[],'waters':[],'rails':[],'bbox':[min(lats)-0.005,min(lons)-0.008,max(lats)+0.005,max(lons)+0.008]}
        out[slug]={'slug':slug,'naam':wp,'gemeente':gem,'data':None,'_data':data}
    return out

def aanvragen_ophalen():
    """Zelf geopende plaatsen ophalen uit de live API (sleutel in .stats_key.txt). Leeg bij fouten."""
    pad=f"{SP}/.stats_key.txt"
    if not (AUTO_PLAATSEN and os.path.exists(pad)): return []
    cache=f"{SP}/auto_plaatsen.json"   # laatste geslaagde lijst; voorkomt dat plaatsen stilletjes verdwijnen als de API even niet bereikbaar is
    try:
        import urllib.request
        key=open(pad).read().strip().split('=')[-1].strip()   # bestand: STATS_KEY=<sleutel>
        req=urllib.request.Request(f"{BASE_URL}/api/stats/data?key={key}",headers={'User-Agent':'speeltuinjacht-gen_site'})
        d=json.load(urllib.request.urlopen(req,timeout=20))
        lijst=[a for a in d.get('_extra',{}).get('aanvragen',[]) if not a.get('verborgen')]
        json.dump([{'slug':a['slug'],'naam':a.get('naam',a['slug']),'n':a.get('n',0)} for a in lijst],open(cache,'w'),ensure_ascii=False)
        return lijst
    except Exception as e:
        oud=json.load(open(cache)) if os.path.exists(cache) else []
        print(f"[aanvragen] ophalen mislukt ({e}); gebruik de laatste bekende lijst ({len(oud)} plaatsen uit auto_plaatsen.json)")
        return oud

MAANDEN=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december']
def nieuws_bouwen(stats):
    """/nieuw/ + feed.xml. Handmatige regels uit nieuws.json; nieuwe plaatsen komen er vanzelf bij (datum van eerste bouw in nieuws_plaatsen.json)."""
    import datetime as _dt, html as _h
    pad=f"{SP}/nieuws_plaatsen.json"
    data=json.load(open(pad)) if os.path.exists(pad) else {}
    vandaag=_dt.date.today().isoformat(); nieuw=False
    for g,_ in stats:
        if g['slug'] not in data: data[g['slug']]=vandaag; nieuw=True
    if nieuw: json.dump(data,open(pad,'w'),ensure_ascii=False,indent=1)
    items=[dict(x) for x in json.load(open(f"{SP}/nieuws.json"))]
    aantal={g['slug']:(g['naam'],n) for g,n in stats}
    weken={}
    def wk(d): dd=_dt.date.fromisoformat(d); return dd-_dt.timedelta(days=dd.weekday())
    for x in items: weken.setdefault(wk(x['d']),{'items':[],'plaatsen':[]})['items'].append(x)
    for slug,d in data.items():
        if d and slug in aantal: weken.setdefault(wk(d),{'items':[],'plaatsen':[]})['plaatsen'].append((d,slug))
    def dag(d): dd=_dt.date.fromisoformat(d); return f"{dd.day} {MAANDEN[dd.month-1][:3]}"
    out=[]; rss=[]
    for ma in sorted(weken,reverse=True):
        w=weken[ma]; zo=ma+_dt.timedelta(days=6)
        titel=f"{ma.day} tot en met {zo.day} {MAANDEN[zo.month-1]}" if ma.month==zo.month else f"{ma.day} {MAANDEN[ma.month-1]} tot en met {zo.day} {MAANDEN[zo.month-1]}"
        rijen=[]
        for x in sorted(w['items'],key=lambda x:x['d'],reverse=True):
            rijen.append(f'<div class="item"><span class="lbl {"nieuw" if x["soort"]=="nieuw" else "verbeterd"}">{"Nieuw" if x["soort"]=="nieuw" else "Beter"}</span><b>{_h.escape(x["titel"])}<time datetime="{x["d"]}">{dag(x["d"])}</time></b><p>{_h.escape(x["tekst"])}</p></div>')
            rss.append((x['d'],x['titel'],x['tekst'],f"{BASE_URL}/nieuw/"))
        if w['plaatsen']:
            ps=sorted(w['plaatsen'],key=lambda t:(t[0],aantal[t[1]][0]),reverse=True)
            links=', '.join(f'<a href="/{s_}/">{_h.escape(aantal[s_][0])}</a> ({aantal[s_][1]})' for _,s_ in ps)
            k=len(ps); kop=f"{k} nieuwe plaats{'en' if k>1 else ''} op de kaart"
            rijen.append(f'<div class="item"><span class="lbl plaatsen">Plaatsen</span><b>{kop}</b><p>{links}</p></div>')
            rss.append((max(d for d,_ in ps),kop,', '.join(aantal[s_][0] for _,s_ in ps),f"{BASE_URL}/nieuw/"))
        out.append(f'<section class="week"><h2>{titel}<span>week {ma.isocalendar()[1]}</span></h2><div class="kaart">{"".join(rijen)}</div></section>')
    laatst=max(d for d,*_ in rss)
    ld=_dt.date.fromisoformat(laatst)
    os.makedirs(f"{SITE}/nieuw",exist_ok=True)
    o=aeo_blok(open(f"{SP}/nieuws_template.html").read()).replace('__BASE__',BASE_URL).replace('__LAATST__',f"{ld.day} {MAANDEN[ld.month-1]} {ld.year}").replace('__INHOUD__','\n'.join(out[:4])+(('\n<details class="ouder"><summary>Ouder nieuws</summary>\n'+'\n'.join(out[4:])+'\n</details>') if out[4:] else ''))   # 23 dec 2026: de pagina was op een telefoon 19.500 pixels hoog
    o=aeo_ld(o,'/nieuw/',laatst)   # hier is een echte datum bekend: die van het laatste bericht of de laatste nieuwe plaats
    open(f"{SITE}/nieuw/index.html",'w').write(huisstijl(og_standaard(voettekst(o),'/nieuw/'),'/nieuw/').replace('</head>',ANALYTICS+'\n</head>'))
    from email.utils import format_datetime as _fd
    feed=''.join(f"<item><title>{_h.escape(t)}</title><link>{u}</link><guid isPermaLink=\"false\">sj-{d}-{__import__('hashlib').md5(t.encode()).hexdigest()[:8]}</guid><pubDate>{_fd(_dt.datetime.fromisoformat(d+'T09:00:00+02:00'))}</pubDate><description>{_h.escape(b)}</description></item>" for d,t,b,u in sorted(rss,reverse=True)[:40])
    open(f"{SITE}/nieuw/feed.xml",'w').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Speeltuinjacht: wat is er nieuw</title><link>{BASE_URL}/nieuw/</link><description>Nieuwe functies, verbeteringen en plaatsen op Speeltuinjacht</description><language>nl</language>{feed}</channel></rss>\n')
    print(f"[nieuw] {len(out)} weken, {len(rss)} regels, laatst {laatst}")

# Lettertypes zelf hosten (25 nov 2026, advies Fable punt 6): geen verbinding met Google meer bij het openen van een pagina.
# Na de bouw gaan in elke pagina de links naar fonts.googleapis.com en fonts.gstatic.com eruit; daarvoor in de plaats
# de @font-face-regels uit lib/fonts/fonts.css (inline, dus geen extra verzoek) en een preload van de twee latin-bestanden.
EIGEN_LETTERS = os.environ.get('EIGEN_LETTERS','1') == '1'
_GF_LINK = _re.compile(r'<link rel="preconnect" href="https://fonts\.(?:googleapis|gstatic)\.com"(?: crossorigin)?>\s*|<link rel="stylesheet" href="https://fonts\.googleapis\.com/css2\?[^"]*">')
def eigen_letters():
    if not EIGEN_LETTERS: return
    css=open(f"{SP}/lib/fonts/fonts.css").read().strip().replace('\n','')
    kop=('<link rel="preload" href="/lib/fonts/nunito-latin.woff2" as="font" type="font/woff2" crossorigin>'
         '<link rel="preload" href="/lib/fonts/fredoka-latin.woff2" as="font" type="font/woff2" crossorigin>'
         '<style>'+css+'</style>')
    n=0
    for map_,_,bestanden in os.walk(SITE):
        for f in bestanden:
            if not f.endswith('.html'): continue
            pad=os.path.join(map_,f); h=open(pad).read()
            if 'fonts.googleapis.com' not in h: continue
            eerst=[True]
            def vervang(m):
                if 'stylesheet' in m.group(0) and eerst[0]: eerst[0]=False; return kop
                return ''
            h2=_GF_LINK.sub(vervang,h)
            assert 'fonts.googleapis.com' not in h2 and 'fonts.gstatic.com' not in h2, f'Google Fonts blijft staan in {pad}'
            open(pad,'w').write(h2); n+=1
    print(f"[letters] {n} pagina's op eigen lettertypes")

# Voor scholen en buurtsportcoaches (26 nov 2026, advies Fable spoor C): /scholen/ met per plaats een nieuwsbriefbericht,
# een QR-code en een verzamelkaart per wijk (/scholen/kaart/). De QR-codes maakt de bouw (python-pakket qrcode), de rest
# gebeurt in de browser met plaatsen.json en <plaats>/data.json. Links en QR dragen ?bron=school (telling 'school').
SCHOLEN = os.environ.get('SCHOLEN','1') == '1'
def scholen_bouwen(plaatsen):
    import qrcode, qrcode.image.svg, shutil
    if os.path.isdir(f"{SITE}/scholen"): shutil.rmtree(f"{SITE}/scholen")
    os.makedirs(f"{SITE}/scholen/qr"); os.makedirs(f"{SITE}/scholen/kaart")
    for p in plaatsen:
        if not p.get('n'): continue
        qr=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,border=2,image_factory=qrcode.image.svg.SvgPathFillImage)
        qr.add_data(f"{BASE_URL}/{p['slug']}/?bron=school"); qr.make(fit=True)
        qr.make_image().save(f"{SITE}/scholen/qr/{p['slug']}.svg")
    o=aeo_ld(open(f"{SP}/scholen_template.html").read().replace('__BASE__',BASE_URL),'/scholen/')
    open(f"{SITE}/scholen/index.html",'w').write(huisstijl(og_standaard(voettekst(o),'/scholen/'),'/scholen/').replace('</head>',ANALYTICS+'\n</head>'))
    open(f"{SITE}/scholen/kaart/index.html",'w').write(open(f"{SP}/verzamelkaart_template.html").read())
    # stand van een jacht met groepscode (26 nov 2026): /scholen/jacht/?c=CODE, noindex
    os.makedirs(f"{SITE}/scholen/jacht"); open(f"{SITE}/scholen/jacht/index.html",'w').write(huisstijl(voettekst(open(f"{SP}/jacht_template.html").read()),'/scholen/'))
    print(f"[scholen] pagina, verzamelkaart en {sum(1 for p in plaatsen if p.get('n'))} QR-codes")

# Soorten plekken naast speeltuinen, in de volgorde waarin de gemeenteteksten ze noemen (22 dec 2026). Eén bron voor
# /gemeente/materiaal/ en de poster; de codes zijn het veld t uit data.json.
SOORT_TEKST={'tv':'trapveldjes','bb':'basketbalveldjes','sk':'skatebanen','pt':'pumptracks','tt':'tafeltennistafels','w':'waterspeelplekken','zw':'zwemplekken','di':'plekken met dieren','jb':'jeu-de-boulesbanen','fi':'buitenfitness','fc':'fietscrossbanen','kl':'klimplekken'}

# Landelijke kaart per soort (22 dec 2026, feedback van een gebruiker): /kaart/ met alle soorten en /kaart/<soort>/ met één soort.
# De gewone kaarten gaan per woonplaats; wie basketbalveldjes zoekt, wil juist over de grens van zijn woonplaats kijken.
# code: (adres, knop, enkelvoud, meervoud, icoon in iconen/tw, filtersleutel in template_v2.html)
LANDKAART = os.environ.get('LANDKAART','1') == '1'
LANDSOORTEN = {
    'sp':('speeltuinen','Speeltuin','speeltuin','speeltuinen','speeltuin',''),   # de gewone speeltuin; op de plaatskaart de basis en dus geen filter
    'bb':('basketbal','Basketbal','basketbalveldje','basketbalveldjes','1f3c0','__bask'),
    'tv':('voetbal','Voetbal','trapveldje','trapveldjes','26bd','__trap'),
    'sk':('skatebanen','Skaten','skatebaan','skatebanen','1f6f9','__skate'),
    'tt':('tafeltennis','Tafeltennis','tafeltennistafel','tafeltennistafels','1f3d3','__tafel'),
    'pt':('pumptracks','Pumptrack','pumptrack','pumptracks','1f6f4','__pump'),
    'fc':('fietscross','Fietscross','fietscrossbaan','fietscrossbanen','fietscross','__cross'),
    'kl':('klimmen','Klimmen','klimplek','klimplekken','klimmen','__klim'),
    'w':('waterpret','Waterpret','waterpretplek','waterpretplekken','1f4a7','__water'),
    'bos':('speelbossen','Speelbos','speelbos','speelbossen','1f333','__bos'),
    'di':('dieren','Dieren','dierenplek','dierenplekken','1f410','__dier'),
    'zw':('zwemplekken','Zwemmen','zwemplek','zwemplekken','1f4a6','__zwem'),
    'fi':('buitenfitness','Buitenfitness','buitenfitnessplek','buitenfitnessplekken','1f3cb','__fitness'),
    'jb':('jeu-de-boules','Jeu de boules','jeu-de-boulesbaan','jeu-de-boulesbanen','jeu-de-boules','__boules'),
}
# beginstand voor de knoppen op de startpagina: zo vaak vinkten gezinnen een plek van deze soort af (stand 22 dec 2026).
# Daar komen de getelde keuzes van de laatste 90 dagen bij (/api/soortkeuze); de startpagina zet de meest gekozen vier vooraan.
SOORT_BEGIN = {'di':24,'tv':20,'bb':13,'zw':11,'bos':7,'sk':6,'pt':1,'w':1}
def _weg_bevestigd(slugs):
    """{slug: ids} die twee ouders als weg of niet openbaar bevestigden. De plaatskaart haalt dit in de browser op; hier bij de bouw."""
    import urllib.request, concurrent.futures as _cf
    def een(slug):
        try:
            req=urllib.request.Request(f"{BASE_URL}/api/{slug}/weg",headers={'User-Agent':'speeltuinjacht-gen_site'})
            return slug,{int(w['id']) for w in json.load(urllib.request.urlopen(req,timeout=15)) if w.get('st')=='ok'}
        except Exception as e: return slug,e
    uit={}; mis=[]
    with _cf.ThreadPoolExecutor(8) as ex:
        for slug,x in ex.map(een,slugs):
            if isinstance(x,Exception): mis.append(slug)
            else: uit[slug]=x
    if mis: print(f"[landkaart] LET OP: weg-meldingen niet opgehaald voor {len(mis)} plaatsen: {', '.join(mis[:8])}")
    return uit
def landkaart_verzamelen(plaatsen):
    """{code: [(lat, lon, naam, slug, plaatsnaam, id)]} uit de gebouwde data.json per plaats, plus plekken in woonplaatsen zonder eigen kaart."""
    alle=json.load(open(f"{SP}/nl/nl_extra.json"))
    for f in ('extra_gemeente','extra_fietscross_klimmen'):
        pad=f"{SP}/nl/{f}.json"
        if os.path.exists(pad): alle+=json.load(open(pad))
    sl=lambda t,la,lo:(t,round(la,5),round(lo,5))
    wp={sl(w.get('t','w'),w['lat'],w['lon']):w.get('wp') or '' for w in alle}
    weg=_weg_bevestigd([p['slug'] for p in plaatsen if p.get('live')])
    gevonden={}; verborgen=set()
    soortvan={(slug,v['nr']):v.get('k') for slug,lijst in (_VCACHE or {}).items() for v in lijst}
    for pl in plaatsen:
        for p in json.load(open(f"{SITE}/{pl['slug']}/data.json"))['speeltuinen']:
            t=p.get('t') or ('bos' if p.get('b') else 'sp')
            if t not in LANDSOORTEN or (p.get('nieuw') and soortvan.get((pl['slug'],p['id']))): continue   # voorstel met een eigen soort: zie hieronder
            k=sl(t,p['lat'],p['lon'])
            if p['id'] in weg.get(pl['slug'],()): verborgen.add(k); continue
            # staat een plek op twee plaatskaarten, dan wint de woonplaats waar hij echt ligt
            if k in gevonden and wp.get(k) not in (pl['naam'],pl.get('a')): continue
            gevonden[k]=(k[1],k[2],p.get('nm') or p.get('n') or p['s'],pl['slug'],pl['naam'],p['id'])
    # goedgekeurde voorstellen met een soort (de plaatskaart kent de soort pas in de browser)
    namen={p['slug']:p['naam'] for p in plaatsen}
    for slug,lijst in (_VCACHE or {}).items():
        for v in lijst:
            if v.get('k') in LANDSOORTEN and slug in namen and v['nr'] not in weg.get(slug,()):
                k=sl(v['k'],v['lat'],v['lon']); gevonden.setdefault(k,(k[1],k[2],v['s'],slug,namen[slug],v['nr']))
    los=0
    # speeltuinen in woonplaatsen die te klein zijn voor een eigen kaart; dicht bij een speeltuin die er al staat is het dezelfde
    cel=lambda la,lo:(round(la*2000),round(lo*1200))
    bezet={cel(k[1],k[2]) for k in list(gevonden)+list(verborgen) if k[0] in ('sp','bos')}
    klein={(k['naam'],k['gemeente']) for k in KLEIN}
    for x in json.load(open(f"{SP}/nl/nl_speeltuinen.json")) if klein else []:
        if (x['woonplaats'],x['gemeente']) not in klein: continue
        c=cel(x['lat'],x['lon'])
        if any((c[0]+a,c[1]+b) in bezet for a in (-1,0,1) for b in (-1,0,1)): continue
        k=sl('bos' if is_bos(x) else 'sp',x['lat'],x['lon'])
        gevonden[k]=(k[1],k[2],weergavenaam({'s':x['street'] or 'Onbekende straat','nm':(x['tags'].get('name') or '')[:50] or None}),'',x['woonplaats'],0); los+=1
    for w in alle:
        k=sl(w.get('t','w'),w['lat'],w['lon'])
        if k[0]=='bos' or k[0] not in LANDSOORTEN or k in gevonden or k in verborgen: continue   # speelbossen staan al als speeltuin op de plaatskaart
        gevonden[k]=(k[1],k[2],w['naam'],'',w.get('wp') or '',0); los+=1
    uit={t:[] for t in LANDSOORTEN}
    for k in sorted(gevonden): uit[k[0]].append(gevonden[k])
    print(f"[landkaart] {sum(map(len,uit.values()))} plekken ({los} zonder eigen plaatskaart, {len(verborgen)} weggelaten na melding): "+', '.join(f"{LANDSOORTEN[t][0]} {len(l)}" for t,l in uit.items()))
    return uit
def landkaart_bouwen(plaatsen):
    import hashlib, shutil, glob, html as _h, collections as _co
    per=landkaart_verzamelen(plaatsen); nl=lambda n:f"{n:,}".replace(',','.')
    for f in glob.glob(f"{SITE}/lib/soort-*.json"): os.remove(f)
    if os.path.isdir(f"{SITE}/kaart"): shutil.rmtree(f"{SITE}/kaart")
    os.makedirs(f"{SITE}/lib",exist_ok=True)
    cfg={}
    for t,l in per.items():
        idx={}; rijen=[]
        for la,lo,naam,slug,pn,i in l: rijen.append([la,lo,naam,idx.setdefault((slug,pn),len(idx)),i])
        inhoud=json.dumps({'pl':[list(x) for x in idx],'p':rijen},ensure_ascii=False,separators=(',',':'))
        pad=f"/lib/soort-{t}.{hashlib.sha1(inhoud.encode()).hexdigest()[:10]}.json"
        open(f"{SITE}{pad}",'w').write(inhoud)
        cfg[t]={'data':pad,'icoon':LANDSOORTEN[t][4],'een':LANDSOORTEN[t][2]}
    tmpl=kaartbasis(open(f"{SP}/landkaart_template.html").read()); urls=[]
    ams=os.path.exists(f"{SP}/nl/extra_gemeente.json")
    for t in [None]+list(LANDSOORTEN):
        lijst=per[t] if t else [x for l in per.values() for x in l]
        n=nl(len(lijst))
        if t: adres,_,een,meer,_,sleutel=LANDSOORTEN[t]; pad=f"/kaart/{adres}/"; kop=f"{meer[0].upper()+meer[1:]} in Nederland"
        else: een,meer,sleutel,pad,kop='plek','plekken','','/kaart/','Speel- en sportplekken in Nederland'
        titel=f"{kop}: {n} op de kaart"
        intro=(f"{n} {meer} in heel Nederland op één kaart. Zoek bij jou in de buurt of in een andere woonplaats." if t
               else f"{n} plekken in heel Nederland, van speeltuin tot skatebaan. Kies een soort en zie waar je terechtkunt.")
        beschrijving=intro+' Met fietsroute. Gratis en zonder account.'
        hier=' aria-current="page"'
        chips=''.join(f'<a href="{u}"{hier if c==t else ""} data-k="{c if c else str()}">{i}{_h.escape(k)}</a>' for c,u,i,k in
            [(None,'/kaart/','','Alles')]+[(c,f"/kaart/{v[0]}/",f'<img src="/iconen/tw/{v[4]}.svg" width="16" height="16" alt="">',v[1]) for c,v in LANDSOORTEN.items()])
        top=_co.Counter((x[3],x[4]) for x in lijst if x[3]).most_common(30)
        plaatsblok=f'<section class="breed"><h2>Woonplaatsen met de meeste {meer}</h2><ul class="plaatsen">'+''.join(f'<li><a href="/{s}/{"?wijk="+sleutel if sleutel else ""}">{_h.escape(pn)}</a><span>{c}</span></li>' for (s,pn),c in top)+'</ul></section>'
        kruimels=[{"@type":"ListItem","position":1,"name":"Speeltuinjacht","item":f"{BASE_URL}/"},{"@type":"ListItem","position":2,"name":"Heel Nederland","item":f"{BASE_URL}/kaart/"}]
        if t: kruimels.append({"@type":"ListItem","position":3,"name":kop,"item":BASE_URL+pad})
        ld={"@context":"https://schema.org","@type":"CollectionPage","name":kop,"url":BASE_URL+pad,"description":beschrijving,"inLanguage":"nl","isPartOf":{"@id":f"{BASE_URL}/#site"},"breadcrumb":{"@type":"BreadcrumbList","itemListElement":kruimels}}
        o=tmpl
        for a,b in {'__TITEL__':titel,'__BESCHRIJVING__':beschrijving,'__URL__':BASE_URL+pad,'__LD__':json.dumps(ld,ensure_ascii=False),'__KOP__':kop,'__INTRO__':intro,
                    '__CHIPS__':chips,'__PLAATSEN__':plaatsblok,'__BRON__':EXTRABRON.replace(' · sportplekken ©',', in Amsterdam ook uit de open data van ©') if ams and t in (None,'bb','tv') else '',
                    '__CFG__':json.dumps({'soorten':{t:cfg[t]} if t else cfg,'een':een,'meer':meer},ensure_ascii=False,separators=(',',':'))}.items(): o=o.replace(a,b)
        os.makedirs(f"{SITE}{pad}",exist_ok=True)
        open(f"{SITE}{pad}index.html",'w').write(huisstijl(og_standaard(voettekst(o),pad),'/kaart/').replace('</head>',ANALYTICS+'\n</head>',1))
        urls.append(BASE_URL+pad)
    return urls

def materiaal_bouwen(plaatsen, groepen):
    """Materiaal voor gemeenten (11 dec 2026): /gemeente/materiaal/ met teksten per gemeente, logo's en een zip.
    /gemeenten.json: per gemeente het aantal speelplekken (ook kleine woonplaatsen zonder eigen kaart) en de plaatsen met een kaart."""
    import shutil, zipfile, io
    gem={}
    for p in plaatsen:
        g=p.get('gemeente') or (groepen.get(p['slug']) or {}).get('gemeente') or {'nijeveen':'Meppel','veeningen':'De Wolden'}.get(p['slug'])   # handmatige plaatsen staan niet in de landelijke groepen
        if not g or not p.get('n'): continue
        x=gem.setdefault(g,{'n':0,'plaatsen':[]}); x['n']+=p['n']
        t={q['t'] for q in json.load(open(f"{SITE}/{p['slug']}/data.json"))['speeltuinen'] if q.get('t')}
        x['plaatsen'].append({'slug':p['slug'],'naam':p['naam'],'n':p['n'],'s':[k for k in SOORT_TEKST if k in t]})
    for k in KLEIN:
        if k['gemeente'] in gem: gem[k['gemeente']]['n']+=k['n']
    for g,x in gem.items():
        x['plaatsen'].sort(key=lambda p:-p['n'])
        x['hoofd']=next((p['slug'] for p in x['plaatsen'] if p['naam']==g),x['plaatsen'][0]['slug'])
    json.dump(dict(sorted(gem.items())),open(f"{SITE}/gemeenten.json",'w'),ensure_ascii=False,separators=(',',':'))
    # QR-codes met ?bron=gemeente (die van /scholen/ tellen als school)
    import qrcode, qrcode.image.svg
    if os.path.isdir(f"{SITE}/gemeente/qr"): shutil.rmtree(f"{SITE}/gemeente/qr")
    os.makedirs(f"{SITE}/gemeente/qr")
    for x in gem.values():
        for p in x['plaatsen']:
            qr=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,border=2,image_factory=qrcode.image.svg.SvgPathFillImage)
            qr.add_data(f"{BASE_URL}/{p['slug']}/?bron=gemeente"); qr.make(fit=True)
            qr.make_image().save(f"{SITE}/gemeente/qr/{p['slug']}.svg")
    # logo's naast de banner in /pers/logo/, en alles in één zip met een leesmij
    os.makedirs(f"{SITE}/pers/logo",exist_ok=True)
    logos=['wordmark.svg','wordmark-1622.png','wordmark-transparant.svg','wordmark-transparant-1622.png','wordmark-wit.svg','wordmark-wit-1622.png','merk.svg','merk-1024.png','merk-transparant.svg','merk-transparant-1024.png']
    for f in logos: shutil.copy(f"{SP}/logo/{f}",f"{SITE}/pers/logo/{f}")
    leesmij=("Speeltuinjacht: materiaal voor gemeenten\n========================================\n\n"
        "Vrij te gebruiken, in te korten en aan te passen. Een link naar https://speeltuinjacht.nl stellen we op prijs.\n"
        f"Teksten, poster en QR-codes voor uw gemeente: {BASE_URL}/gemeente/materiaal/\n\n"
        "Alternatieve teksten\n--------------------\n"
        "logo/* en beeldmerk/*: Speeltuinjacht\n"
        "speeltuinjacht-banner-1584x396.png: Speeltuinjacht. Welke speeltuin ontdekken jullie vandaag? Ruim 28.000 speelplekken in heel Nederland. Gratis, zonder account. speeltuinjacht.nl\n"
        "scherm-kaart.jpg: Telefoonscherm van Speeltuinjacht met een kaart van Meppel en 112 speeltuinen\n"
        "scherm-speeltuin.jpg: Telefoonscherm van Speeltuinjacht met de gegevens van één speeltuin\n\n"
        "Logo\n----\n"
        "wordmark: op wit of licht. wordmark-transparant: zonder vlak. wordmark-wit: witte letters op nachtblauw, voor een donkere achtergrond.\n"
        "merk: alleen de pin, voor kleine plekken en profielfoto's.\n"
        "Kleuren: oranje #E4572E, nachtblauw #13304A, wit #FFFFFF.\n"
        "Niet uitrekken, niet van kleur veranderen, het gezichtje niet weglaten. Vrije ruimte rondom: minstens de helft van de hoogte van de pin.\n\n"
        "Kaartgegevens: (c) OpenStreetMap-bijdragers.\nVragen of ander beeld: hallo@speeltuinjacht.nl\n")
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('LEESMIJ.txt',leesmij)
        for f in logos: z.write(f"{SP}/logo/{f}",f"{'beeldmerk' if f.startswith('merk') else 'logo'}/speeltuinjacht-{f}")
        z.write(f"{SP}/pers/speeltuinjacht-banner-1584x396.png",'speeltuinjacht-banner-1584x396.png')
        for f in ('scherm-kaart.jpg','scherm-speeltuin.jpg'): z.write(f"{SP}/iconen/{f}",f"schermafbeeldingen/speeltuinjacht-{f}")
    open(f"{SITE}/pers/speeltuinjacht-materiaal.zip",'wb').write(buf.getvalue())
    os.makedirs(f"{SITE}/gemeente/materiaal",exist_ok=True)
    soorten=("const SOORT="+json.dumps(SOORT_TEKST,ensure_ascii=False)+";\n"
        "const opsom=l=>l.length<2?l.join(''):l.slice(0,-1).join(', ')+' en '+l[l.length-1];\n"
        "const soortTekst=(s,max)=>opsom((s||[]).slice(0,max).map(k=>SOORT[k]));")
    os.makedirs(f"{SITE}/gemeente/materiaal/poster",exist_ok=True)
    open(f"{SITE}/gemeente/materiaal/poster/index.html",'w').write(open(f"{SP}/poster_template.html").read().replace('/*SOORTEN*/',soorten))
    o=aeo_ld(open(f"{SP}/materiaal_template.html").read().replace('/*SOORTEN*/',soorten).replace('__BASE__',BASE_URL).replace('__ZIPKB__',str(round(len(buf.getvalue())/1024))),'/gemeente/materiaal/')
    open(f"{SITE}/gemeente/materiaal/index.html",'w').write(huisstijl(og_standaard(gemeente_tabs(voettekst(o),'/gemeente/materiaal/'),'/gemeente/materiaal/'),'/gemeente/').replace('</head>',ANALYTICS+'\n</head>'))
    print(f"[materiaal] {len(gem)} gemeenten, zip {round(len(buf.getvalue())/1024)} kB")

def main():
    os.makedirs(SITE,exist_ok=True)
    import glob as _gl
    for f in _gl.glob(f"{SITE}/lib/spel.*"): os.remove(f)   # oude spelcode niet blijven publiceren
    tmpl=open(f"{SP}/template_v2.html" if V2 else f"{SP}/template.html").read()
    if NIEUWS: tmpl=tmpl.replace('<a href="/steun/">steun het project</a> · <a href="/privacy/">privacy</a></span></footer>','<a href="/steun/">steun het project</a> · <a href="/nieuw/">wat is er nieuw</a> · <a href="/privacy/">privacy</a></span></footer>')
    stats=[]
    groepen=nl_groepen()
    gemeentes=list(GEMEENTES)
    bekend={g['slug'] for g in gemeentes}
    for a in aanvragen_ophalen():
        if a['slug'] in bekend or a['slug'] not in groepen: continue
        gemeentes.append(groepen[a['slug']]); bekend.add(a['slug'])
        print(f"[auto] {a['naam']} ({a['slug']}) als plaats meegenomen: {a.get('n',0)}x geopend")
    if not PROTO:
        import shutil as _sh
        for ps in PROTO_PLAATSEN:
            if os.path.isdir(f"{SITE}/{ps}"): _sh.rmtree(f"{SITE}/{ps}")   # proefplaats niet mee naar de live site
    # plaatsen in de buurt: eerst van alle plaatsen die gebouwd worden het middelpunt en aantal bepalen
    def _mp_n(g):
        d=g['_data'] if '_data' in g else json.load(open(f"{SP}/{g['data']}"))
        ps=d['playgrounds']
        if not ps: return None,None,0
        return round(sum(p['lat'] for p in ps)/len(ps),3),round(sum(p['lon'] for p in ps)/len(ps),3),len(ps)
    punten=[]; _gezien=set()
    for g in gemeentes:
        if (g['slug'] in PROTO_PLAATSEN and not PROTO) or (g.get('data') and not os.path.exists(f"{SP}/{g['data']}")): continue
        la,lo,n0=_mp_n(g); punten.append((g['slug'],roepnaam(g),la,lo,n0)); _gezien.add(g['slug'])
    if ALLE_PLAATSEN:
        for slug,g0 in groepen.items():
            if slug in _gezien: continue
            la,lo,n0=_mp_n(g0); punten.append((slug,roepnaam(g0),la,lo,n0))
    BUURT.clear(); BUURT.update(buurt_bepalen(punten))
    for g in gemeentes:
        if g['slug'] in PROTO_PLAATSEN and not PROTO: continue
        if g.get('data') and not os.path.exists(f"{SP}/{g['data']}"):
            print(f"[{g['slug']}] geen data, overslaan"); continue
        n=build_page(g,tmpl)
        stats.append((g,n))
        print(f"[{g['slug']}] {n} speeltuinen")
    # verborgen pagina's voor alle andere woonplaatsen (niet in de lijst, wel te openen via het zoekveld)
    def middelpunt(g):
        d=g['_data'] if '_data' in g else json.load(open(f"{SP}/{g['data']}"))
        ps=d['playgrounds']
        return (round(sum(p['lat'] for p in ps)/len(ps),3),round(sum(p['lon'] for p in ps)/len(ps),3)) if ps else (None,None)
    plaatsen=[]
    for g,n in stats:
        la,lo=middelpunt(g); plaatsen.append({'slug':g['slug'],'naam':roepnaam(g),'n':n,'live':True,'lat':la,'lon':lo,**({'a':g['naam']} if roepnaam(g)!=g['naam'] else {})})
    if ALLE_PLAATSEN and groepen:
        bestaand={g['slug'] for g,_ in stats}
        nverb=0
        for slug,g0 in groepen.items():
            if slug in bestaand: continue
            g=dict(g0); g['verborgen']=True
            n=build_page(g,tmpl); nverb+=1
            la,lo=middelpunt(g)
            plaatsen.append({'slug':slug,'naam':roepnaam(g),'gemeente':g['gemeente'],'n':n,'live':False,'lat':la,'lon':lo,**({'a':g['naam']} if roepnaam(g)!=g['naam'] else {})})
        print(f"[verborgen] {nverb} extra woonplaatsen gebouwd (>= {MIN_SPEELTUINEN} speeltuinen)")
    json.dump(plaatsen,open(f"{SITE}/plaatsen.json",'w'),ensure_ascii=False,separators=(',',':'))
    # kleine woonplaatsen (25 nov 2026, advies Fable punt 7): alleen geladen als een getypte plaats niet in plaatsen.json staat
    json.dump(KLEIN,open(f"{SITE}/kleine-plaatsen.json",'w'),ensure_ascii=False,separators=(',',':'))
    # landing
    landing=aeo_blok(open(f"{SP}/landing_template_v2.html" if V2 else f"{SP}/landing_template.html").read())
    kaarten="".join(
        f'<a class="gcard" href="{g["slug"]}/"><b>{roepnaam(g)}</b>'
        f'<span>{n} speelplekken</span><i>Start de jacht ›</i></a>'
        for g,n in stats)
    tot=sum(n for _,n in stats)
    if V2:
        # alle klaarstaande plaatsen werken hetzelfde; aantallen op de startpagina gaan over wat een bezoeker echt kan openen
        alle_n=sum(p['n'] for p in plaatsen)
        links=' · '.join(f'<a href="{g["slug"]}/">{roepnaam(g)}</a>' for g,_ in sorted(stats,key=lambda x:roepnaam(x[0])))
        # AEO (14 dec 2026): dezelfde links als lijst in een nav. De scan vond 248 van de 249 interne links van de startpagina in één alinea van 276 woorden
        links_lijst=''.join(f'<li><a href="{g["slug"]}/">{roepnaam(g)}</a></li>' for g,_ in sorted(stats,key=lambda x:roepnaam(x[0])))
        landing=landing.replace('__KIESKAART__',aeo_blok(kaartbasis(open(f"{SP}/kies_kaart_v2.html").read())).replace('__LINKS__',links).replace('__LINKS_LIJST__',links_lijst))
        landing=landing.replace('__NPLAATSEN__',f"{len(plaatsen):,}".replace(',','.')).replace('__NSPEELTUINEN__',f"{alle_n:,}".replace(',','.'))
        landing=landing.replace('</head>','<link rel="stylesheet" href="/lib/leaflet.css?v=1.9.4">\n<script src="/lib/leaflet.js?v=1.9.4"></script>\n</head>',1)
    elif LANDING_KAART and os.path.exists(f"{SP}/kies_kaart.html"):
        a=landing.index('<section>\n  <h2>Kies je plaats</h2>'); b=landing.index('</section>',a)+len('</section>')
        links=' · '.join(f'<a href="{g["slug"]}/">{g["naam"]}</a>' for g,_ in stats)
        landing=landing[:a]+open(f"{SP}/kies_kaart.html").read().replace('__LINKS__',links)+landing[b:]
        # het onderste aanvraagblok is dubbel met zoekveld en kaart; alleen de plaatsenlijst blijft nodig
        a=landing.index('<section id="aanvragen">'); b=landing.index('</section>',a)+len('</section>')
        landing=landing[:a]+'<datalist id="plaatsenLijst"></datalist>'+landing[b:]
        landing=landing.replace('</head>','<link rel="stylesheet" href="/lib/leaflet.css?v=1.9.4">\n<script src="/lib/leaflet.js?v=1.9.4"></script>\n</head>',1)
    # knoppen naar de landelijke kaart per soort, onder het zoekveld (22 dec 2026)
    volg=sorted(LANDSOORTEN,key=lambda k:-SOORT_BEGIN.get(k,0))   # sorted is stabiel: gelijke stand houdt de volgorde van LANDSOORTEN
    landing=landing.replace('__SOORTEN__',''.join(f'<a href="/kaart/{LANDSOORTEN[k][0]}/" data-k="{k}" data-n="{SOORT_BEGIN.get(k,0)}"{" hidden" if i>=4 else ""}><img src="/iconen/tw/{LANDSOORTEN[k][4]}.svg" width="16" height="16" alt="">{LANDSOORTEN[k][1]}</a>' for i,k in enumerate(volg))+'<a href="/kaart/">Alle soorten ›</a>')
    landing=blok(landing,'LANDKAART',LANDKAART)
    landing=landing.replace('__GEMEENTE_CTA__',open(f"{SP}/gemeente_cta.html").read() if GEMEENTE_CTA else '')
    meppel_n=next((n for g,n in stats if g['slug']=='meppel'),95)   # aantal speeltuinen van Meppel in het verhaal op de startpagina en /over/
    if OG:
        og_beeld(None, None, f"{SITE}/og/home.png")
        landing=landing.replace('__OGBEELD__', f'\n<meta property="og:image" content="{BASE_URL}/og/home.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">').replace('name="twitter:card" content="summary"','name="twitter:card" content="summary_large_image"')
    else:
        landing=landing.replace('__OGBEELD__','')
    landing=landing.replace('__KAARTEN__',kaarten).replace('__TOTAAL__',str(tot)).replace('__NGEM__',str(len(stats))).replace('__MEPPEL__',str(meppel_n))
    if not NIEUWS: landing=_re.sub(r'\s*<li id="vNieuw">.*?</li>','',landing)
    open(f"{SITE}/index.html",'w').write(huisstijl(voettekst(vragen_vouw(aeo_ld(landing,'/')))))
    land_urls=landkaart_bouwen(plaatsen) if LANDKAART else []
    # sitemap + robots
    urls=[f"{BASE_URL}/"]+[f"{BASE_URL}/{g['slug']}/" for g,_ in stats]
    if SITEMAP_ALLE: urls+=[f"{BASE_URL}/{p['slug']}/" for p in plaatsen if not p.get('live')]
    # vaste pagina's horen in dezelfde lijst, zodat het logaantal gelijk is aan wat er echt in sitemap.xml staat
    # (19 sep 2026: de log zei 848 terwijl de sitemap 852 urls had, omdat over/steun/privacy/nieuw niet werden meegeteld)
    urls+=[f"{BASE_URL}/over/",f"{BASE_URL}/steun/",f"{BASE_URL}/privacy/",f"{BASE_URL}/gemeente/",f"{BASE_URL}/gemeente/materiaal/"]+([f"{BASE_URL}/scholen/"] if SCHOLEN else [])+([f"{BASE_URL}/nieuw/"] if NIEUWS else [])+([f"{BASE_URL}/ontdek/"] if ONTDEK_LIVE else [])
    urls+=land_urls
    # eigen adres per speeltuin (25 nov 2026, advies Fable spoor A): alleen de speeltuinen van geopende plaatsen, in een eigen sitemap
    # AEO (14 dec 2026): met <lastmod> uit LASTMOD (alleen waar een datum bekend is). De vaste pagina's worden pas verderop
    # gebouwd, daarom schrijft main() de sitemaps aan het eind; zonder AEO is de inhoud gelijk aan voorheen.
    def _sm_regel(u): return f"  <url><loc>{u}</loc>"+(f"<lastmod>{LASTMOD[u]}</lastmod>" if AEO and u in LASTMOD else '')+"</url>\n"
    def sitemaps_schrijven():
        sp_urls=[]
        if SPEELTUIN_ADRES:
            for g_,_ in stats:
                d_=json.load(open(f"{SITE}/{g_['slug']}/data.json"))
                datum={nr:dd for dd,nrs in ((d_.get('gw') or {}).get('s') or {}).items() for nr in nrs}
                for p in d_['speeltuinen']:
                    sp_urls.append(f"{BASE_URL}/speeltuin/{g_['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/")
                    if p['id'] in datum: LASTMOD[sp_urls[-1]]=datum[p['id']]
            open(f"{SITE}/sitemap-speeltuinen.xml",'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(_sm_regel(u) for u in sp_urls)+'</urlset>\n')
            print(f"[speeltuin] {len(sp_urls)} eigen adressen in sitemap-speeltuinen.xml")
        sm='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        sm+="".join(_sm_regel(u) for u in urls)+'</urlset>\n'
        open(f"{SITE}/sitemap.xml",'w').write(sm)
        if AEO: print(f"[aeo] lastmod bij {sum(1 for u in urls+sp_urls if u in LASTMOD)} van de {len(urls)+len(sp_urls)} adressen in de sitemaps")
    # roepnamen als adres (25 nov 2026): /den-haag/ -> /s-gravenhage/ enz., permanent
    open(f"{SITE}/_redirects",'w').write(''.join(f"/{a} /{b}/ 301\n/{a}/* /{b}/:splat 301\n" for a,b in REDIRECTS.items()))
    # www -> apex: NIET via _redirects (Pages negeert host-regels, getest 11 sep 2026); Mario zet een Redirect Rule in het Cloudflare-dashboard van de zone
    open(f"{SITE}/robots.txt",'w').write(f"User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /stats/\n\nSitemap: {BASE_URL}/sitemap.xml\n"+(f"Sitemap: {BASE_URL}/sitemap-speeltuinen.xml\n" if SPEELTUIN_ADRES else ''))
    # llms.txt (4 dec 2026): korte uitleg voor AI-assistenten en -zoekmachines (llmstxt.org), met dezelfde aantallen als /over/
    _nl=lambda x:f"{x:,}".replace(',','.')
    _top=sorted(stats,key=lambda t:-t[1])[:20]
    open(f"{SITE}/llms.txt",'w').write(
        "# Speeltuinjacht\n\n"
        f"> Speeltuinjacht.nl zet de speeltuinen en andere speelplekken van een Nederlandse woonplaats op één kaart. Kinderen vinken af waar ze gespeeld hebben en verzamelen zo hun woonplaats. Gratis, zonder account en zonder reclame. {_nl(sum(p['n'] for p in plaatsen))} speelplekken in {_nl(len(plaatsen))} woonplaatsen, uit OpenStreetMap en aangevuld door ouders.\n\n"
        "- Ouders kunnen per speeltuin een foto, een tip of opmerking en een geschikte leeftijd achterlaten, en melden wat kapot is, weg is of op de kaart ontbreekt. Kinderen geven een oordeel met een gezichtje.\n"
        "- Bij elke speeltuin staat een fietsroute en staan de speeltuinen in de buurt.\n"
        "- Gemeenten kunnen een rapport aanvragen met anonieme tellingen; scholen en buurtsportcoaches kunnen een speeltuinjacht voor een groep maken.\n"
        "- Begonnen op 29 augustus 2026 in Meppel, door een vader uit Meppel. Non-profit. De broncode is open source (AGPL-3.0).\n"
        "- Contact: hallo@speeltuinjacht.nl\n\n"
        "## Adressen\n\n"
        f"- {BASE_URL}/<woonplaats>/ : kaart en lijst van alle speelplekken in een woonplaats, bijvoorbeeld {BASE_URL}/meppel/ of {BASE_URL}/s-gravenhage/ (Den Haag; ook {BASE_URL}/den-haag/ werkt).\n"
        f"- {BASE_URL}/speeltuin/<woonplaats>/<nummer>-<naam>/ : één speeltuin, met wijk, grootte, toestellen en speeltuinen in de buurt.\n"
        +(f"- {BASE_URL}/kaart/<soort>/ : één soort in heel Nederland, met <soort> uit: {', '.join(v[0] for v in LANDSOORTEN.values())}.\n" if LANDKAART else '')+
        f"- Sitemaps: {BASE_URL}/sitemap.xml (woonplaatsen) en {BASE_URL}/sitemap-speeltuinen.xml (losse speeltuinen).\n\n"
        "## Pagina's\n\n"
        f"- [Over Speeltuinjacht]({BASE_URL}/over/): waarom het bestaat, hoe het werkt en waar de gegevens vandaan komen\n"
        f"- [Wat is er nieuw]({BASE_URL}/nieuw/): veranderingen en nieuwe woonplaatsen\n"
        f"- [Voor gemeenten]({BASE_URL}/gemeente/): wat ouders en kinderen over speelplekken delen\n"
        f"- [Materiaal voor gemeenten]({BASE_URL}/gemeente/materiaal/): teksten per gemeente, poster, QR-codes, logo's en beeld om over te nemen\n"
        +(f"- [Voor scholen en buurtsportcoaches]({BASE_URL}/scholen/): speeltuinjacht met een groep\n" if SCHOLEN else '')+
        f"- [Privacy en licenties]({BASE_URL}/privacy/): wat er wel en niet bewaard wordt, bronnen en licenties\n"
        "- [Broncode op GitHub](https://github.com/bitcoinstuffstore-creator/speeltuinjacht)\n\n"
        "## Woonplaatsen met de meeste speelplekken\n\n"
        +"".join(f"- [{roepnaam(g_)}]({BASE_URL}/{g_['slug']}/): {_nl(n_)} speelplekken\n" for g_,n_ in _top)+
        "\n## Bronnen\n\n"
        "- Speelplekken en kaart: © OpenStreetMap-bijdragers, Open Database License (ODbL)\n"
        "- Grenzen van gemeenten, wijken en woonplaatsen: CBS en Kadaster via PDOK (CC BY 4.0)\n")
    # verhaalpagina /ontdek/ (lichte variant, zelfde bron als het prototype)
    if ONTDEK_LIVE and os.path.exists(f"{SP}/nl/ontdek_licht_template.html") and os.path.exists(f"{SP}/nl/ontdek_data.json"):
        o=open(f"{SP}/nl/ontdek_licht_template.html").read()
        opties="".join(f'<option value="{g_["slug"]}">{g_["naam"]}</option>' for g_,_ in sorted(stats,key=lambda x:x[0]["naam"]))
        pl=[]
        for g_,n_ in stats:
            dd=json.load(open(f"{SP}/{g_['data']}"))['playgrounds']
            pl.append({'slug':g_['slug'],'naam':g_['naam'],'n':n_,'lat':round(sum(x['lat'] for x in dd)/len(dd),4),'lon':round(sum(x['lon'] for x in dd)/len(dd),4)})
        o=(o.replace('__DATA__',open(f"{SP}/nl/ontdek_data.json").read()).replace('__PROTO__','').replace('__PLAATSEN__',json.dumps(pl,ensure_ascii=False))
            .replace('__OPTIES__',opties).replace('__TOTAAL__',str(tot)).replace('__NGEM__',str(len(stats))))
        kop,rest=o.split('</style>',1)
        kop=kop.replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#ECEFE7">')
        kop=kop.replace('<title>Heel Nederland speelt buiten, licht</title>','<title>Heel Nederland speelt buiten | Speeltuinjacht</title>\n<meta name="description" content="Alle 30.172 speeltuinen van Nederland op één kaart. Kies je plaats, vink af waar je kind speelde en ontdek de speeltuinen om de hoek die je nog niet kende.">\n<link rel="canonical" href="'+BASE_URL+'/ontdek/">\n<meta property="og:title" content="Heel Nederland speelt buiten">\n<meta property="og:description" content="30.172 speeltuinen op één kaart. Hoeveel heeft jouw kind er al ontdekt?">\n<meta property="og:url" content="'+BASE_URL+'/ontdek/">\n<link rel="icon" href="/iconen/icon-192.png">\n<link rel="apple-touch-icon" href="/iconen/icon-180.png">')
        os.makedirs(f"{SITE}/ontdek",exist_ok=True)
        open(f"{SITE}/ontdek/index.html",'w').write('<!doctype html>\n<html lang="nl">\n<head>'+kop+'</style>'+ANALYTICS+'\n</head>\n<body>'+rest+'\n</body>\n</html>')
        print("[ontdek] verhaalpagina gebouwd")
    if not ONTDEK_LIVE:
        # Google Drive zet verwijderde bestanden soms terug; daarom een expliciete doorverwijzing i.p.v. een lege map
        os.makedirs(f"{SITE}/ontdek",exist_ok=True)
        open(f"{SITE}/ontdek/index.html",'w').write('<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/"><meta name="robots" content="noindex"><title>Speeltuinjacht</title></head><body><a href="/">Naar Speeltuinjacht</a></body></html>')
    # landelijke stippen voor de plaatskaarten (uitgezoomd): binair bestand + indices van live plaatsen
    if os.path.exists(f"{SP}/nl/ontdek_data.json"):
        import base64
        nd=json.load(open(f"{SP}/nl/ontdek_data.json"))
        raw=base64.b64decode(nd['b64'])
        open(f"{SITE}/nl_punten.bin",'wb').write(raw)   # oude naam: pagina's in een cache van hooguit 5 minuten vragen hem nog
        os.makedirs(f"{SITE}/lib",exist_ok=True); open(f"{SITE}{nl_punten_pad()}",'wb').write(raw)   # met versie, 30 dagen cache via /lib/
        lat0,lat1,lon0,lon1=nd['bbox']
        import struct as _st
        idx={}
        n_=len(raw)//4
        for i in range(n_):
            a,b=_st.unpack_from('<HH',raw,i*4)
            la=round(lat0+a/65535*(lat1-lat0),4); lo=round(lon0+b/65535*(lon1-lon0),4)
            idx.setdefault((la,lo),[]).append(i)
        live={}
        for g_,_ in stats:
            eigen=[]
            for p in (g_['_data'] if '_data' in g_ else json.load(open(f"{SP}/{g_['data']}")))['playgrounds']:
                k=(round(p['lat'],4),round(p['lon'],4))
                if k in idx: eigen+=idx[k]
                else:
                    # kleine afronding: zoek in de 8 buurcellen
                    for dla in (-0.0001,0,0.0001):
                        for dlo in (-0.0001,0,0.0001):
                            kk=(round(k[0]+dla,4),round(k[1]+dlo,4))
                            if kk in idx: eigen+=idx[kk]; break
                        else: continue
                        break
            live[g_['slug']]=sorted(set(eigen))
        json.dump({'bbox':nd['bbox'],'n':n_,'live':live},open(f"{SITE}/nl_live.json",'w'))
        print(f"[nl] {n_} landelijke stippen, live gekoppeld: "+", ".join(f"{k} {len(v)}" for k,v in live.items()))
    # over + meehelpen
    if os.path.exists(f"{SP}/over_template.html"):
        os.makedirs(f"{SITE}/over",exist_ok=True)
        o=aeo_blok(open(f"{SP}/over_template.html").read()).replace('__BASE__',BASE_URL).replace('__TOTAAL__',str(tot)).replace('__NGEM__',str(len(stats))).replace('__MEPPEL__',str(meppel_n))
        # zelfde aantallen en definitie als op de startpagina: alle klaarstaande woonplaatsen en hun speelplekken uit OpenStreetMap (15 sep 2026)
        o=o.replace('__NPLAATSEN__',f"{len(plaatsen):,}".replace(',','.')).replace('__NSPEELTUINEN__',f"{sum(p['n'] for p in plaatsen):,}".replace(',','.'))
        for k,v in DONATIES.items(): o=o.replace('__'+k+'__',v)
        o=aeo_ld(o,'/over/')
        open(f"{SITE}/over/index.html",'w').write(huisstijl(og_standaard(voettekst(banner(vragen_vouw(o))),'/over/'),'/over/').replace('</head>',ANALYTICS+'\n</head>'))
    # steun het project (korte pagina met de donatiemogelijkheden)
    if os.path.exists(f"{SP}/steun_template.html"):
        os.makedirs(f"{SITE}/steun",exist_ok=True)
        o=open(f"{SP}/steun_template.html").read().replace('__BASE__',BASE_URL)
        for k,v in DONATIES.items(): o=o.replace('__'+k+'__',v)
        # QR-bestanden krijgen een versie uit hun inhoud: Cloudflare cachet /iconen 30 dagen, dus een nieuwe link moet een nieuw adres hebben
        for qr in ('qr-ideal.svg','qr-iban.svg'):
            if os.path.exists(f"{SP}/iconen/{qr}"):
                import hashlib as _hl
                o=o.replace(f'/iconen/{qr}"',f'/iconen/{qr}?v={_hl.md5(open(f"{SP}/iconen/{qr}","rb").read()).hexdigest()[:8]}"')
        o=aeo_ld(o,'/steun/')
        open(f"{SITE}/steun/index.html",'w').write(huisstijl(og_standaard(voettekst(banner(o)),'/steun/'),'/steun/').replace('</head>',ANALYTICS+'\n</head>'))
    # privacy en licenties
    if os.path.exists(f"{SP}/privacy_template.html"):
        os.makedirs(f"{SITE}/privacy",exist_ok=True)
        open(f"{SITE}/privacy/index.html",'w').write(huisstijl(og_standaard(voettekst(aeo_ld(push_blok(open(f"{SP}/privacy_template_v2.html" if V2 else f"{SP}/privacy_template.html").read()),'/privacy/')),'/privacy/')).replace('__BASE__',BASE_URL).replace('</head>',ANALYTICS+'\n</head>'))
    if NIEUWS and os.path.exists(f"{SP}/nieuws_template.html"): nieuws_bouwen(stats)
    elif os.path.isdir(f"{SITE}/nieuw"): __import__("shutil").rmtree(f"{SITE}/nieuw")
    # nette 404 (anders geeft Pages de startpagina terug op onbekende adressen)
    open(f"{SITE}/404.html",'w').write(huisstijl(voettekst(open(f"{SP}/404_template.html").read())))
    # gemeente-omgeving (beveiligd met een code per gemeente, zie statspagina). Sinds 25 nov 2026 (advies Fable punt 10) is het
    # openbare deel vindbaar: geen noindex, niet meer in robots.txt, wel in de sitemap, met de vaste kop. De gegevens achter de code blijven afgeschermd.
    if os.path.exists(f"{SP}/gemeente_template.html"):
        os.makedirs(f"{SITE}/gemeente",exist_ok=True)
        open(f"{SITE}/gemeente/index.html",'w').write(huisstijl(og_standaard(gemeente_tabs(voettekst(aeo_ld(gemeente_statisch(aeo_blok(open(f"{SP}/gemeente_template.html").read())) if AEO else aeo_blok(open(f"{SP}/gemeente_template.html").read()),'/gemeente/')),'/gemeente/'),'/gemeente/'),'/gemeente/').replace('__BASE__',BASE_URL).replace('</head>',ANALYTICS+'\n</head>'))
    if SCHOLEN: scholen_bouwen(plaatsen)
    materiaal_bouwen(plaatsen, groepen)
    # statistiekenpagina (STATS_V2=1 bouwt het nieuwe dashboard op /stats/ en de oude weergave op /stats-oud/)
    STATS_V2=os.environ.get('STATS_V2','1')=='1'   # sinds 7 sep 2026 standaard het nieuwe dashboard (akkoord Mario); STATS_V2=0 bouwt alleen de oude weergave
    os.makedirs(f"{SITE}/stats",exist_ok=True)
    import shutil as _sh2
    if os.path.isdir(f"{SITE}/stats-oud"): _sh2.rmtree(f"{SITE}/stats-oud")   # oude weergave niet meer publiceren
    statspagina=open(f"{SP}/stats2_template.html" if STATS_V2 else f"{SP}/stats_template.html").read()
    if not PROTO:
        for ps in PROTO_PLAATSEN: statspagina=statspagina.replace(f",'{ps}':'{ps.capitalize()}'",'')
    statspagina=push_blok(statspagina)
    statspagina=statspagina.replace('__AANTAL__',json.dumps({g['slug']:n for g,n in stats}))
    open(f"{SITE}/stats/index.html",'w').write(statspagina)
    # iconen + manifest
    import shutil
    if os.path.isdir(f"{SP}/iconen"):
        os.makedirs(f"{SITE}/iconen",exist_ok=True)
        for f in os.listdir(f"{SP}/iconen"):
            src=f"{SP}/iconen/{f}"
            if os.path.isdir(src): shutil.copytree(src,f"{SITE}/iconen/{f}",dirs_exist_ok=True)
            else: shutil.copy(src,f"{SITE}/iconen/{f}")
    # /favicon.ico in de root: Bing, DuckDuckGo en Ecosia halen dat vaste adres op en negeren de <link rel="icon"> (10 dec 2026, zoekresultaten toonden een wereldbolletje)
    if os.path.exists(f"{SP}/favicon.ico"): shutil.copy(f"{SP}/favicon.ico",f"{SITE}/favicon.ico")
    # banner om te downloaden voor gemeenten en pers, getoond op /gemeente/ (10 okt 2026)
    if os.path.isdir(f"{SP}/pers"): shutil.copytree(f"{SP}/pers",f"{SITE}/pers",dirs_exist_ok=True)
    # eigen kopie van Leaflet.markercluster 1.5.3 (BSD-2, lib/), zodat de kaart niet van unpkg afhangt (15 sep 2026)
    if os.path.isdir(f"{SP}/lib"): shutil.copytree(f"{SP}/lib",f"{SITE}/lib",dirs_exist_ok=True)
    if os.path.exists(f"{SP}/manifest.webmanifest"):
        m=open(f"{SP}/manifest.webmanifest").read()
        if HUISSTIJL:   # opstartscherm en iconen van de app op wit
            m=m.replace('"#ECEFE7"','"#FFFFFF"').replace('"#FBFCF9"','"#FFFFFF"')
            m=_re.sub(r'"/iconen/(icon-[a-z0-9-]+)\.png"',r'"/iconen/\1-wit.png"',m)
        open(f"{SITE}/manifest.webmanifest",'w').write(m)
    # bewaartijden voor browser en netwerkrand (17 sep 2026); zie de uitleg in _headers zelf
    if os.path.exists(f"{SP}/_headers"): shutil.copy(f"{SP}/_headers",f"{SITE}/_headers")
    # Android-app (TWA): /.well-known/assetlinks.json koppelt de app aan het domein; bestand komt in well-known/ zodra de uploadsleutel bestaat (plan 14 sep 2026)
    if os.path.isdir(f"{SP}/well-known"): shutil.copytree(f"{SP}/well-known",f"{SITE}/.well-known",dirs_exist_ok=True)
    # service worker voor het seintje bij speelweer, alleen bij PUSH=1
    if (PUSH or OFFLINE) and os.path.exists(f"{SP}/sw.js"): open(f"{SITE}/sw.js",'w').write(open(f"{SP}/sw.js").read().replace('const OFFLINE = false;','const OFFLINE = true;' if OFFLINE else 'const OFFLINE = false;').replace('const BEHEER = false;','const BEHEER = true;' if PUSH2 else 'const BEHEER = false;').replace('/iconen/icon-192.png?v=2','/iconen/icon-192-wit.png?v=3' if HUISSTIJL else '/iconen/icon-192.png?v=2'))
    elif os.path.exists(f"{SITE}/sw.js"): os.remove(f"{SITE}/sw.js")
    eigen_letters()
    sitemaps_schrijven()
    if AEO: gw_schrijven()
    print(f"og: {'aan' if OG else 'uit'} | bankje: {'aan' if BANKJE else 'uit'} | fav: {'aan' if FAV else 'uit'} | foto2: {'aan' if FOTO2 else 'uit'} | wil: {'aan' if WIL else 'uit'} | voorstel2: {'aan' if VOORSTEL2 else 'uit'} | uitleg2: {'aan (proef)' if UITLEG2 else 'uit'} | lijst: {'aan' if LIJST else 'uit'} | push: {'aan (proef)' if PUSH else 'uit'} | kaart2: {'aan (proef)' if KAART2 else 'uit'} | kaarteerst: {'aan' if KAARTEERST else 'uit'}")
    print(f"site klaar: {len(stats)} plaatsen, {tot} speelplekken totaal, sitemap {len(urls)} urls")

if __name__=='__main__': main()
