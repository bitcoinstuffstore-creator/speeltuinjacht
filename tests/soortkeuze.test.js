// De startpagina toont de meest gekozen soorten (22 december 2026, Mario).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lees = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const api = lees('functions', 'api', '[[path]].js'), start = lees('landing_template_v2.html'), kaart = lees('template_v2.html'), land = lees('landkaart_template.html'), gen = lees('gen_site.py');
const blok = (s, n) => s.split(`/*${n}*/`)[1].split(`/*/${n}*/`)[0];
const { keuzeErbij, keuzeTotaal } = new Function(blok(api, 'SOORTKEUZE') + ';return {keuzeErbij,keuzeTotaal}')();
const { soortVolgorde } = new Function(blok(start, 'SOORTVOLGORDE') + ';return {soortVolgorde}')();
const codes = [...gen.split('LANDSOORTEN = {')[1].split('\n}')[0].matchAll(/^\s+'(\w+)':/gm)].map((m) => m[1]).sort();

test('kliks tellen op bij de beginstand en bepalen de volgorde', () => {
  const s = [{ k: 'di', begin: 24 }, { k: 'tv', begin: 20 }, { k: 'tt', begin: 0 }, { k: 'fi', begin: 0 }];
  assert.deepEqual(soortVolgorde(s, null), ['di', 'tv', 'tt', 'fi']);
  assert.deepEqual(soortVolgorde(s, { fi: 1, tt: 22 }), ['di', 'tt', 'tv', 'fi']);
});
test('keuzes tellen per dag en vervallen na 90 dagen', () => {
  const nu = Date.UTC(2026, 11, 22);
  let s = keuzeErbij({ '2026-01-01': { bb: 9 }, '2026-12-01': { bb: 2 } }, 'bb', nu);
  s = keuzeErbij(s, 'zw', nu);
  assert.deepEqual(s, { '2026-12-01': { bb: 2 }, '2026-12-22': { bb: 1, zw: 1 } });
  assert.deepEqual(keuzeTotaal(s, nu), { bb: 3, zw: 1 });
  assert.deepEqual(keuzeTotaal(null, nu), {});
});
test('server, kaart en bouw kennen dezelfde soorten', () => {
  assert.deepEqual([...api.match(/const SOORTKEUZE = \[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), codes);
  assert.deepEqual([...kaart.match(/const KEUZE_CODE=\{([^}]*)\}/)[1].matchAll(/:'(\w+)'/g)].map((m) => m[1]).sort(), codes.filter((k) => k !== 'sp'));   // speeltuin is op de plaatskaart de basis, geen filter
});
test('alle drie de pagina\'s tellen op dezelfde manier', () => {
  assert.equal(blok(start, 'SOORTKIES'), blok(land, 'SOORTKIES'));
  assert.equal(blok(start, 'SOORTKIES'), blok(kaart, 'SOORTKIES'));
});
