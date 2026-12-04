// Herkomst van een bezoek (26 nov 2026, advies Fable spoor D): kaartpagina en startpagina gebruiken hetzelfde blok,
// en de API telt alleen bekende woorden.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lees = (f) => fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8');
const blok = (s, n) => new RegExp(`/\\*${n}\\*/([\\s\\S]*?)/\\*/${n}\\*/`).exec(s)[1];
const kaart = blok(lees(['template_v2.html']), 'HERKOMST');
const H = new Function(kaart + '; return {herkomstBepaal,HERKOMSTEN};')();
const A = new Function(blok(lees(['functions', 'api', '[[path]].js']), 'HERKOMSTVELDEN') + '; return {herkomstVelden,HERKOMSTEN};')();
const host = 'speeltuinjacht.nl';
const b = (o) => H.herkomstBepaal({ host, ...o });

test('startpagina en kaartpagina hebben hetzelfde blok, de API dezelfde woorden', () => {
  assert.equal(blok(lees(['landing_template_v2.html']), 'HERKOMST'), kaart);
  assert.deepEqual(A.HERKOMSTEN, H.HERKOMSTEN);
});

test('bron in het adres gaat voor', () => {
  assert.equal(b({ bron: 'qr', ref: 'https://www.google.com/' }), 'qr');
  assert.equal(b({ bron: 'school' }), 'school');
  assert.equal(b({ bron: 'deel' }), 'deel');
  assert.equal(b({ bron: 'iets' }), 'direct');
  assert.equal(b({ app: true, ref: 'https://www.google.com/' }), 'app');
});

test('verwijzers worden grof ingedeeld', () => {
  assert.equal(b({ ref: 'https://www.google.nl/' }), 'zoek');
  assert.equal(b({ ref: 'https://www.google.co.uk/' }), 'zoek');
  assert.equal(b({ ref: 'https://duckduckgo.com/' }), 'zoek');
  assert.equal(b({ ref: 'android-app://com.google.android.googlequicksearchbox/' }), 'zoek');
  assert.equal(b({ ref: 'https://www.linkedin.com/feed/' }), 'sociaal');
  assert.equal(b({ ref: 'https://l.facebook.com/' }), 'sociaal');
  assert.equal(b({ ref: 'https://t.co/abc' }), 'sociaal');
  assert.equal(b({ ref: 'https://www.meppelercourant.nl/artikel' }), 'site');
  assert.equal(b({ ref: 'https://notgoogle.com/' }), 'site');
  assert.equal(b({ ref: '' }), 'direct');
  assert.equal(b({ ref: '', diep: true }), 'deel', 'speeltuinadres zonder verwijzer is bijna altijd een gedeelde link');
});

test('binnen de site blijft de herkomst van het eerste bezoek', () => {
  assert.equal(b({ ref: 'https://speeltuinjacht.nl/', sessie: 'zoek' }), 'zoek');
  assert.equal(b({ ref: 'https://www.speeltuinjacht.nl/meppel/', sessie: 'qr' }), 'qr');
  assert.equal(b({ ref: 'https://speeltuinjacht.nl/', sessie: null }), 'direct');
  assert.equal(b({ ref: 'https://speeltuinjacht.nl/', sessie: 'onzin' }), 'direct');
});

test('API: velden per herkomst', () => {
  assert.deepEqual(A.herkomstVelden('view', 'zoek', null), ['hv_zoek']);
  assert.deepEqual(A.herkomstVelden('view', 'zoek', 'dag0'), ['hv_zoek', 'hd_zoek']);
  assert.deepEqual(A.herkomstVelden('view', 'deel', 'dag7-29'), ['hv_deel', 'hd_deel', 'ht_deel']);
  assert.deepEqual(A.herkomstVelden('checkin', 'qr', null), ['hc_qr']);
  assert.deepEqual(A.herkomstVelden('share', 'qr', null), []);
  assert.deepEqual(A.herkomstVelden('view', '__proto__', null), []);
});
