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
  stuk('const esc', '/*INFO*/') + /\/\*INFO\*\/([\s\S]*?)\/\*\/INFO\*\//.exec(fn)[1] + '; return {infoBlok,overTekst,fmtAfstand,toestellen};')();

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
  assert.ok(F.infoBlok(d.speeltuinen[0], d, 'meppel').includes('<p>' + t + '</p>'));
  assert.ok(fn.includes('description: overTekst(p, d)'));
});
