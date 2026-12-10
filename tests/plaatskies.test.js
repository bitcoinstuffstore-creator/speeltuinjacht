// Plaatskiezer (lib/plaatskies.js): suggesties en het vinden van een getypte plaats
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../lib/plaatskies.js');

const P = [
  { slug: 'meppel', naam: 'Meppel', n: 112, live: true },
  { slug: 'den-ham', naam: 'Den Ham', gemeente: 'Twenterand', n: 20, live: false },
  { slug: 'hamersveld', naam: 'Hamersveld', gemeente: 'Leusden', n: 9, live: false },
  { slug: 'hoorn-hoorn', naam: 'Hoorn', gemeente: 'Hoorn', n: 140, live: true },
  { slug: 'hoorn-terschelling', naam: 'Hoorn', gemeente: 'Terschelling', n: 3, live: false },
  { slug: 'sint-oedenrode', naam: "Sint-Oedenrode", gemeente: 'Meierijstad', n: 30, live: false },
  { slug: 'eext', naam: 'Eext', gemeente: 'Aa en Hunze', n: 5, live: false },
];

test('minder dan twee letters geeft geen suggesties', () => {
  assert.deepEqual(K.matches(P, 'm'), []);
});
test('begint ermee gaat voor een woord dat ermee begint', () => {
  assert.deepEqual(K.matches(P, 'ham').map(p => p.slug), ['hamersveld', 'den-ham']);
});
test('exact eerst, daarna de open plaats en de grootste', () => {
  assert.deepEqual(K.matches(P, 'hoorn').map(p => p.slug), ['hoorn-hoorn', 'hoorn-terschelling']);
});
test('hoofdletters, streepjes en accenten maken niet uit', () => {
  assert.equal(K.matches(P, 'sint oeden')[0].slug, 'sint-oedenrode');
  assert.equal(K.matches(P, 'ÉEXT')[0].slug, 'eext');
});
test('maximaal aantal suggesties', () => {
  assert.equal(K.matches(P.concat(P, P), 'ho', 4).length, 4);
});
test('gemeente alleen bij dubbele namen', () => {
  assert.equal(K.label(P[3], P), 'Hoorn (Hoorn)');
  assert.equal(K.label(P[1], P), 'Den Ham');
});
test('getypte plaats vinden, ook met gemeente tussen haakjes', () => {
  assert.equal(K.zoek(P, '  meppel ').slug, 'meppel');
  assert.equal(K.zoek(P, 'Hoorn (Terschelling)').slug, 'hoorn-terschelling');
  assert.equal(K.zoek(P, 'Hoorn').slug, 'hoorn-hoorn');
  assert.equal(K.zoek(P, 'Atlantis'), null);
});

test('roepnaam en officiële naam vinden allebei de plaats (25 nov 2026)', () => {
  const P = [
    { slug: 's-gravenhage', naam: 'Den Haag', a: "'s-Gravenhage", n: 601, live: true },
    { slug: 'hoef-en-haag', naam: 'Hoef en Haag', gemeente: 'Vijfheerenlanden', n: 18 },
    { slug: 's-hertogenbosch', naam: 'Den Bosch', a: "'s-Hertogenbosch", n: 228, live: true },
  ];
  assert.equal(K.matches(P, 'den haag')[0].slug, 's-gravenhage');
  assert.equal(K.matches(P, 'haag')[0].slug, 's-gravenhage');
  assert.equal(K.matches(P, 's-graven')[0].slug, 's-gravenhage');
  assert.equal(K.matches(P, "'s-hertogenbosch")[0].slug, 's-hertogenbosch');
  assert.equal(K.matches(P, 'den bosch')[0].slug, 's-hertogenbosch');
  assert.equal(K.zoek(P, 'Den Haag').slug, 's-gravenhage');
  assert.equal(K.zoek(P, "'s-Hertogenbosch").slug, 's-hertogenbosch');
});

test('kleine woonplaats: dichtstbijzijnde kaarten (25 nov 2026)', () => {
  const P = [
    { slug: 'meppel', naam: 'Meppel', n: 112, live: true, lat: 52.696, lon: 6.194 },
    { slug: 'de-wijk', naam: 'de Wijk', n: 6, lat: 52.672, lon: 6.289 },
    { slug: 'zwolle', naam: 'Zwolle', n: 400, live: true, lat: 52.512, lon: 6.091 },
    { slug: 'groningen', naam: 'Groningen', n: 500, live: true, lat: 53.219, lon: 6.566 },
  ];
  const KL = [{ naam: 'Koekange', gemeente: 'De Wolden', n: 2, lat: 52.7, lon: 6.31 }];
  const r = K.nietGevonden(P, KL, 'koekange');
  assert.equal(r.klein.naam, 'Koekange');
  assert.deepEqual(r.buren.map(p => p.slug), ['de-wijk', 'meppel', 'zwolle']);
  assert.equal(K.nietGevonden(P, KL, 'Atlantis'), null);
  assert.equal(K.kleinZoek(KL, 'Koekange (De Wolden)').n, 2);
});
