// Regressietests voor de titelteller op de startpagina (18 september 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const { titelsTeMelden } = new Function(mk[1] + '; return {titelsTeMelden};')();

const start = fs.readFileSync(path.join(__dirname, '..', 'landing_template_v2.html'), 'utf8');
const ms = /\/\*TITELTEKST\*\/([\s\S]*?)\/\*\/TITELTEKST\*\//.exec(start);
assert.ok(ms, 'TITELTEKST-blok ontbreekt in landing_template_v2.html');
const { titelStukken } = new Function(ms[1] + '; return {titelStukken};')();
const tekst = t => titelStukken(t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('een titel wordt één keer gemeld, ook als je hem al had', () => {
  assert.deepEqual(titelsTeMelden([], { punten: 90, kampioen: false }), []);
  assert.deepEqual(titelsTeMelden([], { punten: 120, kampioen: false }), ['t100']);
  assert.deepEqual(titelsTeMelden(['t100'], { punten: 120, kampioen: false }), []);
  assert.deepEqual(titelsTeMelden(['t100'], { punten: 310, kampioen: false }), ['t300']);
  assert.deepEqual(titelsTeMelden([], { punten: 310, kampioen: true }), ['t100', 't300', 'kamp'], 'wie al ver was telt in één keer overal mee');
});

test('uitvinken haalt een behaalde titel niet van de teller, en meldt hem later ook niet opnieuw', () => {
  assert.deepEqual(titelsTeMelden(['t100'], { punten: 80, kampioen: false }), []);
  assert.deepEqual(titelsTeMelden(['t100'], { punten: 100, kampioen: false }), []);
});

test('de server, de kaart en de startpagina gebruiken dezelfde drie tellers', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');
  for (const k of ['t100', 't300', 'kamp']) {
    assert.ok(new RegExp(`const EVENTS = \\[[^\\]]*'${k}'`).test(api), `de server accepteert ${k} niet`);
    assert.ok(ms[1].includes('t.' + k), `de startpagina toont ${k} niet`);
  }
  assert.ok(/seg\[0\] === 'titels'/.test(api), 'het publieke eindpunt /api/titels ontbreekt');
});

test('de startpagina toont geen nullen, maar een uitnodiging', () => {
  assert.equal(tekst(null), 'Wie wordt de eerste Speeltuinkampioen ?');
  assert.equal(tekst({ t100: 0, t300: 0, kamp: 0 }), 'Wie wordt de eerste Speeltuinkampioen ?');
  assert.equal(tekst({ t100: 12, t300: 3, kamp: 0 }), '12 keer Ontdekker geworden Wie wordt de eerste Speeltuinkampioen ?');
});

test('aantallen pas vanaf 10, daaronder een uitnodiging (25 nov 2026)', () => {
  assert.equal(tekst({ t100: 10, t300: 1, kamp: 1 }), '10 keer Ontdekker geworden Wie wordt de volgende Speeltuinkampioen ?');
  assert.equal(tekst({ t100: 9, t300: 0, kamp: 0 }), 'Wie wordt de eerste Speeltuinkampioen ?');
});

test('titels heten overal hetzelfde, ook bij 1', () => {
  assert.equal(tekst({ t100: 12, t300: 10, kamp: 10 }), '12 keer Ontdekker geworden 10 keer Speeltuinbaas geworden 10 keer Speeltuinkampioen geworden');
});
