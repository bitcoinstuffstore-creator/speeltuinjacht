// Leeftijdsfilter (9 okt 2026): verschijnt pas als genoeg speeltuinen in een plaats een leeftijdstip van ouders hebben,
// zodat de filter nergens '0 plekken' belooft. Leest de echte code uit template_v2.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const heeft = /function heeftKenmerk\(p,idx,veld\)\{[\s\S]*?\n\}/.exec(html);
const blok = /const LEEFTIJD_MIN=[\s\S]*?function leeftijdOpties\(lijst,idx\)\{[\s\S]*?\n\}/.exec(html);
assert.ok(heeft && blok, 'heeftKenmerk of het leeftijdsblok ontbreekt');
const { leeftijdOpties, LEEFTIJD_MIN } = new Function('let IDX={};' + heeft[0] + blok[0] +
  '; return {leeftijdOpties:(l,i)=>{IDX=i;return leeftijdOpties(l,i)},LEEFTIJD_MIN};')();

const P = Array.from({ length: 8 }, (_, i) => ({ id: i + 1 }));
const tips = n => Object.fromEntries(P.slice(0, n).map(p => [p.id, { w: { a2: 1, ...(p.id === 1 ? { a0: 1 } : {}) } }]));

test('te weinig leeftijdstips: geen leeftijdsblok', () => {
  assert.deepEqual(leeftijdOpties(P, tips(LEEFTIJD_MIN - 1)), []);
});

test('genoeg tips: alleen de leeftijden die voorkomen, met het juiste aantal', () => {
  const o = leeftijdOpties(P, tips(LEEFTIJD_MIN));
  assert.deepEqual(o.map(c => [c.key, c.lijst.length]), [['__a0', 1], ['__a2', LEEFTIJD_MIN]]);
});

test('de filter kent dezelfde sleutels als de kaart', () => {
  const cat = /const CATDIM=\{[\s\S]*?\};/.exec(html)[0];
  for (const k of ['__a0', '__a2', '__a6']) assert.ok(cat.includes(k + ':'), `${k} ontbreekt in CATDIM`);
  assert.match(html, /id="fLftSec" hidden/);
});
