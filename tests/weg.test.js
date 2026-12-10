// Melden dat een speelplek er niet meer is (20 september 2026, Mario).
// Kern: één melding haalt nooit iets weg, en wegstemmen levert nooit punten op.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {PT,puntenTel,scoreOverzicht,hulpPunten};')();
const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');

const P = [{ id: '1' }, { id: '2' }, { id: '3', t: 'sk' }];
const gezien = (...ids) => Object.fromEntries(ids.map((i) => [i, { v: true }]));

test('een plek die weg is telt niet meer mee, ook niet als je er geweest bent', () => {
  const alles = K.puntenTel(P, gezien('1', '2'), 0);
  assert.equal(alles.punten, 2 * K.PT.speeltuin);

  const metWeg = K.puntenTel([{ id: '1' }, { id: '2', weg: true }], gezien('1', '2'), 0);
  assert.equal(metWeg.n, 1, 'de weggehaalde speeltuin telt niet meer mee');
  assert.equal(metWeg.punten, K.PT.speeltuin);
});

test('een nieuwe soort die weg is geeft ook geen ontdekbonus meer', () => {
  const zonder = K.puntenTel([{ id: '3', t: 'sk', weg: true }], gezien('3'), 0);
  assert.equal(zonder.punten, 0);
  assert.equal(zonder.soorten, 0);
});

test('melden levert 25 punten op en bevestigen 10', () => {
  assert.equal(K.PT.gemeld, 25);
  assert.equal(K.PT.bevestigd, 10);
  assert.ok(K.PT.toegevoegd > K.PT.gemeld, 'iets toevoegen is meer werk dan iets melden');
  assert.equal(K.hulpPunten({ gemeld: 2 }), 2 * K.PT.gemeld);
});

test('het scoreoverzicht telt de meldingen mee in het totaal', () => {
  const hulp = { toegevoegd: 1, bevestigd: 2, gemeld: 1 };
  const o = K.scoreOverzicht(P, gezien('1'), 0, 2, hulp);
  const som = o.delen.speeltuin + o.delen.wijk + o.delen.plek + o.delen.soort
    + o.delen.toegevoegd + o.delen.bevestigd + o.delen.gemeld;
  assert.equal(som, o.punten);
  assert.equal(o.hulp, K.PT.toegevoegd + 2 * K.PT.bevestigd + K.PT.gemeld);
});

test('de server zet een melding pas op weg na twee ouders', () => {
  assert.match(api, /if \(\(w\.ja \|\| 0\) >= 2\) w\.st = 'ok';/, 'één stem mag nooit genoeg zijn');
  assert.match(api, /st: 'wacht', ja: 1, nee: 0/, 'de melder zelf telt als de eerste ja');
});

test('twee keer "hij is er gewoon" laat de melding vervallen', () => {
  assert.match(api, /const uit = \(w\.nee \|\| 0\) >= 2;/);
  assert.match(api, /lijst\.filter\(\(x\) => x\.id !== id\)/);
});

test('de publieke lijst verraadt niets over wie iets meldde', () => {
  const m = /seg\[1\] === 'weg' && request\.method === 'GET'[\s\S]*?return J\(([^;]*)\);/.exec(api);
  assert.ok(m, 'de publieke weg-lijst ontbreekt');
  assert.match(m[1], /id: w\.id, st: w\.st, ja: w\.ja \|\| 0, nee: w\.nee \|\| 0/);
  assert.ok(!/door|ip|toestel/i.test(m[1]), 'er hoort niets persoonlijks in te staan');
});

test('op de kaart geeft alleen een ja punten, nooit een nee', () => {
  const m = /const b=e\.target\.closest\('\[data-weg\]'\); if\(!b\)return;([\s\S]*?)\n\}\);/.exec(kaart);
  assert.ok(m, 'de afhandeling van het bevestigen ontbreekt');
  assert.match(m[1], /if\(stem==='ja'&&uit&&!puntWegBev\.includes\(id\)\)/);
});

test('de melder krijgt zijn punten pas als het bevestigd is', () => {
  assert.match(kaart, /if\(w\.st==='ok'&&mijnWeg\.includes\(w\.id\)&&!puntWeg\.includes\(w\.id\)\)/);
});

test('een bevestigde melding haalt de plek uit de wijk, maar niet van de kaart', () => {
  const m = /function wegPas\(id,st,r\)\{([\s\S]*?)\n\}/.exec(kaart);   // r sinds 9 dec 2026 (niet openbaar), zie nooitopenbaar.test.js
  assert.ok(m, 'wegPas ontbreekt');
  assert.match(m[1], /if\(weg&&!p\.t\)\{uit\(PW\)/, 'uit de noemer van Speeltuinkampioen en de wijk');
  assert.ok(!/markers\[id\]\.remove|map\.removeLayer/.test(m[1]), 'het speldje blijft staan, het wordt alleen grijs');
});

test('Mario kan elke melding terugdraaien', () => {
  assert.match(api, /seg\[1\] === 'wegmelding' && request\.method === 'POST'/);
  assert.match(api, /\['terug', 'ok'\]\.includes\(b\.actie\)/);
  const stats = fs.readFileSync(path.join(__dirname, '..', 'stats2_template.html'), 'utf8');
  assert.match(stats, /wgterug/, 'de knop Terugdraaien hoort op de statistiekpagina');
  assert.match(stats, /stats\/wegmeldingen\?key=/, 'en de pagina haalt de meldingen op');
});

test('een plek die weg is kun je niet meer afvinken', () => {
  assert.match(kaart, /document\.getElementById\('cgeweest'\)\.hidden=!!p\.weg/,
    'anders krijg je een vinkje dat geen punten oplevert');
});
