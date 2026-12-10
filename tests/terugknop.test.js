// Terugknop sluit eerst wat open staat (25 nov 2026, advies Fable punt 4): maakTerug uit het TESTBAAR-blok
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const m = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(html);
const { maakTerug } = new Function(m[1] + '; return {maakTerug};')();

// nep-geschiedenis: een stapel adressen; back() geeft net als de browser later een popstate
function opzet(start) {
  const st = [{ s: null, u: start }]; let i = 0, pops = [];
  const h = {
    pushState(s, _, u) { st.splice(i + 1); st.push({ s, u }); i++; },
    replaceState(s, _, u) { st[i] = { s, u }; },
    back() { if (i > 0) { i--; pops.push(1); } },
    href: () => st[i].u, state: () => st[i].s,
  };
  const open = new Set(); const later = [];
  const T = maakTerug(h, () => open.size > 0, () => { const l = [...open].pop(); open.delete(l); T.dicht(); }, f => later.push(f));
  const draai = () => { while (later.length) later.shift()(); while (pops.length) { pops.shift(); T.pop(); } };
  const terug = () => { h.back(); pops.shift(); const r = T.pop(); draai(); return r; };
  return { h, st, get i() { return i; }, open, T, draai, terug };
}

test('terug sluit de kaart en blijft op de pagina', () => {
  const o = opzet('/meppel/');
  o.open.add('kaart'); o.T.open(); o.T.zetUrl('/meppel/#s=12'); o.draai();
  assert.equal(o.st.length, 2); assert.equal(o.h.href(), '/meppel/#s=12');
  assert.equal(o.terug(), true);
  assert.equal(o.open.size, 0); assert.equal(o.i, 0); assert.equal(o.h.href(), '/meppel/');
  assert.equal(o.T.actief, false);
});

test('zelf sluiten haalt de wachtstap weg, zonder iets dubbel te sluiten', () => {
  const o = opzet('/meppel/');
  o.open.add('kaart'); o.T.open(); o.draai();
  o.open.delete('kaart'); o.T.dicht(); o.draai();
  assert.equal(o.i, 0); assert.equal(o.T.actief, false);
  // volgende terug is weer gewoon de pagina verlaten
  assert.equal(o.T.pop(), false);
});

test('wisselen van venster kost geen extra stap', () => {
  const o = opzet('/meppel/');
  o.open.add('uitleg'); o.T.open();
  o.open.delete('uitleg'); o.T.dicht(); o.open.add('filters'); o.T.open(); o.draai();
  assert.equal(o.st.length, 2); assert.equal(o.T.actief, true);
});

test('venster boven kaart: terug sluit eerst het venster, dan de kaart', () => {
  const o = opzet('/meppel/');
  o.open.add('kaart'); o.T.open(); o.open.add('gezin'); o.T.open(); o.draai();
  o.terug(); assert.deepEqual([...o.open], ['kaart']); assert.equal(o.T.actief, true);
  o.terug(); assert.equal(o.open.size, 0); assert.equal(o.T.actief, false); assert.equal(o.i, 0);
});

test('adreswijziging tijdens een open venster blijft staan na terug', () => {
  const o = opzet('/meppel/');
  o.open.add('filters'); o.T.open(); o.T.zetUrl('/meppel/?wijk=Oost'); o.draai();
  o.terug();
  assert.equal(o.h.href(), '/meppel/?wijk=Oost');
});
