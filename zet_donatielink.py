#!/usr/bin/env python3
"""Donatielink instellen en de site opnieuw bouwen (16 sep 2026).

Bedoeld voor het moment dat er een echte betaallink is. Eén commando doet alles:
de link in DONATIES zetten, de QR-code ervan maken en de site opnieuw bouwen.

    python3 zet_donatielink.py --ideal https://...        # eenmalig doneren, gever kiest het bedrag
    python3 zet_donatielink.py --petje https://petje.af/...  # maandelijks
    python3 zet_donatielink.py --ideal uit                # link weer weghalen

Daarna deployen (proto eerst, dan live):
    npx wrangler pages deploy site --project-name=speeltuinjacht --branch=proto
    npx wrangler pages deploy site --project-name=speeltuinjacht --branch=main

De link moet een pagina zijn waar de gever zelf het bedrag invult. Staat er een vast bedrag in,
dan klopt de tekst op de steunpagina niet meer ('je kiest zelf het bedrag').
"""
import argparse
import re
import shutil
import subprocess
import sys
import os

SP = os.path.dirname(os.path.abspath(__file__))
GEN = f"{SP}/gen_site.py"

p = argparse.ArgumentParser(description='Donatielink instellen en de site bouwen')
p.add_argument('--ideal', help="betaallink met open bedrag, of 'uit' om hem weg te halen")
p.add_argument('--petje', help="link voor maandelijks doneren, of 'uit'")
p.add_argument('--alleen-instellen', action='store_true', help='niet bouwen, alleen de link opslaan')
a = p.parse_args()
if not a.ideal and not a.petje:
    p.error('geef minstens --ideal of --petje mee')

bron = open(GEN).read()
regel = re.search(r"^DONATIES = \{.*\}$", bron, re.M)
if not regel:
    sys.exit('DONATIES niet gevonden in gen_site.py')
huidig = dict(re.findall(r"'(\w+)':\s*'([^']*)'", regel.group(0)))

for sleutel, waarde in (('IDEAL', a.ideal), ('PETJEAF', a.petje)):
    if waarde is None:
        continue
    if waarde.lower() in ('uit', 'leeg', ''):
        huidig[sleutel] = ''
        print(f"{sleutel}: weggehaald")
        continue
    if not waarde.startswith('https://'):
        sys.exit(f"{sleutel}: de link moet met https:// beginnen (kreeg: {waarde})")
    if "'" in waarde:
        sys.exit(f"{sleutel}: een apostrof in de link kan niet")
    huidig[sleutel] = waarde
    print(f"{sleutel}: {waarde}")

nieuw = 'DONATIES = {' + ', '.join(f"'{k}': '{v}'" for k, v in huidig.items()) + '}'
shutil.copy(GEN, f"{GEN}.bak")            # kopie voor het geval de link toch anders moet
open(GEN, 'w').write(bron[:regel.start()] + nieuw + bron[regel.end():])
print(f"gen_site.py bijgewerkt (kopie van de vorige versie staat in gen_site.py.bak)")

if a.alleen_instellen:
    sys.exit(0)

for stap in (['python3', f"{SP}/maak_qr_iban.py"], ['python3', f"{SP}/gen_site.py"]):
    print(f"\n> {' '.join(os.path.basename(x) for x in stap)}")
    r = subprocess.run(stap, cwd=SP, capture_output=True, text=True)
    print((r.stdout or '').strip()[-1200:])
    if r.returncode != 0:
        print((r.stderr or '').strip()[-2000:])
        sys.exit(f"gestopt: {stap[1]} eindigde met code {r.returncode}")

print("\nKlaar. De site in site/ heeft nu de donatieknop en, bij --ideal, een QR-code die ook met de")
print("camera van een telefoon te scannen is. Deploy eerst naar proto, kijk het na, dan naar main.")
