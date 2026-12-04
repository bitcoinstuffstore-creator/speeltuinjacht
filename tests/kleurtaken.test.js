// Kleurtaken (screening 9 okt 2026): elke kleur één taak, zodat de site niet 'her en der' van kleur wisselt.
// Oranje = doen en het spel, groen = gedaan, geel = bewaard, nachtblauw = tekst. Zie huisstijl.html.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const lees = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const sjabloon = lees('template_v2.html');
const css = [...sjabloon.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');

test('de kleurtaken staan beschreven in huisstijl.html', () => {
  assert.match(lees('huisstijl.html'), /Kleurtaken[\s\S]*oranje[\s\S]*groen[\s\S]*geel[\s\S]*nachtblauw/);
});

test('geen balk loopt meer van oranje naar groen', () => {
  assert.doesNotMatch(css, /linear-gradient\(90deg,var\(--accent\),var\(--done\)\)/);
});

test('een knop met witte tekst is nooit groen: knoppen zijn oranje', () => {
  const groen = [...css.matchAll(/([^{}]+)\{[^{}]*background:var\(--done\);color:(#fff|#FFF|var\(--knop-ink\))/g)].map(m => m[1].trim());
  assert.deepEqual(groen, [], `groene knoppen: ${groen.join(', ')}`);
});

test('voortgangsbalken zijn oranje onderweg en groen als ze vol zijn', () => {
  for (const sel of ['.vdoel .vbar i', '.doel .dbar i', '.wopt .mbar i', '.vwlijst .mbar i']) {
    const regel = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{[^}]*background:var\\(--knop\\)');
    assert.match(css, regel, `${sel} is niet oranje`);
  }
  assert.match(css, /\.vdoel\.klaar \.vbar i\{background:var\(--done\)\}/);
});

test("'Wij zijn hier geweest' is voor het bezoek niet groen", () => {
  const regels = [...css.matchAll(/(^|[}\s])\.been\{([^}]*)\}/gm)].map(m => m[2]);
  assert.ok(regels.length, 'regel voor .been niet gevonden');
  for (const r of regels) assert.doesNotMatch(r, /var\(--done\)/);
});
