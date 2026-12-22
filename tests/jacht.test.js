// Jacht met groepscode (26 nov 2026, advies Fable spoor C): regels van de API (functions/api, blok JACHT)
// en van de kaartpagina (template_v2.html, blok JACHTREGELS) los getest.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');
const ma = /\/\*JACHT\*\/([\s\S]*?)\/\*\/JACHT\*\//.exec(api);
const A = new Function(ma[1] + '; return {JACHT_RE,jachtCode,jachtNieuw,jachtTel,jachtOpenbaar,jachtTtl};')();
const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*JACHTREGELS\*\/([\s\S]*?)\/\*\/JACHTREGELS\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {jachtStap};')();

const goed = { p: 'meppel', naam: '  Groep 5 <b>De Wissel</b> ', doel: 5, eind: '2026-12-18' };

test('code: zes tekens zonder I, O, 0 en 1', () => {
  for (let i = 0; i < 200; i++) assert.match(A.jachtCode(), A.JACHT_RE);
  assert.ok(!A.JACHT_RE.test('ABCDE1') && !A.JACHT_RE.test('ABCDEO') && !A.JACHT_RE.test('abcdef'));
});

test('nieuwe jacht: naam opgeschoond, grenzen bewaakt', () => {
  const r = A.jachtNieuw(goed, '2026-11-26');
  assert.equal(r.doc.naam, 'Groep 5 bDe Wissel/b');
  assert.equal(r.doc.start, '2026-11-26');
  assert.ok(A.jachtNieuw({ ...goed, doel: 0 }, '2026-11-26').error);
  assert.ok(A.jachtNieuw({ ...goed, doel: 51 }, '2026-11-26').error);
  assert.ok(A.jachtNieuw({ ...goed, eind: '2026-11-26' }, '2026-11-26').error, 'eind vandaag kan niet');
  assert.ok(A.jachtNieuw({ ...goed, eind: '2027-04-01' }, '2026-11-26').error, 'meer dan 120 dagen');
  assert.ok(A.jachtNieuw({ ...goed, eind: '18-12-2026' }, '2026-11-26').error);
  assert.ok(A.jachtNieuw({ ...goed, naam: ' ' }, '2026-11-26').error);
  assert.ok(A.jachtNieuw({ ...goed, p: '../x' }, '2026-11-26').error);
  // jachtTtl rekent vanaf de echte datum van vandaag, dus de einddatum hier ook (vaste datum liep op 18-12-2026 af)
  const overMaand = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  assert.ok(A.jachtTtl(overMaand) > 90 * 86400);
});

test('tellen: meedoen, afvinken, weghalen en doel', () => {
  let d = A.jachtNieuw(goed, '2026-11-26').doc;
  d = A.jachtTel(d, { e: 'doe' }, '2026-11-27').doc;
  d = A.jachtTel(d, { e: 'tel', id: 12, d: 1 }, '2026-11-27').doc;
  d = A.jachtTel(d, { e: 'tel', id: '12', d: 1, gehaald: true }, '2026-11-27').doc;
  d = A.jachtTel(d, { e: 'tel', id: '40', d: 1 }, '2026-11-27').doc;
  let o = A.jachtOpenbaar(d, '2026-11-27');
  assert.deepEqual([o.deelnemers, o.bezoeken, o.speeltuinen, o.gehaald, o.dagen, o.afgelopen], [1, 3, 2, 1, 21, false]);
  d = A.jachtTel(d, { e: 'tel', id: '40', d: -1, gehaald: false }, '2026-11-27').doc;
  o = A.jachtOpenbaar(d, '2026-11-27');
  assert.deepEqual([o.bezoeken, o.speeltuinen, o.gehaald], [2, 1, 0]);
  d = A.jachtTel(d, { e: 'tel', id: '99', d: -1 }, '2026-11-27').doc;   // nooit onder nul
  assert.equal(A.jachtOpenbaar(d, '2026-11-27').bezoeken, 1);
  assert.ok(A.jachtTel(d, { e: 'tel', id: 'x' }, '2026-11-27').error);
  assert.ok(A.jachtTel(d, { e: 'doe' }, '2026-12-19').error, 'na de einddatum telt niets meer');
  assert.equal(A.jachtOpenbaar(d, '2026-12-19').afgelopen, true);
});

test('kaartpagina: elke speeltuin één keer per toestel, doel precies één keer', () => {
  let st = { c: 'K7Q2P9', ids: [] };
  const stap = (id, v) => { const r = K.jachtStap(st, id, v, 2); st = r.st; return r.post; };
  assert.deepEqual(stap(3, true), { e: 'tel', id: '3', d: 1 });
  assert.equal(stap(3, true), null, 'zelfde speeltuin telt niet twee keer');
  assert.deepEqual(stap(8, true), { e: 'tel', id: '8', d: 1, gehaald: true });
  assert.deepEqual(stap(9, true), { e: 'tel', id: '9', d: 1 }, 'boven het doel geen tweede keer gehaald');
  assert.deepEqual(stap(9, false), { e: 'tel', id: '9', d: -1 });
  assert.deepEqual(stap(8, false), { e: 'tel', id: '8', d: -1, gehaald: false });
  assert.equal(stap(5, false), null, 'weghalen van iets dat niet meetelde');
  assert.deepEqual(st.ids, ['3']);
});
