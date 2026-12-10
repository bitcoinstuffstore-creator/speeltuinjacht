#!/usr/bin/env python3
"""QR-codes voor een bankoverschrijving naar Speeltuinjacht (16 sep 2026).

Maakt iconen/qr-iban*.svg volgens EPC069-12 (de Europese 'girocode' voor een SEPA-overboeking).
Wie de code scant met zijn bankapp krijgt naam, IBAN, omschrijving en eventueel het bedrag al
ingevuld. De codes verlopen niet en kunnen door iedereen worden gebruikt: hetzelfde gemak als een
Tikkie, maar zonder houdbaarheidsdatum en zonder tussenpartij.

Let op: dit is geen webadres, dus een gewone camera- of QR-app kan er niets mee. Alleen een bankapp.

Gegevens komen uit DONATIES in gen_site.py, zodat er één bron is.
Draaien: python3 maak_qr_iban.py   (daarna gen_site.py voor de site)
"""
import os
import re
import qrcode
import qrcode.image.svg

SP = os.path.dirname(os.path.abspath(__file__))

# naam en IBAN uit gen_site.py lezen (geen tweede plek met betaalgegevens)
bron = open(f"{SP}/gen_site.py").read()
DON = dict(re.findall(r"'(\w+)':\s*'([^']*)'", re.search(r"DONATIES = \{(.*?)\}", bron).group(1)))
IBAN = DON['IBAN'].replace(' ', '')
NAAM = DON['TNV']
OMSCHRIJVING = 'Steun Speeltuinjacht'

# Sinds 10 dec 2026 is IBAN leeg (het was de priverekening van Mario); dan maakt dit script alleen de
# iDEAL-code en ruimt het de oude girocodes op, want die bevatten het rekeningnummer.
if IBAN:
    assert re.fullmatch(r'NL\d{2}[A-Z]{4}\d{10}', IBAN), f'onverwacht IBAN: {IBAN}'
    assert 1 <= len(NAAM) <= 70 and len(OMSCHRIJVING) <= 140

# BEDRAGEN: None = geen bedrag in de code, de gever vult het zelf in in zijn bankapp (keuze Mario, 16 sep 2026).
# Vaste bedragen kunnen erbij door getallen toe te voegen, bijvoorbeeld [None, 3, 5, 10]; dat geeft
# qr-iban-3.svg en zo verder. Getest in de ING-app: een bedrag in de code komt netjes mee.
BEDRAGEN = [None]


def epc(bedrag=None):
    """EPC069-12, versie 002: 12 regels. Bedrag als 'EUR5.00', of leeg."""
    p = '\n'.join([
        'BCD',                                      # 1 servicetag
        '002',                                      # 2 versie (002: BIC mag weg binnen de EER)
        '1',                                        # 3 tekenset 1 = UTF-8
        'SCT',                                      # 4 SEPA Credit Transfer
        '',                                         # 5 BIC (leeg)
        NAAM,                                       # 6 naam van de ontvanger
        IBAN,                                       # 7 IBAN
        '' if bedrag is None else f'EUR{bedrag:.2f}',  # 8 bedrag
        '',                                         # 9 doelcode (leeg)
        '',                                         # 10 gestructureerde omschrijving (leeg)
        OMSCHRIJVING,                               # 11 vrije omschrijving
        '',                                         # 12 bericht aan de gever (leeg)
    ])
    assert len(p.encode()) <= 331, 'EPC-payload mag hooguit 331 bytes zijn'
    if bedrag is not None:
        assert 0.01 <= bedrag <= 999999999.99, 'bedrag buiten het toegestane bereik'
    return p


def schrijf(payload, naam_bestand):
    # foutcorrectie M en een rustige rand van 2, net als de bestaande bitcoin-codes
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=2,
                       image_factory=qrcode.image.svg.SvgPathImage)
    qr.add_data(payload)
    uit = f"{SP}/iconen/{naam_bestand}"
    qr.make_image().save(uit)
    print(f"{naam_bestand}: {os.path.getsize(uit)} bytes, payload {len(payload.encode())} bytes | "
          + payload.replace('\n', ' | '))


# iDEAL-betaallink (als die is ingevuld): een gewoon webadres, dus deze code kan met de camera worden gescand
# en werkt met iedere Nederlandse bank. De gever kiest zelf het bedrag op de betaalpagina.
if DON.get('IDEAL'):
    assert DON['IDEAL'].startswith('https://'), 'de iDEAL-link moet met https:// beginnen'
    schrijf(DON['IDEAL'], 'qr-ideal.svg')
else:
    # ook de kopie in de gebouwde site weghalen: gen_site kopieert iconen/ wel, maar ruimt niets op
    weg = [f"{SP}/iconen/qr-ideal.svg", f"{SP}/site/iconen/qr-ideal.svg"]
    for pad in weg:
        if os.path.exists(pad):
            os.remove(pad)
            print(f"verwijderd: {pad[len(SP) + 1:]}")
    print('qr-ideal.svg: geen IDEAL-link in DONATIES, dus niet gemaakt')

if IBAN:
    for bedrag in BEDRAGEN:
        schrijf(epc(bedrag), 'qr-iban.svg' if bedrag is None else f'qr-iban-{bedrag}.svg')
else:
    import glob
    for pad in glob.glob(f"{SP}/iconen/qr-iban*.svg") + glob.glob(f"{SP}/site/iconen/qr-iban*.svg"):
        os.remove(pad)
        print(f"verwijderd: {pad[len(SP) + 1:]}")
    print('qr-iban.svg: geen IBAN in DONATIES, dus geen girocode')
