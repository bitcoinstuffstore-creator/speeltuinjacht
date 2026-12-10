// Regressietests voor de lijstweergave en de lege bewaarlijst (15 sep 2026).
// Draaien: node --test tests/  (geen extra pakketten nodig). Leest het blok /*TESTBAAR*/ uit template_v2.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const m = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(html);
assert.ok(m, 'TESTBAAR-blok ontbreekt in template_v2.html');
const { lijstTeksten, leegTekst, filterLijst, LIJST_STAP } = new Function(m[1] + '; return {lijstTeksten, leegTekst, filterLijst, LIJST_STAP};')();

test('meer tonen: status en knop volgen zichtbaar, totaal en stap', () => {
  assert.equal(LIJST_STAP, 40);
  assert.deepEqual(lijstTeksten(111, 40, 40), { status: '40 van 111 plekken zichtbaar', knop: 'Toon 40 volgende plekken' });
  assert.deepEqual(lijstTeksten(111, 80, 40), { status: '80 van 111 plekken zichtbaar', knop: 'Toon de laatste 31 plekken' });
  assert.deepEqual(lijstTeksten(111, 120, 40), { status: '111 van 111 plekken zichtbaar', knop: null });
  assert.deepEqual(lijstTeksten(36, 40, 40), { status: '36 van 36 plekken zichtbaar', knop: null });
  assert.deepEqual(lijstTeksten(41, 40, 40), { status: '40 van 41 plekken zichtbaar', knop: 'Toon de laatste 1 plek' });
  assert.deepEqual(lijstTeksten(1, 40, 40), { status: '1 van 1 plek zichtbaar', knop: null });
});

test('lege bewaarlijst: eigen melding, geen stille terugval naar alles', () => {
  assert.equal(leegTekst('__wil', 0), 'Je hebt nog geen speelplekken bewaard.');
  assert.equal(leegTekst('__wil', 2), null);
  assert.equal(leegTekst('Oosterboer', 0), 'Geen speelplekken met deze filters.');
  assert.equal(leegTekst('__v', 0), 'Jullie hebben hier nog geen speelplekken bezocht.');
  assert.equal(leegTekst(null, 95), null);
});

test('selectie: bewaarfilter geeft precies de bewaarde plekken, ook bij nul', () => {
  const P = [{ id: 1, w: 'Oost' }, { id: 2, w: 'Oost' }, { id: 3, w: 'West' }, { id: 4, w: 'West', t: 'tv' }];
  const store = { 2: { w: true }, 3: { v: true, f: true } };
  const CAT = { __wil: (p, st) => (!!st[p.id]?.w && !st[p.id]?.v) || (!!st[p.id]?.f && !!st[p.id]?.v) };
  assert.deepEqual(filterLijst(P, store, '__wil', CAT).map(p => p.id), [2, 3]);
  assert.deepEqual(filterLijst(P, store, 'Oost', CAT).map(p => p.id), [1, 2]);
  assert.equal(filterLijst(P, store, null, CAT).length, 4);
  // enige bewaarde plek weghalen: lijst wordt leeg, het filter blijft __wil en de tekst zegt dat eerlijk
  delete store[2].w; delete store[3].f;
  const leeg = filterLijst(P, store, '__wil', CAT);
  assert.equal(leeg.length, 0);
  assert.equal(leegTekst('__wil', leeg.length), 'Je hebt nog geen speelplekken bewaard.');
  // meerdere bewaard, één weghalen: de rest blijft staan
  store[1] = { w: true }; store[2] = { w: true };
  delete store[1].w;
  assert.deepEqual(filterLijst(P, store, '__wil', CAT).map(p => p.id), [2]);
});
