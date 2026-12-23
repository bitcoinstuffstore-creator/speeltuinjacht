// Regressietests voor het filter 'Alles behalve speeltuinen' (17 september 2026).
// Leest de echte CATDIM en CATS_DEF uit template_v2.html, dus een wijziging daar raakt deze test meteen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { filterLijst } = require('./hulp.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');

const mCat = /const CATDIM=\{[\s\S]*?\};/.exec(html);
assert.ok(mCat, 'CATDIM ontbreekt in template_v2.html');
const CATDIM = new Function(mCat[0] + ' return CATDIM;')();

const mDef = /const CATS_DEF=\[[\s\S]*?\n\];/.exec(html);
assert.ok(mDef, 'CATS_DEF ontbreekt in template_v2.html');
const CATS_DEF = new Function(mDef[0] + ' return CATS_DEF;')();

// 1 gewone speeltuin, 1 speelbos (geen soort, telt dus als speeltuin), en drie plekken met een soort
const P = [
  { id: 1, w: 'Oost' },
  { id: 2, w: 'Oost', b: 1 },
  { id: 3, w: 'West', t: 'tv' },
  { id: 4, w: 'West', t: 'zw' },
  { id: 5, w: 'Zuid', t: 'w' },
];

test('alles behalve speeltuinen geeft precies de plekken met een soort', () => {
  assert.deepEqual(filterLijst(P, {}, '__alles', CATDIM).map(p => p.id), [3, 4, 5]);
});

test('een speelbos telt als speeltuin en valt er dus buiten', () => {
  assert.equal(CATDIM.__alles(P[1]), false);
  assert.deepEqual(filterLijst(P, {}, '__bos', CATDIM).map(p => p.id), [2]);
});

test('zonder plekken met een soort blijft de keuze leeg, dan hoort de knop te verdwijnen', () => {
  const alleenSpeeltuinen = [{ id: 1, w: 'Oost' }, { id: 2, w: 'Oost', b: 1 }];
  assert.equal(filterLijst(alleenSpeeltuinen, {}, '__alles', CATDIM).length, 0);
});

test('de knop en het filter gebruiken dezelfde test', () => {
  const def = CATS_DEF.find(c => c.key === '__alles');
  assert.ok(def, "CATS_DEF mist de knop '__alles'");
  assert.equal(def.combi, true, 'de knop moet combi:true houden, anders verdwijnt hij niet bij één soort');
  for (const p of P) assert.equal(def.test(p), CATDIM.__alles(p), `knop en filter verschillen bij id ${p.id}`);
});

// de regels uit fOpties die bepalen welke knoppen verschijnen, letterlijk uit de template
const mChips = /let cats=CATS_DEF[\s\S]*?if\(cats\.filter\(c=>!c\.combi&&!c\.basis\)\.length<2\)cats=cats\.filter\(c=>!c\.combi\);/.exec(html);
assert.ok(mChips, 'de knoppenregels uit fOpties zijn niet gevonden');
const knoppen = new Function('CATS_DEF', 'P', mChips[0] + ' return cats.map(c=>c.key);');

test('de knop verschijnt vanaf twee soorten en verdwijnt daaronder', () => {
  const geen = [{ id: 1, w: 'Oost' }];
  const een = [{ id: 1, w: 'Oost' }, { id: 2, w: 'Oost', t: 'tv' }];
  const twee = [{ id: 1, w: 'Oost' }, { id: 2, w: 'Oost', t: 'tv' }, { id: 3, w: 'West', t: 'zw' }];
  assert.deepEqual(knoppen(CATS_DEF, geen), []);
  assert.deepEqual(knoppen(CATS_DEF, een), ['__speel', '__trap']);
  assert.deepEqual(knoppen(CATS_DEF, twee), ['__speel', '__alles', '__trap', '__zwem']);
  // een speelbos is een soort op zichzelf: samen met een trapveldje zijn dat er twee
  const bosEnTrap = [{ id: 1, w: 'Oost', b: 1 }, { id: 2, w: 'Oost', t: 'tv' }];
  assert.deepEqual(knoppen(CATS_DEF, bosEnTrap), ['__speel', '__alles', '__bos', '__trap']);
});

// alleen speeltuinen (23 december 2026)
test('de keuze Speeltuin geeft de speeltuinen en speelbossen, en is precies het tegendeel van alles behalve speeltuinen', () => {
  assert.deepEqual(filterLijst(P, {}, '__speel', CATDIM).map(p => p.id), [1, 2]);
  const def = CATS_DEF.find(c => c.key === '__speel');
  assert.ok(def && def.basis, 'basis:true houdt hem buiten de telling van soorten');
  for (const p of P) { assert.equal(def.test(p), CATDIM.__speel(p)); assert.notEqual(CATDIM.__speel(p), CATDIM.__alles(p)); }
});

// welke laag de speldjes krijgt: de groepenlaag of de losse laag. Functie letterlijk uit de template.
const mSync = /function syncLayers\(\)\{[\s\S]*?\n\}/.exec(html);
assert.ok(mSync, 'syncLayers is niet gevonden in template_v2.html');
function verdeel(filter, lijst) {
  const cluster = { in: [], clearLayers() { this.in = []; }, addLayers(ms) { this.in.push(...ms); }, refreshClusters() {} };
  const losse = { in: [], clearLayers() { this.in = []; }, addLayer(m) { this.in.push(m); } };
  const markers = {};
  for (const p of lijst) markers[p.id] = 'pin' + p.id;
  new Function('zichtbaar', 'cluster', 'losse', 'markers', 'filter', 'laagSleutel',
    mSync[0] + ' syncLayers();')(() => lijst, cluster, losse, markers, filter, '');
  return { groepen: cluster.in, los: losse.in };
}

test('bij een soortkeuze verdwijnen de groepsrondjes en zie je de plekken zelf', () => {
  const l = [{ id: 3, t: 'tv' }, { id: 4, t: 'zw' }];
  const uit = verdeel('__alles', l);
  assert.deepEqual(uit.los, ['pin3', 'pin4']);
  assert.deepEqual(uit.groepen, [], 'met een soortkeuze mag er niets in de groepenlaag zitten');
  assert.deepEqual(verdeel('__trap', [{ id: 3, t: 'tv' }]).los, ['pin3']);
  assert.deepEqual(verdeel('__wil', [{ id: 1 }]).los, ['pin1']);
  // alleen speeltuinen zijn er vaak honderden: die blijven in groepjes, net als zonder keuze
  assert.deepEqual(verdeel('__speel', [{ id: 1 }, { id: 2 }]).groepen, ['pin1', 'pin2']);
});

test('zonder keuze en bij een wijk blijven de groepsrondjes gewoon werken', () => {
  const l = [{ id: 1, w: 'Oost' }, { id: 2, w: 'Oost' }];
  const geen = verdeel(null, l);
  assert.deepEqual(geen.groepen, ['pin1', 'pin2']);
  assert.deepEqual(geen.los, [], 'zonder keuze hoort de losse laag leeg te blijven');
  const wijk = verdeel('Oost', l);
  assert.deepEqual(wijk.groepen, ['pin1', 'pin2']);
  assert.deepEqual(wijk.los, []);
});

test('de losse soorten blijven werken naast de nieuwe knop', () => {
  assert.deepEqual(filterLijst(P, {}, '__trap', CATDIM).map(p => p.id), [3]);
  assert.deepEqual(filterLijst(P, {}, '__zwem', CATDIM).map(p => p.id), [4]);
  assert.deepEqual(filterLijst(P, {}, '__water', CATDIM).map(p => p.id), [5]);
  assert.deepEqual(filterLijst(P, {}, 'Oost', CATDIM).map(p => p.id), [1, 2]);
  assert.equal(filterLijst(P, {}, null, CATDIM).length, 5);
});

// de tekst op de knop bovenin, letterlijk uit de template
const mKnop = /function knopNaam\([^)]*\)\{[^\n]*\}/.exec(html);
assert.ok(mKnop, 'knopNaam is niet gevonden in template_v2.html');
const knopNaam = new Function(mKnop[0] + ' return knopNaam;')();

// bouwbrief UI 8 okt 2026: zonder keuze heet de knop overal Filters (het paneel heet 'Kies een speelplek')
test('zonder keuze heet de knop Filters, met een keuze staat die keuze erop', () => {
  assert.equal(knopNaam(null, true, 'Alle wijken'), 'Filters');
  assert.equal(knopNaam(null, false, 'Alle wijken'), 'Filters');
  // met een keuze staat die keuze op de knop, wat het ook is
  assert.equal(knopNaam('Oosterboer', true, 'Oosterboer'), 'Oosterboer');
  assert.equal(knopNaam('__trap', true, 'Trapveldje'), 'Trapveldje');
});

test('bezocht is een eigen keuze (ingang vanuit Onze verzameling)', () => {
  const st = { 1: { v: true }, 4: { v: true } };
  assert.deepEqual(filterLijst(P, st, '__v', CATDIM).map(p => p.id), [1, 4]);
  assert.deepEqual(filterLijst(P, {}, '__v', CATDIM), []);
});
