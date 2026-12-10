#!/usr/bin/env python3
"""Veilig deployen van site/ naar Cloudflare Pages (19 sep 2026).

  python3 deploy.py            -> proto (proto.speeltuinjacht.pages.dev)
  python3 deploy.py --live     -> speeltuinjacht.nl, alleen na 'zet live' van Mario

Wat het doet:
  1. Zet een bouwkenmerk in site/versie.txt: een hash over alle bestanden van deze bouw.
  2. Alleen bij --live: controleert dat de deploy die nu live staat dezelfde is als die in .laatste_live.
     Staat er iets anders live (een andere sessie, de Pi, een terugrol in het dashboard), dan stopt het:
     een Pages-deploy vervangt de hele site en zou dat werk ongemerkt weghalen (les 16 sep 2026).
  3. Deployt met wrangler en vraagt daarna het adres steeds opnieuw op (met een querystring tegen de cache)
     tot het nieuwe bouwkenmerk er echt staat, in plaats van één keer kijken.
  4. Na een geslaagde live-deploy: .laatste_live bijwerken. Committen en backup.sh blijven met de hand.
Het script bouwt niet zelf: eerst `python3 gen_site.py; echo exit $?` (log in ~/.builds/speeltuinjacht/bouw.log) en alleen bij exit 0 verder.
"""
import hashlib, json, os, random, re, subprocess, sys, time, urllib.request

SP = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get('SITE_DIR') or os.path.join(SP, 'site')   # zelfde schakelaar als gen_site.py: bouw buiten de repo met SITE_DIR
PROJECT = 'speeltuinjacht'
LAATSTE = os.path.join(SP, '.laatste_live')
MARKER = 'versie.txt'
ADRES = {'proto': ['https://proto.speeltuinjacht.pages.dev'],
         # speeltuinjacht.nl is op het werknetwerk dicht (FortiGate); dan telt het pages.dev-adres van productie
         'live': ['https://speeltuinjacht.nl', 'https://speeltuinjacht.pages.dev']}


def stop(msg):
    sys.exit(f"\nGESTOPT: {msg}")


def bouwkenmerk():
    """Hash over naam en inhoud van alle bestanden in site/, behalve het kenmerk zelf."""
    h = hashlib.sha256(); n = 0
    for root, dirs, files in os.walk(SITE):
        dirs.sort()
        for f in sorted(files):
            pad = os.path.join(root, f); rel = os.path.relpath(pad, SITE)
            if rel == MARKER or f == '.DS_Store': continue
            h.update(rel.encode() + b'\0')
            with open(pad, 'rb') as fh: h.update(hashlib.sha256(fh.read()).digest())
            n += 1
    return h.hexdigest()[:16], n


def ophalen(url, timeout=15):
    req = urllib.request.Request(f"{url}?x={random.randrange(10**9)}", headers={'User-Agent': 'speeltuinjacht-deploy', 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.status, r.read().decode('utf8', 'replace')
    except urllib.error.HTTPError as e: return e.code, ''
    except Exception as e: return None, str(e)


def productie_nu():
    """Nieuwste productiedeploy volgens Cloudflare: (korte id, deployadres)."""
    r = subprocess.run(['npx', 'wrangler', 'pages', 'deployment', 'list', '--project-name', PROJECT, '--environment', 'production', '--json'],
                       cwd=SP, capture_output=True, text=True)
    try: lijst = json.loads(r.stdout)
    except Exception: stop(f"kon de lijst met deploys niet lezen:\n{r.stdout[-500:]}\n{r.stderr[-500:]}")
    if not lijst: stop('geen productiedeploys gevonden')
    return lijst[0]['Id'][:8], lijst[0]['Deployment']


def laatste_lezen():
    if not os.path.exists(LAATSTE): return None
    d = {}
    for regel in open(LAATSTE):
        if '=' in regel and not regel.startswith('#'):
            k, v = regel.strip().split('=', 1); d[k.strip()] = v.strip()
    return d


def wachten_op(adressen, kenmerk, timeout):
    """Vraagt versie.txt steeds opnieuw op tot het nieuwe kenmerk er staat. Geeft het adres terug dat klopte."""
    eind = time.time() + timeout; poging = 0
    while time.time() < eind:
        poging += 1
        for a in adressen:
            status, tekst = ophalen(f"{a}/{MARKER}")
            if status == 200 and kenmerk in tekst:
                print(f"  {a}: nieuwe bouw staat er (poging {poging})"); return a
        time.sleep(4)
    return None


def main():
    args = sys.argv[1:]
    live = '--live' in args
    onbekend = [a for a in args if a not in ('--live',)]
    if onbekend: stop(f"onbekende optie(s): {' '.join(onbekend)}. Gebruik: python3 deploy.py [--live]")
    doel = 'live' if live else 'proto'
    if not os.path.isdir(SITE) or not os.path.exists(os.path.join(SITE, 'index.html')): stop('site/ ontbreekt of is leeg; eerst gen_site.py draaien')
    if os.path.exists(os.path.join(SP, '.bouw.lock')): stop('er loopt nog een sitebouw (.bouw.lock); wacht tot die klaar is')

    kenmerk, n = bouwkenmerk()
    commit = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=SP, capture_output=True, text=True).stdout.strip()
    vuil = subprocess.run(['git', 'status', '--short'], cwd=SP, capture_output=True, text=True).stdout.strip()
    print(f"Doel: {doel} | bouwkenmerk {kenmerk} ({n} bestanden) | git {commit}{' + niet vastgelegde wijzigingen' if vuil else ''}")

    vorige = None
    if live:
        d = laatste_lezen()
        if not d or not d.get('id'): stop(f"{os.path.basename(LAATSTE)} ontbreekt. Kijk eerst wat er live staat en zet daar id=<korte deploy-id> in.")
        vorige, adres = productie_nu()
        if vorige != d['id']:
            stop(f"er staat een andere deploy live ({vorige}, {adres}) dan de laatst vastgelegde ({d['id']}).\n"
                 f"Waarschijnlijk heeft een andere sessie of de Pi gedeployd. Vergelijk eerst wat daar live staat met deze bouw\n"
                 f"(kenmerkende zin met curl, A/B-controle). Hoort het erbij, zet dan id={vorige} in {os.path.basename(LAATSTE)} en probeer opnieuw.")
        # een terugrol in het dashboard maakt geen nieuwe deploy; het bouwkenmerk op de site zelf verraadt dat wel
        if d.get('kenmerk'):
            status, tekst = ophalen(f"{ADRES['live'][1]}/{MARKER}")
            if status == 200 and d['kenmerk'] not in tekst:
                stop(f"het bouwkenmerk op productie ({tekst.strip()[:40]}) is niet het vastgelegde ({d['kenmerk']}). Eerst uitzoeken wat er live staat.")
        print(f"Live nu: {vorige}, gelijk aan {os.path.basename(LAATSTE)}. Verder.")

    with open(os.path.join(SITE, MARKER), 'w') as f:
        f.write(f"{kenmerk}\n{commit}\n{time.strftime('%Y-%m-%d %H:%M:%S')}\n")

    tak = 'main' if live else 'proto'
    print(f"Deployen naar {tak} ...")
    r = subprocess.run(['npx', 'wrangler', 'pages', 'deploy', SITE, '--project-name', PROJECT, f'--branch={tak}', '--commit-dirty=true'],
                       cwd=SP, capture_output=True, text=True)
    uit = r.stdout + r.stderr
    if r.returncode != 0: stop(f"wrangler faalde (exit {r.returncode}):\n{uit[-1500:]}")
    m = re.search(r'https://([0-9a-f]{8})\.' + PROJECT + r'\.pages\.dev', uit)
    if not m: stop(f"deployadres niet gevonden in de uitvoer van wrangler:\n{uit[-1500:]}")
    nieuw_id, deployadres = m.group(1), m.group(0)
    print(f"Gedeployd: {deployadres}")

    # eerst het vaste deployadres (moet meteen kloppen), dan het adres waar bezoekers komen
    if not wachten_op([deployadres], kenmerk, 90): stop(f"{deployadres}/{MARKER} toont het nieuwe kenmerk niet binnen 90 s")
    goed = wachten_op(ADRES[doel], kenmerk, 180)
    if not goed: stop(f"{' en '.join(ADRES[doel])} tonen na 3 minuten nog niet de nieuwe bouw. Niet opnieuw deployen; eerst kijken wat daar staat.")

    if live:
        nu, _ = productie_nu()
        if nu != nieuw_id: print(f"LET OP: nieuwste productiedeploy is {nu}, niet {nieuw_id}. Tegelijk met iemand anders gedeployd?")
        with open(LAATSTE, 'w') as f:
            f.write(f"# Laatste live-deploy via deploy.py. deploy.py --live weigert als er intussen iets anders live is gezet.\n"
                    f"id={nieuw_id}\nkenmerk={kenmerk}\ncommit={commit}\ndatum={time.strftime('%Y-%m-%d %H:%M')}\nvorige={vorige}\n")
        print(f"{os.path.basename(LAATSTE)} bijgewerkt naar {nieuw_id}. Nu: committen (met .laatste_live) en backup.sh draaien.")
    print(f"\nKLAAR: {doel} {nieuw_id} | kenmerk {kenmerk} | {goed}")


if __name__ == '__main__':
    main()
