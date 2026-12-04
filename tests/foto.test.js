// Fototerugblik (9 okt 2026): op een rustig moment om een foto vragen, nooit op de dag van het bezoek zelf,
// alleen voor speeltuinen uit de afgelopen week zonder foto, en elke speeltuin maar één keer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const dag = /function dagIso\(d\)\{[^\n]*\}/.exec(html);
const kand = /const DAGNAAM=[^\n]*\nfunction fotoKandidaat\([\s\S]*?\n\}\nfunction dagWoord\([\s\S]*?\n\}/.exec(html);
assert.ok(dag && kand, 'dagIso, fotoKandidaat of dagWoord ontbreekt');
const { fotoKandidaat, dagWoord } = new Function(dag[0] + kand[0] + '; return {fotoKandidaat,dagWoord};')();

const P = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, weg: true }];
const V = '2026-10-10';   // een zaterdag

test('nooit op de dag van het bezoek zelf: dan sta je nog in de speeltuin', () => {
  assert.equal(fotoKandidaat(P, { 1: { v: true, d: V } }, {}, [], V), null);
});

test('de meest recente speeltuin van de afgelopen week zonder foto', () => {
  const st = { 1: { v: true, d: '2026-10-08' }, 2: { v: true, d: '2026-10-09' }, 3: { v: true, d: '2026-10-01' } };
  assert.equal(fotoKandidaat(P, st, {}, [], V).id, 2);
  assert.equal(fotoKandidaat(P, st, { 2: { f: 1 } }, [], V).id, 1, 'met een foto vragen we het niet');
  assert.equal(fotoKandidaat(P, st, {}, [2, 1], V), null, 'gevraagd is gevraagd; ouder dan zes dagen telt niet');
});

test('weggemelde plekken en bezoeken zonder datum doen niet mee', () => {
  assert.equal(fotoKandidaat(P, { 4: { v: true, d: '2026-10-09' }, 1: { v: true } }, {}, [], V), null);
});

test('gisteren heet gisteren, verder de naam van de dag', () => {
  assert.equal(dagWoord('2026-10-09', V), 'gisteren');
  assert.equal(dagWoord('2026-10-07', V), 'woensdag');
});
