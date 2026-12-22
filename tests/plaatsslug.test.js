// Elke plaats die we bouwen moet door de API geaccepteerd worden (22 dec 2026). Valkenburg aan de Geul (33 tekens) viel
// buiten de grens van 30, waardoor smileys, foto's, voorstellen en meldingen daar niet werden opgeslagen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const map = path.join(__dirname, '..');
const slugs = fs.readdirSync(path.join(map, 'ids')).filter((f) => f.endsWith('_ids.json')).map((f) => f.slice(0, -9));

for (const bestand of ['api', 'j']) {
  test(`functions/${bestand} accepteert elke plaats uit de bouw`, () => {
    const code = fs.readFileSync(path.join(map, 'functions', bestand, '[[path]].js'), 'utf8');
    const grenzen = [...code.matchAll(/\/(\^\[a-z0-9-\]\{\d+,\d+\}\$)\//g)].map((m) => new RegExp(m[1]));
    assert.ok(slugs.length > 800 && grenzen.length > 0);
    for (const re of grenzen) assert.deepEqual(slugs.filter((s) => !re.test(s)), []);
  });
}
