// Eigen inhoud per speeltuinpagina (4 dec 2026): blok "Over deze speeltuin" en "Speeltuinen in de buurt" uit
// functions/speeltuin, en de kaartpagina die het blok alleen bij die ene speeltuin laat zien.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fn = fs.readFileSync(path.join(__dirname, '..', 'functions', 'speeltuin', '[[path]].js'), 'utf8');
const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const stuk = (a, b) => fn.slice(fn.indexOf(a), fn.indexOf(b));
const F = new Function(stuk('const GROOTTE', '/*SLUG*/') + /\/\*SLUG\*\/([\s\S]*?)\/\*\/SLUG\*\//.exec(fn)[1] +
  stuk('const esc', '/*INFO*/') + /\/\*INFO\*\/([\s\S]*?)\/\*\/INFO\*\//.exec(fn)[1] + '; return {infoBlok,overTekst,fmtAfstand,toestellen,alinea,datumGewijzigd,woorden};')();

const d = { naam: 'Meppel', speeltuinen: [
  { id: 4, lat: 52.68199, lon: 6.17498, s: 'Ereprijs', w: 'Berggierslanden', n: 'Speeltuin Ereprijs', m2: 1468, g: 3, ts: { swing: 3, slide: 1, sandpit: 1 } },
  { id: 9, lat: 52.67971, lon: 6.18143, s: 'Mensinge', w: 'Berggierslanden', n: 'Speeltuin Mensinge' },
  { id: 12, lat: 52.6900, lon: 6.1900, s: 'Onbekende straat', w: 'Oosterboer' },
  { id: 13, lat: 52.6825, lon: 6.1755, n: 'Speeltuin <weg>', weg: true },
  { id: 14, lat: 52.70, lon: 6.20, nm: 'Trapveld Oost', t: 'tv' },
] };

test('blok vertelt waar de speeltuin ligt en wat er staat', () => {
  const h = F.infoBlok(d.speeltuinen[0], d, 'meppel');
  assert.match(h, /^<div class="sec stinfo" id="stInfo" data-id="4">/);
  assert.ok(h.includes('<h3>Over deze speeltuin</h3>'));
  assert.ok(h.includes('Speeltuin Ereprijs ligt in de wijk Berggierslanden in Meppel.'), h);
  assert.ok(h.includes('Het is een grote speeltuin van ongeveer 1.470 m² met 3 schommels, een glijbaan en een zandbak.'), h);
  assert.ok(!h.includes('aan de Ereprijs'), 'straat staat al in de naam');
  assert.ok(h.includes('<a href="/meppel/">Alle 4 speeltuinen in Meppel</a>'));
});

test('speeltuinen in de buurt: dichtstbij eerst, met adres, zonder plekken die weg zijn', () => {
  const h = F.infoBlok(d.speeltuinen[0], d, 'meppel');
  const links = [...h.matchAll(/<li><a href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, ['/speeltuin/meppel/9-speeltuin-mensinge/', '/speeltuin/meppel/12-speeltuin-zonder-straatnaam/', '/speeltuin/meppel/14-trapveld-oost/']);
  assert.ok(!h.includes('weg&gt;') && !h.includes('<weg>'));
});

test('tekst wordt veilig in de HTML gezet', () => {
  const h = F.infoBlok({ id: 1, lat: 52, lon: 6, n: 'Speeltuin <b>"x"</b>' }, { naam: 'A&B', speeltuinen: [] }, 'ab');
  assert.ok(h.includes('Speeltuin &lt;b&gt;&quot;x&quot;&lt;/b&gt;'));
  assert.ok(h.includes('in A&amp;B'));
  assert.ok(!h.includes('<h3>In de buurt</h3>'), 'geen lege lijst');
});

test('afstanden leesbaar', () => {
  assert.equal(F.fmtAfstand(347), '350 m');
  assert.equal(F.fmtAfstand(1234), '1,2 km');
});

test('kaartpagina: lege plek voor het blok en alleen tonen bij die speeltuin', () => {
  assert.ok(kaart.includes('<div class="sec stinfo" id="stInfo" hidden></div>'), 'de functie vervangt precies deze regel');
  assert.ok(kaart.includes("if(si.dataset.id)si.hidden=si.dataset.id!==String(p.id)"));
  for (const o of ['<h2 id="cs" tabindex="-1"></h2>', '<div class="wk" id="cw"></div>']) {
    assert.ok(kaart.includes(o), o); assert.ok(fn.includes(`'${o}'`), o);
  }
});

test('beschrijving voor zoekmachines en AI is dezelfde tekst als in het blok', () => {
  const t = F.overTekst(d.speeltuinen[0], d);
  assert.equal(t, 'Speeltuin Ereprijs ligt in de wijk Berggierslanden in Meppel. Het is een grote speeltuin van ongeveer 1.470 m² met 3 schommels, een glijbaan en een zandbak.');
  const a = F.alinea(d.speeltuinen[0], d);
  assert.ok(a.startsWith(t + ' '), 'de alinea begint met waar hij ligt en wat er staat');
  assert.ok(F.infoBlok(d.speeltuinen[0], d, 'meppel').includes('<p>' + a + '</p>'));
  assert.ok(fn.includes('description: alinea(p, d)'));
});

// AEO (14 dec 2026): één alinea die op zichzelf te lezen is, alleen uit gegevens die er echt zijn
test('alinea: ligging, wat er staat, dichtstbijzijnde speeltuin en aantallen in wijk en plaats', () => {
  const a = F.alinea(d.speeltuinen[0], { ...d, n: 112 });
  assert.equal(a, 'Speeltuin Ereprijs ligt in de wijk Berggierslanden in Meppel. Het is een grote speeltuin van ongeveer 1.470 m² met 3 schommels, een glijbaan en een zandbak. ' +
    'De dichtstbijzijnde andere speeltuin is Speeltuin Mensinge, op 500 m. In Berggierslanden staan 2 speeltuinen op de kaart van Speeltuinjacht, in heel Meppel 112.');
  assert.ok(F.woorden(a) >= 40 && F.woorden(a) <= 62, String(F.woorden(a)));
});

test('alinea wordt korter als gegevens ontbreken, zonder opvulling', () => {
  // geen wijk, geen grootte, geen toestellen: alleen wat uit de kaart zelf volgt
  const kaal = { naam: 'Meppel', n: 2, speeltuinen: [{ id: 0, lat: 52.69181, lon: 6.20008, s: 'Tulpenstraat', w: 'Meppel', n: 'Speeltuin Tulpenstraat' },
    { id: 1, lat: 52.6890, lon: 6.2000, s: 'Brocades', w: 'Meppel', n: 'Speeltuin Brocades' }] };
  assert.equal(F.alinea(kaal.speeltuinen[0], kaal), 'Speeltuin Tulpenstraat ligt in Meppel. De dichtstbijzijnde andere speeltuin is Speeltuin Brocades, op 310 m. In Meppel staan 2 speeltuinen op de kaart van Speeltuinjacht.');
  // de enige speelplek van een plaats: alleen de ligging
  const een = { naam: 'Echten', speeltuinen: [{ id: 3, lat: 52.7, lon: 6.4, s: 'Onbekende straat', w: 'Echten' }] };
  assert.equal(F.alinea(een.speeltuinen[0], een), 'Speeltuin zonder straatnaam ligt in Echten.');
});

test('alinea: kenmerken uit de gegevens, niet dubbel met de toestellen, en andere plekken met hun categorie', () => {
  const dd = { naam: 'Zwolle', n: 3, speeltuinen: [
    { id: 1, lat: 52.5, lon: 6.1, s: 'Wipstrikpark', w: 'Wipstrik', n: 'Speeltuin Wipstrikpark', b: 1, ts: { sandpit: 1 }, e: { zb: 1, kb: 1, bk: 1, rs: 1 } },
    { id: 2, lat: 52.501, lon: 6.1, s: 'Vechtstraat', w: 'Wipstrik', n: 'Speeltuin Vechtstraat', nieuw: 1 },
    { id: 3, lat: 52.502, lon: 6.1, s: 'Trapveldje', w: 'Trapveldje', t: 'tv', nm: 'Trapveldje Oost' },
    { id: 4, lat: 52.51, lon: 6.1, s: 'Elders', w: 'Assendorp', n: 'Speeltuin Elders' }] };
  const a = F.alinea(dd.speeltuinen[0], dd);
  assert.ok(a.includes('Er is een zandbak. Er is ook een kabelbaan en een bankje.'), a);
  assert.ok(a.includes('Deze plek staat op de kaart als speelbos.') && a.includes('Volgens OpenStreetMap is de speeltuin bereikbaar met een rolstoel.'), a);
  assert.ok(a.includes('In Wipstrik staan 2 speeltuinen op de kaart van Speeltuinjacht, in heel Zwolle 3.'), a);
  assert.ok(F.alinea(dd.speeltuinen[1], dd).includes('Deze plek is aangedragen door een ouder en na bevestiging op de kaart gezet.'));
  const t = F.alinea(dd.speeltuinen[2], dd);
  assert.equal(t, 'Trapveldje Oost ligt in Zwolle. Op de kaart staat deze plek in de categorie Trapveldje. De dichtstbijzijnde speeltuin is Speeltuin Vechtstraat, op 110 m. In Zwolle staan 3 speeltuinen op de kaart van Speeltuinjacht.');
  assert.ok(!t.includes('andere speeltuin'), 'een trapveldje is zelf geen speeltuin');
});

test('alinea blijft rond de 60 woorden: wat er niet meer bij past, vervalt', () => {
  const veel = { naam: 'Alphen aan den Rijn', n: 240, speeltuinen: [
    { id: 1, lat: 52.1, lon: 4.6, s: 'Burgemeester Visserpark', w: 'Kerk en Zanen', nm: 'Natuurspeeltuin Burgemeester Visserpark aan de Rijn', g: 3, m2: 5210, b: 1,
      ts: { swing: 4, slide: 2, climbingframe: 3, seesaw: 2, springy: 5, roundabout: 1 }, e: { zb: 1, wa: 1, kb: 1, bk: 1, rs: 1 } },
    { id: 2, lat: 52.101, lon: 4.6, s: 'Preludeweg', w: 'Kerk en Zanen', n: 'Speeltuin Preludeweg' }] };
  const a = F.alinea(veel.speeltuinen[0], veel);
  assert.ok(F.woorden(a) <= 62, F.woorden(a) + ': ' + a);
  assert.ok(a.endsWith('.'), 'hele zinnen, niet afgekapt');
});

test('wijzigingsdatum van de speeltuin komt uit data.json (veld gw van gen_site.py)', () => {
  const gw = { p: '2026-12-14', s: { '2026-12-14': [4, 9], '2027-01-10': [12] } };
  assert.equal(F.datumGewijzigd({ id: 12 }, { gw }), '2027-01-10');
  assert.equal(F.datumGewijzigd({ id: 4 }, { gw }), '2026-12-14');
  assert.equal(F.datumGewijzigd({ id: 99 }, { gw }), null, 'onbekend nummer: geen datum');
  assert.equal(F.datumGewijzigd({ id: 4 }, {}), null, 'oude bouw of klaarstaande plaats: geen datum');
  assert.ok(fn.includes('if (gewijzigd) ld.dateModified = gewijzigd;'), 'zonder datum geen dateModified');
});
