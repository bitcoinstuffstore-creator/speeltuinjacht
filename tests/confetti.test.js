// Confetti mag nooit in de weg zitten (19 september 2026): tikken gaan erdoorheen, en 'minder beweging' betekent geen snippers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const fn = /function confetti\(maat\)\{([\s\S]*?)\n\}\n/.exec(kaart);
assert.ok(fn, 'functie confetti ontbreekt in template_v2.html');
const body = fn[1];

test('de confettilaag vangt geen tikken, ook niet zonder de css-regel', () => {
  assert.match(kaart, /\.confetti\{[^}]*pointer-events:none/, 'css-regel .confetti zonder pointer-events:none');
  assert.match(body, /c\.style\.pointerEvents='none'/, 'canvas krijgt pointer-events niet zelf mee');
  assert.match(body, /c\.className='confetti'/);
});

test('minder beweging: de functie stopt voordat er een canvas ontstaat', () => {
  const rm = body.indexOf("prefers-reduced-motion: reduce");
  const doek = body.indexOf("createElement('canvas')");
  assert.ok(rm >= 0 && doek > rm, 'reduced-motion-check moet vóór het maken van het canvas staan');
});

test('het canvas ruimt zichzelf op na de afgesproken duur', () => {
  assert.match(body, /duur=\[4000,4600,5600\]/);
  assert.match(body, /else c\.remove\(\)/);
});

test('draait met een nep-document: zonder minder beweging komt er één canvas dat tikken doorlaat', () => {
  const kinderen = [];
  const doc = { createElement: () => ({ style: {}, setAttribute() {}, getContext: () => ({ scale() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, fillRect() {}, strokeRect() {} }), remove() {} }), body: { appendChild: (c) => kinderen.push(c) } };
  const maak = (verminderd) => new Function('document', 'window', 'matchMedia', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'performance', 'requestAnimationFrame',
    'function confetti(maat){' + body + '\n}; return confetti;')(doc, { matchMedia: true }, () => ({ matches: verminderd }), 390, 844, 2, { now: () => 0 }, () => {});
  maak(true)(1);
  assert.equal(kinderen.length, 0, 'met minder beweging geen canvas');
  maak(false)(1);
  assert.equal(kinderen.length, 1);
  assert.equal(kinderen[0].style.pointerEvents, 'none');
});

// 19 september 2026: na de feestmelding zag Mario op zijn telefoon geen confetti meer. Het canvas stond op z-index 1100,
// onder de detailkaart (1500) waarin je afvinkt; alleen het strookje kaart erboven liet snippers zien, en daar kwam de
// feestmelding te staan. Het canvas moet dus boven alles liggen wat bij een tik open kan staan, en onder de melding.
const zIndex = (sel) => {
  const re = new RegExp('(?:^|[}\\s/])' + sel.replace('.', '\\.') + '\\{([^}]*)\\}', 'gm');
  let z = null, m;
  while ((m = re.exec(kaart))) { const k = /z-index:\s*(\d+)/.exec(m[1]); if (k) z = +k[1]; }
  assert.ok(z !== null, 'geen z-index gevonden voor ' + sel);
  return z;
};

test('confetti valt boven de detailkaart en andere lagen, maar onder de feestmelding', () => {
  const c = zIndex('.confetti');
  for (const laag of ['.card', '.lijstv', '.steunk', '.pushk', '.pushBar', '.toast', '.zoom', '.voorbar']) {
    assert.ok(c > zIndex(laag), `confetti (${c}) ligt onder ${laag} (${zIndex(laag)})`);
  }
  assert.ok(c < zIndex('.feestm'), 'de feestmelding moet leesbaar boven de confetti blijven');
});

test('bij een echte tik en bij ?feest komen melding en confetti allebei', () => {
  const tik = /function toggleGeweest\([^)]*\)\{([\s\S]*?)\n\}\n/.exec(kaart);
  assert.ok(tik, 'toggleGeweest ontbreekt');
  // sinds 20 sep 2026 zit de landelijke titel in hetzelfde blok: één melding en één keer confetti per tik
  const feestBlok = /if\(feest\.length\|\|reis\.length\)\{\n([\s\S]*?)\n  \}/.exec(tik[1]);
  assert.ok(feestBlok, 'feestblok in toggleGeweest ontbreekt');
  assert.match(feestBlok[1], /feestMelding\(/);
  assert.match(feestBlok[1], /confetti\(maat\)/);
  assert.match(feestBlok[1], /reis\.length\)redenen\.unshift/, 'de landelijke titel hoort in dezelfde melding');
  const voorbeeld = /get\('feest'\)([\s\S]*?)catch\(e\)\{\}/.exec(kaart);
  assert.ok(voorbeeld, '?feest-voorbeeld ontbreekt');
  assert.match(voorbeeld[1], /feestMelding\(/);
  assert.match(voorbeeld[1], /confetti\(maat\)/);
});
