// Regressietests voor het onthouden en herstellen van de wijkselectie en de weergave (16 sep 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const { keuzeGeldig, keuzeUrl, keuzeStart } = require('./hulp.js');

const WIJKEN = ['Centrum', 'Oosterboer', 'Koedijkslanden'];
const CATS = ['__wil', '__bos', '__skate'];

test('een opgeslagen wijk die niet meer bestaat valt terug op alle wijken', () => {
  assert.equal(keuzeGeldig('Oosterboer', WIJKEN, CATS), 'Oosterboer');
  assert.equal(keuzeGeldig('__wil', WIJKEN, CATS), '__wil');
  assert.equal(keuzeGeldig('Wijk die weg is', WIJKEN, CATS), null);
  assert.equal(keuzeGeldig('__nietbestaand', WIJKEN, CATS), null);
  assert.equal(keuzeGeldig(null, WIJKEN, CATS), null);
  assert.equal(keuzeGeldig(undefined, WIJKEN, CATS), null);
  assert.equal(keuzeGeldig('', WIJKEN, CATS), null);
});

test('de keuze uit het webadres wordt gelezen', () => {
  assert.deepEqual(keuzeUrl('?wijk=Oosterboer'), { wijk: 'Oosterboer' });
  assert.deepEqual(keuzeUrl('?wijk=Oosterboer&weergave=lijst'), { wijk: 'Oosterboer', weergave: 'lijst' });
  assert.deepEqual(keuzeUrl('?weergave=kaart'), { weergave: 'kaart' });
  assert.deepEqual(keuzeUrl('?weergave=onzin'), {});
  assert.deepEqual(keuzeUrl(''), {});
  assert.deepEqual(keuzeUrl('?wijk=Wijk%20met%20ruimte'), { wijk: 'Wijk met ruimte' });
});

test('een expliciete keuze in de link gaat voor op de opgeslagen voorkeur', () => {
  const bewaard = { wijk: 'Centrum', weergave: 'lijst' };
  assert.deepEqual(keuzeStart(keuzeUrl('?wijk=Oosterboer'), bewaard, WIJKEN, CATS),
    { wijk: 'Oosterboer', weergave: 'lijst' });
  // ?wijk= zonder waarde is ook een expliciete keuze: alle wijken
  assert.deepEqual(keuzeStart(keuzeUrl('?wijk='), bewaard, WIJKEN, CATS), { wijk: null, weergave: 'lijst' });
  // zonder wijk in de link: de opgeslagen keuze
  assert.deepEqual(keuzeStart(keuzeUrl(''), bewaard, WIJKEN, CATS), { wijk: 'Centrum', weergave: 'lijst' });
  // weergave uit de link wint ook
  assert.deepEqual(keuzeStart(keuzeUrl('?weergave=kaart'), bewaard, WIJKEN, CATS), { wijk: 'Centrum', weergave: 'kaart' });
});

test('zonder opgeslagen keuze begint de site bij alle wijken op de kaart', () => {
  assert.deepEqual(keuzeStart({}, {}, WIJKEN, CATS), { wijk: null, weergave: 'kaart' });
  assert.deepEqual(keuzeStart(undefined, undefined, WIJKEN, CATS), { wijk: null, weergave: 'kaart' });
});

test('een keuze uit een andere woonplaats geeft hier geen verkeerde selectie', () => {
  // Zwolle-wijk in de opslag van Meppel: bestaat hier niet, dus alle wijken
  assert.deepEqual(keuzeStart({}, { wijk: 'Assendorp', weergave: 'kaart' }, WIJKEN, CATS),
    { wijk: null, weergave: 'kaart' });
});
