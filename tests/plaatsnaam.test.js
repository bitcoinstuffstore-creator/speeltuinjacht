// Plaatsnamen met een apostrof (19 september 2026): 's-Hertogenbosch, 's-Gravenhage en 't Harde braken het hele
// kaartscript, omdat __PLAATS__ tussen enkele aanhalingstekens in de JavaScript stond. Daar hoort een backtick.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const script = html.slice(html.indexOf('<script>'), html.lastIndexOf('</script>'));

test('in de kaartscript staat de plaatsnaam nooit tussen enkele aanhalingstekens', () => {
  const fout = script.split('\n').filter(r => /'[^'\n`]*__PLAATS__[^'\n`]*'/.test(r));
  assert.deepEqual(fout, []);
});

test('met een plaatsnaam als \'s-Hertogenbosch blijft het script geldig', () => {
  const blokken = [...html.matchAll(/<script(?![^>]*(src=|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[2]);
  assert.ok(blokken.length > 0);
  for (const b of blokken) assert.doesNotThrow(() => new Function(b.split('__PLAATS__').join("'s-Hertogenbosch")));
});
