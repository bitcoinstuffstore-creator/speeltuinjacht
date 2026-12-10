// Regressietests voor de sterknop: gedrag per weergave en bij nul, één en meerdere bewaarde plekken (16 sep 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const { bewaardActie, bewaardLabel, bewaardAria } = require('./hulp.js');

test('in de lijst opent de ster de bewaarde lijst, zonder detailkaart', () => {
  assert.equal(bewaardActie('lijst', 1, false), 'lijst');
  assert.equal(bewaardActie('lijst', 2, false), 'lijst');
  assert.equal(bewaardActie('lijst', 2, true), 'lijst');
});

test('op de kaart opent de ster een bewaarde plek en bladert daarna door', () => {
  assert.equal(bewaardActie('kaart', 1, false), 'eerste');
  assert.equal(bewaardActie('kaart', 2, false), 'eerste');
  assert.equal(bewaardActie('kaart', 2, true), 'volgende');
});

test('zonder bewaarde plekken toont de ster de lege melding, in beide weergaven', () => {
  assert.equal(bewaardActie('kaart', 0, false), 'leeg');
  assert.equal(bewaardActie('lijst', 0, false), 'leeg');
  assert.equal(bewaardActie('kaart', 0, true), 'leeg');
});

test('bij meerdere plekken is zichtbaar welke plek geselecteerd is', () => {
  assert.equal(bewaardLabel(1, 2), 'Bewaard 1 van 2');
  assert.equal(bewaardLabel(2, 2), 'Bewaard 2 van 2');
  assert.equal(bewaardLabel(1, 1), 'Bewaard');
});

test('de toegankelijke naam beschrijft hetzelfde als het zichtbare gedrag', () => {
  assert.equal(bewaardAria('lijst', 2), 'Bewaarde speelplekken tonen (2)');
  assert.equal(bewaardAria('lijst', 0), 'Bewaarde speelplekken tonen (0)');
  // nog niets bewaard: ook op de kaart belooft de knop geen detailkaart
  assert.equal(bewaardAria('kaart', 0), 'Bewaarde speelplekken tonen (0)');
  assert.equal(bewaardAria('kaart', 2), 'Bewaarde speelplekken op de kaart openen, 2 bewaard');
  assert.equal(bewaardAria('kaart', 1), 'Bewaarde speelplek op de kaart openen (1)');
  // niet meer beloven dat er alleen een lijst wordt getoond terwijl de kaart een plek opent
  assert.doesNotMatch(bewaardAria('kaart', 2), /tonen/);
});
