// AEO (14 dec 2026, na de scan van de live site): wat de schakelaar AEO in gen_site.py doet, en dat AEO=0 de oude bouw geeft.
// De browsercontrole (tik in de lijst, zonder script) staat in tests/browser/aeo.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lees = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const gen = lees('gen_site.py');
const kaart = lees('template_v2.html');
// zelfde regel als blok() in gen_site.py: aan = alleen de merktekens weg, uit = het hele blok weg
const blok = (h, naam, aan) => aan ? h.replace(new RegExp('/\\*/?' + naam + '\\*/|<!--/?' + naam + '-->', 'g'), '')
  : h.replace(new RegExp('/\\*' + naam + '\\*/[\\s\\S]*?/\\*/' + naam + '\\*/', 'g'), '').replace(new RegExp('<!--' + naam + '-->[\\s\\S]*?<!--/' + naam + '-->', 'g'), '');
const bouw = (h, aeo) => blok(h, 'AEO', aeo);
// de sjablonen van de vaste pagina's: nieuwe tekst tussen <!--AEO-->, oude tussen <!--AEO0--> (aeo_blok in gen_site.py)
const bouw2 = (h, aeo) => blok(blok(h, 'AEO', aeo), 'AEO0', !aeo);

test('schakelaar AEO staat standaard aan en is met AEO=0 uit te zetten', () => {
  assert.ok(gen.includes("AEO = os.environ.get('AEO','1') == '1'   # 14 dec 2026, gebouwd op verzoek van Mario na de AEO-scan"));
  assert.ok(gen.includes("h=blok(h,'AEO',AEO)"), 'blokken /*AEO*/ in de kaartpagina vervallen met AEO=0');
});

test('speeltuinlijst: echt adres met het nummer in data-s, alleen in een geopende plaats', () => {
  assert.ok(gen.includes("eigen_adres=AEO and SPEELTUIN_ADRES and not g.get('verborgen')"));
  assert.ok(gen.includes(`if eigen_adres: return '<li><a href="%s" data-s="%d">%s</a></li>' % (_adres(p), p['id'], _esc(_naam(p)))`));
  assert.ok(gen.includes(`return '<li><a href="#s=%d">%s</a></li>' % (p['id'], _esc(_naam(p)))`), 'zonder AEO en in klaarstaande plaatsen blijft #s=N');
  // hetzelfde adres als in sitemap-speeltuinen.xml en in functions/speeltuin
  assert.ok(gen.includes(`def _adres(p): return f"/speeltuin/{g['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/"`));
  assert.ok(gen.includes(`sp_urls.append(f"{BASE_URL}/speeltuin/{g_['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/")`));
  assert.ok(gen.includes(`"url":(BASE_URL+_adres(p) if eigen_adres else f"{BASE_URL}/{g['slug']}/#s={p['id']}")`), 'ItemList in de JSON-LD volgt de lijst');
});

test('tik in de lijst: het spel opent de speeltuin zelf, Ctrl/Cmd/Shift laat de browser het echte adres volgen', () => {
  const nieuw = bouw(kaart, true), oud = bouw(kaart, false);
  const stuk = (h) => h.slice(h.indexOf("document.querySelector('.wlijst').addEventListener"), h.indexOf('// eigen adres per speeltuin (/speeltuin/'));
  assert.ok(stuk(nieuw).includes("const eigen=e.target.closest('a[data-s]');"));
  assert.ok(stuk(nieuw).includes("if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;"));
  assert.ok(stuk(nieuw).includes("const q=P.find(x=>x.id===+eigen.dataset.s); if(!q)return;"));
  // wat er daarna gebeurt is voor beide gelijk: uitleg dicht, #s= in het adres, kaart naar de speeltuin, detailkaart open
  assert.ok(stuk(nieuw).includes("hideWhy(); history.replaceState(null,'',location.pathname+location.search+'#s='+q.id);\n    map.setView([q.lat,q.lon],17); openCard(q);"));
  for (const h of [nieuw, oud]) assert.ok(stuk(h).includes("hideWhy(); history.replaceState(null,'',location.pathname+location.search+'#s='+p.id);\n  map.setView([p.lat,p.lon],17); openCard(p);"));
  // AEO=0: letterlijk de code van voor 14 dec 2026
  assert.ok(stuk(oud).includes(`{\n  const a=e.target.closest('a[href^="#s="]'); if(!a)return; e.preventDefault();\n  const p=P.find(x=>x.id===+a.getAttribute('href').slice(3)); if(!p)return;\n  hideWhy();`));
  assert.ok(!stuk(oud).includes('data-s') && !/AEO/.test(stuk(oud)));
});

// ---- /gemeente/ zonder script ----
const { execFileSync } = require('child_process');
function gemeenteStatisch() {
  const stuk = /#TESTBAAR-GEMEENTE[^\n]*\n([\s\S]*?)#\/TESTBAAR-GEMEENTE/.exec(gen);
  assert.ok(stuk, 'blok #TESTBAAR-GEMEENTE ontbreekt in gen_site.py');
  const py = 'import re as _re, sys\n' + stuk[1] + '\nsys.stdout.write(gemeente_statisch(open(sys.argv[1], encoding="utf-8").read()))';
  return execFileSync('python3', ['-c', py, path.join(__dirname, '..', 'gemeente_template.html')], { maxBuffer: 1 << 24 }).toString();
}

test('/gemeente/: het openbare deel staat in de HTML, met één h1 en de kaartkoppen als h2', () => {
  const bron = lees('gemeente_template.html'), h = gemeenteStatisch();
  const vast = /<div id="inhoud">([\s\S]*?)<\/div>\n  <p class="bron">/.exec(h)[1];
  assert.ok(!vast.includes('Laden…'));
  assert.equal((vast.match(/<h1>/g) || []).length, 1);
  assert.deepEqual([...vast.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]),
    ['Wat de bijdragen laten zien', 'Voorbeeld: Meppel', 'Vraag een rapport aan', 'Speeltuinjacht delen met inwoners', 'Heeft u al een code?']);
  assert.ok(!vast.includes('${') && !vast.includes('`'), 'geen scriptcode in de vaste HTML');
  const woorden = vast.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  assert.ok(woorden > 300, 'was 27 woorden zonder script; nu ' + woorden);
  // dezelfde tekst als het script neerzet: één bron (login() in het sjabloon), alleen h3 werd h2
  const login = /function login\(msg\)\{\n  el\.innerHTML=`([\s\S]*?)`;\n  voorbeeldMeppel\(\);/.exec(bron)[1];
  const kaal = (t) => t.replace(/\$\{(bewaard|msg)\?`[^`]*`:''\}/g, '').replace(/<(\/?)h3>/g, '<$1h2>').replace('Even laden…', '');
  assert.equal(vast, kaal(login));
});

test('/gemeente/: niets van achter de gemeentecode in de HTML, en met een code meteen weer Laden…', () => {
  const h = gemeenteStatisch();
  const vast = /<div id="inhoud">([\s\S]*?)<\/div>\n  <p class="bron">/.exec(h)[1];
  for (const t of ['Deel 1.', 'Deel 2.', 'Gebruik per week', 'Volledige rapportage', 'printkop', '/api/gemeente/data', 'Naar mijn omgeving']) assert.ok(!vast.includes(t), t);
  assert.ok(h.includes(`if(code)el.innerHTML='<p class="leeg">Laden…</p>';`));
  assert.ok(h.includes("fetch('/api/gemeente/data?code='+encodeURIComponent(code))"), 'het rapport komt nog steeds uit de API');
  assert.ok(gen.includes('gemeente_statisch(aeo_blok(open(f"{SP}/gemeente_template.html").read())) if AEO else aeo_blok(open(f"{SP}/gemeente_template.html").read())'), 'AEO=0 laat de pagina zoals hij was');
});

// ---- titels en beschrijvingen op lengte (scan: titel 50 tot 60 tekens, beschrijving 120 tot 155) ----
const kop = (h) => ({ titel: /<title>(.*?)<\/title>/.exec(h)[1], beschrijving: /<meta name="description" content="([^"]*)"/.exec(h)[1] });

test('vaste pagina\'s: titel binnen 50 tot 60 tekens, en AEO=0 geeft de oude titel terug', () => {
  const oud = { 'landing_template_v2.html': 'Speeltuinjacht: de speeltuinen van je woonplaats op één kaart', 'over_template.html': 'Over Speeltuinjacht',
    'nieuws_template.html': 'Wat is er nieuw | Speeltuinjacht', 'gemeente_template.html': 'Voor gemeenten: wat ouders en kinderen over speelplekken delen | Speeltuinjacht' };
  for (const [f, was] of Object.entries(oud)) {
    const t = kop(bouw2(lees(f), true)).titel;
    assert.ok(t.length >= 50 && t.length <= 60, `${f}: ${t.length} tekens (${t})`);
    assert.equal(kop(bouw2(lees(f), false)).titel, was, f);
    assert.equal((bouw2(lees(f), true).split('</head>')[0].match(/<title>/g) || []).length, 1, f + ': precies één titel');
  }
  // /over/: de titel deelt nu woorden met de kop op de pagina
  assert.ok(/speeltuinen/.test(kop(bouw2(lees('over_template.html'), true)).titel) && /<h1>De speeltuinen van je woonplaats/.test(lees('over_template.html')));
});

test('startpagina: beschrijving binnen 155 tekens en dezelfde titel voor het deelvoorbeeld', () => {
  const h = bouw2(lees('landing_template_v2.html'), true), k = kop(h);
  assert.ok(k.beschrijving.length >= 120 && k.beschrijving.length <= 155, String(k.beschrijving.length));
  assert.ok(h.includes(`<meta property="og:title" content="${k.titel}">`));
  assert.equal(kop(bouw2(lees('landing_template_v2.html'), false)).beschrijving.length, 180, 'AEO=0: de oude tekst');
});

test('plaatspagina: beschrijving uit hele zinsdelen, nooit afgekapt, en een kortere titel bij een lange plaatsnaam', () => {
  assert.ok(gen.includes('beschrijving_t=next((v for v in vormen if len(v)<=155),vormen[-1])'));
  assert.ok(gen.includes('vormen=[begin+w+\'.\'+s for s in (lang,kort) for w in wijk_vormen]+[begin+\'.\'+lang,begin+\'.\'+kort]'));
  assert.ok(gen.includes('titel=f"Speeltuinen in {naam} ({n_sp}) | Speeltuinjacht"'));
  assert.ok(!/beschrijving_t\[:\d+\]/.test(gen), 'niet afkappen op een vast aantal tekens');
});

const fnBron = lees('functions/speeltuin/[[path]].js');
const FN = new Function(/\/\*INFO\*\/([\s\S]*?)\/\*\/INFO\*\//.exec(fnBron)[1].replace(/function infoBlok[\s\S]*$/, '') + '; return {paginaTitel,paginaBeschrijving};')();

test('speeltuinpagina: de langste titel die binnen 60 tekens past', () => {
  assert.equal(FN.paginaTitel('Speeltuin Tulpenstraat', 'Meppel'), 'Speeltuin Tulpenstraat in Meppel: kaart | Speeltuinjacht');   // was 49 tekens
  assert.equal(FN.paginaTitel('Speeltuin Ereprijs', 'Meppel'), 'Speeltuin Ereprijs in Meppel op de kaart | Speeltuinjacht');
  assert.equal(FN.paginaTitel('Skatebaan', 'Meppel'), 'Skatebaan in Meppel: kaart en fietsroute | Speeltuinjacht');
  const lang = FN.paginaTitel('Natuurspeeltuin Burgemeester Visserpark', 'Alphen aan den Rijn');
  assert.equal(lang, 'Natuurspeeltuin Burgemeester Visserpark in Alphen aan den Rijn | Speeltuinjacht', 'een lange naam blijft heel');
  for (const [n, p] of [['Speeltuin Tulpenstraat', 'Meppel'], ['Speeltuin Ereprijs', 'Meppel'], ['Skatebaan', 'Meppel'], ['Speeltuin A', 'Ee']]) {
    const t = FN.paginaTitel(n, p); assert.ok(t.length <= 60 && t.endsWith(' | Speeltuinjacht') && t.startsWith(`${n} in ${p}`), t);
  }
});

test('speeltuinpagina: beschrijving tot 155 tekens, wat niet past vervalt in hele zinsdelen', () => {
  const kort = FN.paginaBeschrijving('Speeltuin Tulpenstraat in Meppel', '', '');
  assert.equal(kort, 'Speeltuin Tulpenstraat in Meppel. Bekijk hem op de kaart, met fietsroute, en vink af als jullie er waren. Gratis en zonder account.');
  const vol = FN.paginaBeschrijving('Speeltuin Ereprijs in Meppel', ', wijk Berggierslanden', ': grote speeltuin, met 3 schommels, een glijbaan en een zandbak');
  assert.ok(vol.length <= 155, vol.length + ': ' + vol);
  assert.ok(vol.startsWith('Speeltuin Ereprijs in Meppel, wijk Berggierslanden') && vol.endsWith('Gratis en zonder account.'), vol);
  assert.equal(FN.paginaBeschrijving('Speeltuin Ereprijs in Meppel', ', wijk Berggierslanden', ': grote speeltuin'),
    'Speeltuin Ereprijs in Meppel, wijk Berggierslanden: grote speeltuin. Bekijk hem op de kaart en vink af als jullie er waren. Gratis en zonder account.');
});

// ---- vragen en antwoorden op de startpagina en /over/ ----
const vragen = (f) => { const s = /<section class="faq"[^>]*>([\s\S]*?)<\/section>/.exec(bouw2(lees(f), true));
  return s ? [...s[1].matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [m[1], m[2]]) : []; };
const tel = (t) => t.split(/\s+/).filter(Boolean).length;

test('vragenblok: 3 tot 5 vragen, antwoord van 40 tot 60 woorden dat begint met een rechtstreeks antwoord van 20 tot 40 woorden', () => {
  for (const f of ['landing_template_v2.html', 'over_template.html']) {
    const v = vragen(f);
    assert.ok(v.length >= 3 && v.length <= 5, `${f}: ${v.length} vragen`);
    for (const [vraag, antwoord] of v) {
      assert.ok(vraag.endsWith('?'), vraag);
      assert.ok(tel(antwoord) >= 40 && tel(antwoord) <= 60, `${vraag} ${tel(antwoord)} woorden`);
      const eerste = antwoord.split(/(?<=[.!?])\s/)[0];
      assert.ok(tel(eerste) >= 20 && tel(eerste) <= 40, `${vraag} eerste zin ${tel(eerste)} woorden`);
      assert.ok(!/<|&[a-z]+;/.test(antwoord), 'platte tekst: dan is de JSON-LD letterlijk gelijk aan wat er staat');
      assert.ok(!/\balle speeltuinen\b/i.test(antwoord), "geen 'alle'-claims");
    }
    assert.equal(vragen(f).length, (bouw2(lees(f), true).match(/<section class="faq"[\s\S]*?<\/section>/)[0].match(/<h3>/g) || []).length, 'elke vraag heeft een antwoord');
    assert.ok(!bouw2(lees(f), false).includes('class="faq"') && !bouw2(lees(f), false).includes('.faq '), f + ': met AEO=0 geen blok en geen stijl');
  }
});

test('vragenblok: de FAQPage in de JSON-LD komt uit de zichtbare tekst', () => {
  assert.ok(gen.includes(`sec = _re.search(r'<section class="faq"[^>]*>([\\s\\S]*?)</section>', h)`));
  assert.ok(gen.includes("'mainEntity': [{'@type': 'Question', 'name': v, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for v, a in paren]"));
  assert.ok(gen.includes("assert paren and len(paren) == sec.group(1).count('<h3>')"));
});

// ---- plaatsenlijst op de startpagina ----
test('startpagina: de plaatsen staan als lijst in een nav, niet meer als één alinea', () => {
  const k = lees('kies_kaart_v2.html');
  assert.ok(bouw2(k, true).includes('<details class="alle"><summary>Alle plaatsen</summary><nav aria-label="Alle plaatsen"><ul class="open">__LINKS_LIJST__</ul></nav></details>'));
  assert.ok(bouw2(k, false).includes('<details class="alle"><summary>Alle plaatsen</summary><p class="open">__LINKS__</p></details>'), 'AEO=0: de alinea van voorheen');
  assert.ok(!bouw2(k, false).includes('ul.open'));
  // zelfde beeld: doorlopende regel met punten ertussen
  assert.ok(bouw2(k, true).includes("ul.open li{display:inline}\nul.open li+li::before{content:' · '}"));
  assert.ok(gen.includes(`links_lijst=''.join(f'<li><a href="{g["slug"]}/">{roepnaam(g)}</a></li>' for g,_ in sorted(stats,key=lambda x:roepnaam(x[0])))`));
});

// ---- WebPage in de JSON-LD van de vaste pagina's ----
test('vaste pagina zonder JSON-LD krijgt een WebPage uit zijn eigen titel en beschrijving, met dateModified', () => {
  for (const f of ['nieuws_template.html', 'gemeente_template.html', 'scholen_template.html']) {
    const h = lees(f);
    assert.ok(!h.includes('application/ld+json'), f + ' heeft zelf geen JSON-LD: de bouw voegt hem toe');
    assert.ok(/<title>[^<]+<\/title>/.test(bouw2(h, true)) && /<meta name="description" content="[^"]+">/.test(h), f);
  }
  assert.ok(gen.includes("eigen = {'@type': 'WebPage', 'name': _h.unescape(t.group(1)).replace(' | Speeltuinjacht', ''), 'url': BASE_URL + pad,"));
  assert.ok(gen.includes("'description': _h.unescape(b.group(1)), 'inLanguage': 'nl', 'isPartOf': {'@id': f'{BASE_URL}/#site'}}"), 'hoort bij de WebSite van de startpagina');
  for (const pad of ['/nieuw/', '/scholen/', '/gemeente/', '/over/', '/']) assert.ok(new RegExp(`aeo_ld\\([^\\n]*'${pad}'`).test(gen), pad);
  assert.ok(lees('landing_template_v2.html').includes('"@id":"https://speeltuinjacht.nl/#site"'));
  assert.ok(gen.includes("o=aeo_ld(o,'/nieuw/',laatst)"), '/nieuw/ gebruikt de datum van het laatste bericht');
});
