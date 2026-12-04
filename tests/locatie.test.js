// Regressietests voor de locatieafhandeling en de sorteerknop (16 sep 2026).
// Achtergrond: tijdens een screening sprong de knop naar "Sorteer: dichtstbij" terwijl er geen locatie was,
// waardoor er geen afstanden verschenen. Deze tests leggen vast dat dat niet meer kan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { sortLabel, volgendeSort, locMelding, locFoutSoort, SORTS } = require('./hulp.js');

test('dichtstbij gaat pas aan als er een bruikbare locatie is', () => {
  // zonder locatie: sortering blijft staan, we gaan wachten en vragen de locatie
  assert.deepEqual(volgendeSort('ontdekken', false, false), { mode: 'ontdekken', wacht: true, vraagLocatie: true, melden: false });
  // met locatie: meteen op afstand
  assert.deepEqual(volgendeSort('ontdekken', true, false), { mode: 'afstand', wacht: false, vraagLocatie: false, melden: false });
});

test('na een weigering vraagt de sorteerknop niet opnieuw, maar herhaalt de melding', () => {
  const st = volgendeSort('ontdekken', false, false, false);
  assert.equal(st.mode, 'naam');
  assert.equal(st.wacht, false);
  assert.equal(st.vraagLocatie, false);
  assert.equal(st.melden, true);
});

test('tijdens het wachten slaat een tweede tik afstand over', () => {
  assert.deepEqual(volgendeSort('ontdekken', false, true), { mode: 'naam', wacht: false, vraagLocatie: false, melden: false });
  assert.deepEqual(volgendeSort('naam', false, true), { mode: 'naam', wacht: false, vraagLocatie: false, melden: false });
});

test('de rest van de sorteerronde blijft werken zonder locatie', () => {
  assert.deepEqual(volgendeSort('afstand', true, false), { mode: 'naam', wacht: false, vraagLocatie: false, melden: false });
  assert.deepEqual(volgendeSort('naam', false, false), { mode: 'ontdekken', wacht: false, vraagLocatie: false, melden: false });
  assert.deepEqual(volgendeSort('naam', true, false), { mode: 'ontdekken', wacht: false, vraagLocatie: false, melden: false });
});

test('het label zegt wat er echt gebeurt', () => {
  assert.equal(sortLabel('ontdekken', false), 'Sorteer: nog te ontdekken');
  assert.equal(sortLabel('ontdekken', true), 'Sorteer: locatie zoeken…');
  assert.equal(sortLabel('afstand', false), 'Sorteer: dichtstbij');
  assert.equal(sortLabel('naam', false), 'Sorteer: naam');
  assert.equal(Object.keys(SORTS).length, 3);
});

test('elke uitkomst geeft een korte melding met een bruikbaar alternatief', () => {
  assert.equal(locMelding('geweigerd'), 'Locatie niet beschikbaar. Kies een wijk.');
  assert.equal(locMelding('mislukt'), 'Locatie niet beschikbaar. Kies een wijk.');
  assert.equal(locMelding('geblokkeerd'), 'Locatie staat uit voor deze site. Kies een wijk.');
  assert.equal(locMelding('geen'), 'Dit toestel geeft geen locatie door. Kies een wijk.');
  for (const soort of ['geweigerd', 'mislukt', 'geblokkeerd', 'geen']) {
    assert.match(locMelding(soort), /Kies een wijk\.$/);
  }
});

test('foutcodes van de browser worden herkend', () => {
  assert.equal(locFoutSoort(1), 'geweigerd');   // PERMISSION_DENIED
  assert.equal(locFoutSoort(2), 'mislukt');     // POSITION_UNAVAILABLE
  assert.equal(locFoutSoort(3), 'mislukt');     // TIMEOUT
  assert.equal(locFoutSoort(undefined), 'mislukt');
});
