// Gemeenterapport deel 1 (26 nov 2026, advies Fable spoor E): welke opmerkingen tellen als gebrek.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');
const m = /\/\*GEBREK\*\/([\s\S]*?)\/\*\/GEBREK\*\//.exec(api);
const { isGebrek } = new Function(m[1] + '; return {isGebrek};')();

test('opmerkingen over een gebrek worden herkend', () => {
  for (const t of ['De schommel is kapot', 'glas bij de zandbak!', 'Hek zit los', 'Wipkip stuk', 'erg vies, veel hondenpoep',
    'Speeltuin is afgesloten', 'Glijbaan weggehaald', 'Gevaarlijke splinters aan het klimrek', 'Na regen één grote modder']) assert.ok(isGebrek(t), t);
});

test('gewone opmerkingen niet', () => {
  for (const t of ['Leuk voor kleintjes', 'Mooie schaduw en een bankje', 'Stukje verderop is een ijssalon', 'Rotterdam is ver weg', '', null, 42]) assert.ok(!isGebrek(t), String(t));
});
