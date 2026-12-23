// Een basis voor alle pagina's (23 dec 2026): basis.html, huisstijl.html, stijl_a.html en kaartbasis.js bepalen hoe een kop, knop,
// kolom, kaart en sluitkruis eruitzien. Voor die datum had elk sjabloon een eigen kopie, en die liepen uit elkaar
// (drie kleuren landkaart, vier paginabreedtes, twee soorten sluitkruis). Deze tests houden de kopieen weg.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const lees = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const css = h => [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const INHOUD = ['landing_template_v2.html', 'landkaart_template.html', 'kies_kaart_v2.html', 'over_template.html', 'steun_template.html',
  'nieuws_template.html', 'privacy_template_v2.html', 'gemeente_template.html', 'materiaal_template.html', 'scholen_template.html',
  'jacht_template.html', '404_template.html', 'gemeente_cta.html', 'banner.html', 'voettekst.html', 'gemeente_tabs.html'];
const SPEL = 'template_v2.html';

test('een inhoudspagina schrijft de basis niet opnieuw', () => {
  const basis = new Set(['body', 'h1', 'h2', 'h3', '.wrap', '.knop', '.knop.p', '.knop.k', '.kaart', '.tegel', '.terugk', 'label', 'summary']);
  for (const f of INHOUD) {
    // binnen @media print mag een pagina wel een kopmaat voor papier zetten
    const scherm = css(lees(f)).replace(/@media print\{[\s\S]*?\n\}/g, '').replace(/@media[^{]*\{/g, '');
    const gevonden = [...scherm.matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(',').map(s => s.trim())).filter(s => basis.has(s));
    assert.deepEqual(gevonden, [], `${f} heeft een eigen regel voor ${gevonden.join(', ')}: die hoort in basis.html`);
  }
});

test('de oude groentinten en het oude lettertype zijn weg', () => {
  for (const f of [...INHOUD, 'basis.html', 'huisstijl.html', 'stijl_a.html', 'kaartbasis.js'])
    assert.doesNotMatch(lees(f), /#ECEFE7|#FBFCF9|#242E20|#DDE3D6|#0000EE/i, `${f} heeft nog een oude kleur`);
  // Fredoka alleen in het logo
  for (const f of [...INHOUD, SPEL, 'huisstijl.html', 'stijl_a.html', 'basis.html'])
    for (const m of css(lees(f)).matchAll(/([^{}]+)\{[^{}]*'Fredoka'[^{}]*\}/g))
      assert.match(m[1], /@font-face|\.logo|\.wm|\.merk|\.vm\b/, `${f}: Fredoka buiten het logo in ${m[1].trim()}`);
});

test('de drie landkaarten zijn een kaart: zelfde tegels, zelfde ondergrond, zelfde tint', () => {
  const tegels = /tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/;
  assert.match(lees('kaartbasis.js'), tegels);
  assert.match(lees(SPEL), tegels);
  for (const f of ['landkaart_template.html', 'kies_kaart_v2.html']) {
    assert.match(lees(f), /\/\*KAARTBASIS\*\//, `${f} gebruikt kaartbasis.js niet`);
    assert.doesNotMatch(lees(f), /tileLayer\(/, `${f} heeft een eigen kaartlaag`);
  }
  assert.match(lees('huisstijl.html'), /--kaartfilter:/);
  // leaflet.css laadt op de startpagina later: zonder div ervoor wint plus-lighter en staat er een felle lijn op elke tegelrand
  assert.match(lees('huisstijl.html'), /div\.leaflet-container img\.leaflet-tile\{mix-blend-mode:normal\}/);
  for (const f of [...INHOUD, SPEL]) {
    assert.doesNotMatch(css(lees(f)), /leaflet-tile[^{]*\{[^}]*filter/, `${f} heeft een eigen kaarttint`);
    assert.doesNotMatch(css(lees(f)), /leaflet-container[^{]*\{[^}]*background/, `${f} heeft een eigen kaartondergrond`);
  }
});

test('een tik op een gezichtje bewaart dat gezichtje, ook als de rij in twee regels staat', () => {
  // voor 23 dec 2026 rekende de balk de stap uit over de breedte; op 280 pixels werd Leuk dan Heel leuk
  assert.match(lees(SPEL), /stapBij\s*=|function stapBij/);
  assert.doesNotMatch(lees(SPEL), /clientX\s*-\s*\w+\.left\)\s*\/\s*\w+\.width\s*\*\s*[45]/);
});

test('een sluitkruis en een vinkje: overal hetzelfde getekende teken', () => {
  const s = lees(SPEL).replace(/<!--[\s\S]*?-->/g, '');
  const kruis = [...s.matchAll(/<button[^>]*(?:class="x"|data-sluit|Sluiten|sluiten)[^>]*>([\s\S]*?)<\/button>/g)].map(m => m[1]).filter(k => k.includes('<svg'));
  assert.ok(kruis.length >= 6, 'sluitknoppen niet gevonden');
  const paden = new Set(kruis.map(k => (k.match(/<path d="([^"]+)"/) || [])[1]));
  assert.equal(paden.size, 1, `verschillende kruisjes: ${[...paden].join(' | ')}`);
  assert.match(s, /const VINK=/);
  assert.doesNotMatch(s, />\s*[✕✖×]\s*<\/button>/, 'een sluitknop met een letterteken in plaats van het getekende kruis');
});

test('de basis staat voor de eigen stijl van een inhoudspagina, zodat de pagina kan afwijken', () => {
  const gen = lees('gen_site.py');
  assert.match(gen, /basis\.html/);
  assert.match(gen, /huisstijl\(h,'\/kaart\/',spel=True\)/);
});
