#!/usr/bin/env python3
"""Bouwt het Speeltuinjacht-logo uit één bron: het merkteken is de kaartpin met het
lachgezichtje, dezelfde vorm en kleuren als de pins op de kaart (template.html, const SMILE).

Levert in logo/:
  merk.svg / merk-512.png / merk-1024.png   vierkant merkteken (avatar, app-icoon, favicon)
  wordmark.svg / wordmark.png               liggend logo op lichte achtergrond
  wordmark-wit.svg                          zelfde, voor donkere achtergrond
  wordmark-transparant.svg                  zonder achtergrondvlak
  app-icoon.svg / app-icoon-maskable.svg    app-icoon (vol vierkant), maskable met extra ruimte voor Android
  en van elk de PNG's (zie PNGS onderaan)

De tekst wordt omgezet naar vormen (paden), zodat het logo er overal hetzelfde uitziet
zonder dat het lettertype geladen hoeft te worden. Fredoka SemiBold, hetzelfde als op de site.

Gebruik: python3 maak_logo.py   (de PNG's maakt het script met Quick Look, dus op een Mac)
"""
import os, re, subprocess, tempfile, urllib.request

# Witte huisstijl sinds 7 okt 2026 (huisstijl.html). Daarvoor: inkt #242E20, achtergrond #ECEFE7, rand #FBFCF9.
ACCENT  = '#E4572E'   # oranje, zoals de pins
INK     = '#13304A'   # nachtblauw, zoals de tekst op de site
BG      = '#FFFFFF'   # wit, de achtergrond van de site
SURFACE = '#FFFFFF'   # wit, de rand van de pin en het gezichtje

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, 'logo', 'fredoka-semibold.ttf')
FONT_URL = ('https://fonts.gstatic.com/s/fredoka/v17/'
            'X7nP4b87HvSqjb_WIi2yDCRwoQ_k7367_B-i2yQag0-mac3OLyXMFg.ttf')


def smile(cx, cy, s, kleur=SURFACE):
    """Het lachgezichtje uit template.html, gecentreerd op (cx,cy). s = schaal t.o.v. 24px."""
    X = lambda x: cx + (x - 12) * s
    Y = lambda y: cy + (y - 12) * s
    return (
        f'<circle cx="{X(8.5):.2f}" cy="{Y(9):.2f}" r="{1.35*s:.2f}" fill="{kleur}"/>'
        f'<circle cx="{X(15.5):.2f}" cy="{Y(9):.2f}" r="{1.35*s:.2f}" fill="{kleur}"/>'
        f'<path d="M{X(7.4):.2f} {Y(14.3):.2f}C{X(8.7):.2f} {Y(16.4):.2f} {X(10.3):.2f} {Y(17.3):.2f} '
        f'{X(12):.2f} {Y(17.3):.2f}S{X(15.3):.2f} {Y(16.4):.2f} {X(16.6):.2f} {Y(14.3):.2f}" '
        f'fill="none" stroke="{kleur}" stroke-width="{2.3*s:.2f}" stroke-linecap="round"/>'
    )


def pin(cx, cy, r, rand=True):
    """Kaartpin: ronde kop met een punt naar beneden, witte rand, gezichtje erin.
    cy is het midden van de kop; de punt eindigt op cy + r*2.05."""
    tip = cy + r * 2.05
    # Raakpunten zodat de zijkanten vloeiend in de punt overlopen (geen knik).
    d = (f'M{cx - r:.3f} {cy:.3f}'
         f'a{r:.3f} {r:.3f} 0 1 1 {2*r:.3f} 0'
         f'c0 {r*0.30:.3f} -{r*0.17:.3f} {r*0.60:.3f} -{r*0.52:.3f} {r*1.02:.3f}'
         f'L{cx:.3f} {tip:.3f}'
         f'l-{r*0.48:.3f} -{tip - cy - r*1.02:.3f}'
         f'C{cx - r*0.83:.3f} {cy + r*0.60:.3f} {cx - r:.3f} {cy + r*0.30:.3f} {cx - r:.3f} {cy:.3f}z')
    randattr = (f' stroke="{SURFACE}" stroke-width="{r*0.20:.2f}" stroke-linejoin="round"'
                if rand else '')
    return f'<path d="{d}" fill="{ACCENT}"{randattr}/>' + smile(cx, cy, r / 10.8)


def tekst_als_pad(tekst, x, y, grootte, kleur, font):
    """Zet tekst om in <path>-vormen, zodat het lettertype niet nodig is bij het tonen."""
    from fontTools.pens.svgPathPen import SVGPathPen
    glyfset = font.getGlyphSet()
    cmap = font.getBestCmap()
    upem = font['head'].unitsPerEm
    schaal = grootte / upem
    kerning = {}
    if 'kern' in font:
        for st in font['kern'].kernTables:
            kerning.update(st.kernTable)
    delen, pen_x, vorige = [], 0.0, None
    for teken in tekst:
        naam = cmap.get(ord(teken))
        if naam is None:
            pen_x += upem * 0.3
            continue
        if vorige is not None:
            pen_x += kerning.get((vorige, naam), 0)
        pen = SVGPathPen(glyfset)
        glyfset[naam].draw(pen)
        d = pen.getCommands()
        if d:
            delen.append(f'<path d="{d}" transform="translate({x + pen_x*schaal:.2f} {y}) '
                         f'scale({schaal:.5f} -{schaal:.5f})" fill="{kleur}"/>')
        pen_x += glyfset[naam].width
        vorige = naam
    return ''.join(delen), pen_x * schaal


def haal_font():
    os.makedirs(os.path.join(HERE, 'logo'), exist_ok=True)
    if not os.path.exists(FONT):
        req = urllib.request.Request(FONT_URL, headers={'User-Agent': 'speeltuinjacht-logo'})
        with urllib.request.urlopen(req, timeout=30) as r, open(FONT, 'wb') as f:
            f.write(r.read())
        print('Fredoka gedownload')
    from fontTools.ttLib import TTFont
    return TTFont(FONT)


# Welke PNG's uit welke SVG, en hoe breed (hoogte volgt uit de SVG).
PNGS = [
    ('merk.svg', 'merk-256.png', 256), ('merk.svg', 'merk-512.png', 512), ('merk.svg', 'merk-1024.png', 1024),
    ('merk-transparant.svg', 'merk-transparant-1024.png', 1024),
    ('wordmark.svg', 'wordmark-1622.png', 1622),
    ('wordmark-transparant.svg', 'wordmark-transparant-1622.png', 1622),
    ('wordmark-wit.svg', 'wordmark-wit-1622.png', 1622),
    ('app-icoon.svg', 'icon-180.png', 180), ('app-icoon.svg', 'icon-192.png', 192), ('app-icoon.svg', 'icon-512.png', 512),
    ('app-icoon-maskable.svg', 'icon-maskable-512.png', 512),
]


def render(svg_pad, breedte):
    """SVG naar RGBA-PNG via Quick Look (macOS).
    Quick Look rendert alleen vierkante SVG's exact (een liggende komt bovenaan en te hoog uit), dus het logo gaat
    eerst linksboven in een vierkant canvas en wordt daarna precies uitgesneden. Quick Look rendert ook altijd op wit;
    door een tweede keer op zwart te renderen is de transparantie exact terug te rekenen:
    alfa = 255 - (wit - zwart), kleur = zwart / alfa."""
    from PIL import Image
    svg = open(svg_pad).read()
    w, h = (float(v) for v in re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', svg).groups())
    binnen = re.search(r'<svg[^>]*>([\s\S]*)</svg>', svg).group(1)
    z = max(w, h)
    def vierkant(achter):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {z:g} {z:g}" width="{z:g}" height="{z:g}">'
                f'<svg x="0" y="0" width="{w:g}" height="{h:g}" viewBox="0 0 {w:g} {h:g}" overflow="hidden">{achter}{binnen}</svg></svg>')
    zijde = round(breedte * z / w)
    with tempfile.TemporaryDirectory() as d:
        for naam, achter in (('w.svg', ''), ('z.svg', f'<rect width="{w:g}" height="{h:g}" fill="#000"/>')):
            open(f'{d}/{naam}', 'w').write(vierkant(achter))
            subprocess.run(['qlmanage', '-t', '-s', str(zijde), '-o', d, f'{d}/{naam}'], capture_output=True, check=True)
        W = Image.open(f'{d}/w.svg.png').convert('RGB')
        Z = Image.open(f'{d}/z.svg.png').convert('RGB')
    assert W.size == (zijde, zijde), f'{svg_pad}: Quick Look gaf {W.size}, verwacht {zijde}x{zijde}'
    vak = (0, 0, breedte, round(breedte * h / w))
    W, Z = W.crop(vak), Z.crop(vak)
    uit = Image.new('RGBA', W.size)
    wp, zp, up = W.load(), Z.load(), uit.load()
    for y in range(W.height):
        for x in range(W.width):
            wit, zw = wp[x, y], zp[x, y]
            a = 255 - max(0, min(255, round(sum(wit[i] - zw[i] for i in range(3)) / 3)))
            up[x, y] = (0, 0, 0, 0) if a == 0 else tuple(min(255, round(zw[i] * 255 / a)) for i in range(3)) + (a,)
    return uit


def main(uit=None, pngs=True):
    font = haal_font()
    uit = uit or os.path.join(HERE, 'logo')

    # 1. Merkteken, vierkant. De pin staat optisch gecentreerd (iets boven het midden,
    #    want de punt trekt het zwaartepunt naar beneden).
    r = 126
    merk_pin = pin(256, 232, r)
    open(f'{uit}/merk.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" '
        f'role="img" aria-label="Speeltuinjacht">'
        f'<rect width="512" height="512" rx="114" fill="{BG}"/>{merk_pin}</svg>')

    # Zonder achtergrond, voor gebruik op een eigen kleur
    open(f'{uit}/merk-transparant.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" '
        f'role="img" aria-label="Speeltuinjacht">{merk_pin}</svg>')

    # App-icoon: vol vierkant (het toestel rondt zelf af); maskable met de pin kleiner, binnen de veilige zone van Android
    for bestand, p in (('app-icoon.svg', merk_pin), ('app-icoon-maskable.svg', pin(256, 238, 98))):
        open(f'{uit}/{bestand}', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" '
            f'role="img" aria-label="Speeltuinjacht"><rect width="512" height="512" fill="{BG}"/>{p}</svg>')

    # 2. Wordmark: pin + Speeltuinjacht. Hoogte 200, breedte volgt uit de tekst.
    grootte, basislijn, tekst_x = 92, 128, 178
    p1, b1 = tekst_als_pad('Speeltuin', tekst_x, basislijn, grootte, INK, font)
    p2, b2 = tekst_als_pad('jacht', tekst_x + b1, basislijn, grootte, ACCENT, font)
    breedte = int(tekst_x + b1 + b2 + 34)
    wm_pin = pin(94, 84, 52)

    def schrijf(bestand, inkkleur, achtergrond):
        pa, _ = tekst_als_pad('Speeltuin', tekst_x, basislijn, grootte, inkkleur, font)
        pb, _ = tekst_als_pad('jacht', tekst_x + b1, basislijn, grootte, ACCENT, font)
        vlak = f'<rect width="{breedte}" height="200" fill="{achtergrond}"/>' if achtergrond else ''
        open(f'{uit}/{bestand}', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {breedte} 200" '
            f'width="{breedte}" height="200" role="img" aria-label="Speeltuinjacht">'
            f'{vlak}{wm_pin}{pa}{pb}</svg>')

    schrijf('wordmark.svg', INK, BG)
    schrijf('wordmark-transparant.svg', INK, None)
    schrijf('wordmark-wit.svg', SURFACE, INK)

    open(f'{uit}/README.txt', 'w').write(
        'Speeltuinjacht logo\n'
        '===================\n\n'
        'merk.svg                 vierkant merkteken op wit, met afgeronde hoeken.\n'
        '                         Voor avatars (LinkedIn, socials), app-icoon en favicon.\n'
        'merk-transparant.svg     alleen de pin, voor op een eigen achtergrondkleur.\n'
        'wordmark.svg             liggend logo met naam, op wit.\n'
        'wordmark-transparant.svg zelfde zonder vlak, voor op een eigen lichte achtergrond.\n'
        'wordmark-wit.svg         witte letters op nachtblauw, voor op een donkere achtergrond.\n'
        'app-icoon.svg            app-icoon, vol vierkant op wit (bron van icon-180/192/512.png).\n'
        'app-icoon-maskable.svg   zelfde met extra ruimte rond de pin, voor Android (icon-maskable-512.png).\n'
        'Van elke SVG staat er ook een PNG naast (merk-256/512/1024, wordmark-*-1622, icon-*).\n\n'
        'Kleuren (witte huisstijl, sinds 7 okt 2026): oranje #E4572E, inkt nachtblauw #13304A, achtergrond en rand wit #FFFFFF.\n'
        'Tot 7 okt 2026: inkt #242E20, achtergrond #ECEFE7, rand #FBFCF9 (terug te vinden in git).\n'
        'Lettertype: Fredoka SemiBold, in de bestanden omgezet naar vormen.\n'
        'Vrije ruimte rondom het logo: minstens de helft van de hoogte van de pin.\n'
        'Niet doen: uitrekken, andere kleuren geven, of het gezichtje weglaten.\n\n'
        'Opnieuw maken: python3 maak_logo.py (in de map code). SVG en PNG in één keer; de PNG\'s via Quick Look, dus op een Mac.\n\n'
        'QR-codes (12 sep 2026), allemaal naar https://speeltuinjacht.nl/?bron=qr (bron=qr is terug te zien in Cloudflare Web Analytics):\n'
        'staan in Mijn Drive/02 Projecten/Zakelijk/Actief/Speeltuinjacht/QR-code (svg voor drukwerk, png 2048 px, variant met merkteken, printklaar kaartje 1600x2200).\n'
        'Opnieuw maken: python3 met qrcode + Pillow, zie de chat van 12 sep 2026.\n')

    if pngs:
        for bron, doel, b in PNGS:
            render(f'{uit}/{bron}', b).save(f'{uit}/{doel}', optimize=True)

    print(f'klaar: merk.svg, wordmark.svg ({breedte}x200), app-iconen en varianten in logo/' + (', met PNG\'s' if pngs else ''))


if __name__ == '__main__':
    main()
