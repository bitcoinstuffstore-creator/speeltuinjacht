// Contrast van de huisstijlkleuren (bouwbrief UI 8 okt 2026): gewone tekst minstens 4,5:1 (WCAG 2.2, 1.4.3).
// Leest de tokens uit huisstijl.html, zodat een kleurwijziging daar meteen hier opvalt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'huisstijl.html'), 'utf8');
const T = {};
for (const m of css.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)) if (!(m[1] in T)) T[m[1]] = m[2];
const spel = /body\.spel\{([^}]*)\}/.exec(css)[1];
const S = { ...T };
for (const m of spel.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)) S[m[1]] = m[2];

function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

// [voorgrond, achtergrond, waar het voorkomt]
const PAREN = [
  ['accent-tekst', 'bg', 'oranje links en accenttekst op wit'],
  ['accent-tekst', 'surface', 'oranje accenttekst op lichtgrijs'],
  ['ink', 'zacht-oranje', 'tekst in een gekozen keuze (oranje rand, donkere tekst)'],
  ['ink', 'bg', 'gewone tekst'],
  ['ink', 'surface', 'gewone tekst op lichtgrijs'],
  ['ink-soft', 'bg', 'metadata en hulptekst'],
  ['ink-soft', 'surface', 'metadata op lichtgrijs'],
  ['done-ink', 'done-soft', 'Bezocht en geweest-labels'],
  ['done-ink', 'bg', 'groene statustekst op wit'],
];

for (const [voor, achter, waar] of PAREN) {
  for (const [naam, set] of [['pagina', T], ['spel', S]]) {
    test(`${voor} op ${achter} (${naam}): ${waar}`, () => {
      assert.ok(set[voor] && set[achter], `token ontbreekt: ${voor} of ${achter}`);
      const r = ratio(set[voor], set[achter]);
      assert.ok(r >= 4.5, `${set[voor]} op ${set[achter]} is ${r.toFixed(2)}:1, minder dan 4,5:1`);
    });
  }
}

// Eén knoporanje, gelijk aan het logo (Mario, 8 okt 2026). Wit haalt daarop 3:1, de norm voor grote tekst (vet vanaf 18,66 px).
// Daarom bewaakt deze test ook dat de grote knoppen echt grote vette tekst hebben.
test('knoporanje is het logo-oranje', () => {
  assert.equal(T.knop.toUpperCase(), T.accent.toUpperCase());
});
for (const [voor, achter] of [['knop-ink', 'knop'], ['knop-ink', 'knop-hover']]) {
  for (const [naam, set] of [['pagina', T], ['spel', S]]) {
    test(`${voor} op ${achter} (${naam}): grote vette knoptekst`, () => {
      assert.ok(set[voor] && set[achter], `token ontbreekt: ${voor} of ${achter}`);
      const r = ratio(set[voor], set[achter]);
      assert.ok(r >= 3, `${set[voor]} op ${set[achter]} is ${r.toFixed(2)}:1, minder dan 3:1`);
    });
  }
}

test('grote knoppen hebben grote vette tekst', () => {
  const px = parseFloat(/--knop-tekst:\s*([\d.]+)rem/.exec(css)[1]) * 16;
  assert.ok(px >= 18.66, `--knop-tekst is ${px}px, grote tekst vraagt minstens 18,66px vet`);
  const sjabloon = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
  const regel = /\.route,\.wGo,\.nrow button\{([^}]*)\}/.exec(sjabloon);
  assert.ok(regel && /var\(--knop\)/.test(regel[1]) && /font-size:var\(--knop-tekst\)/.test(regel[1]) && /font-weight:800/.test(regel[1]),
    'de regel voor .route, .wGo en .nrow button moet --knop combineren met --knop-tekst en gewicht 800');
});
