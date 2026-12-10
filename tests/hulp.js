// Leest het blok /*TESTBAAR*/ uit template_v2.html, zodat de tests met dezelfde code werken als de site.
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const m = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(html);
assert.ok(m, 'TESTBAAR-blok ontbreekt in template_v2.html');

const namen = ['lijstTeksten', 'leegTekst', 'filterLijst', 'LIJST_STAP',
  'SORTS', 'SORTVOLG', 'sortLabel', 'volgendeSort', 'locMelding', 'locFoutSoort',
  'keuzeGeldig', 'keuzeUrl', 'keuzeStart', 'bewaardActie', 'bewaardLabel', 'bewaardAria'];

module.exports = new Function(m[1] + '; return {' + namen.join(',') + '};')();
