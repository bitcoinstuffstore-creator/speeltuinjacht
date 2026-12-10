// Totaalscore over alle woonplaatsen, landelijke titel en punten voor meehelpen (20 september 2026).
// Idee van Lin bij het testen: je score stond per woonplaats en kwam nergens bij elkaar.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {PT,puntenTel,scoreOverzicht,hulpPunten,totaalBij,totaalTel,reisTitel,reisRegel,REISDOEL,REISTITEL};')();

// een minimale woonplaats: twee speeltuinen en een skatebaan
const P = [{ id: '1' }, { id: '2' }, { id: '3', t: 'sk' }];
const gezien = (...ids) => Object.fromEntries(ids.map((i) => [i, { v: true }]));

test('meehelpen telt mee in de punten van die woonplaats', () => {
  const zonder = K.puntenTel(P, gezien('1'), 0);
  assert.equal(zonder.punten, K.PT.speeltuin, 'zonder hulp verandert er niets aan de oude telling');
  assert.equal(zonder.toegevoegd, 0);

  const met = K.puntenTel(P, gezien('1'), 0, { toegevoegd: 1, bevestigd: 2 });
  assert.equal(met.punten, K.PT.speeltuin + K.PT.toegevoegd + 2 * K.PT.bevestigd);
  assert.equal(met.toegevoegd, 1);
  assert.equal(met.bevestigd, 2);
});

test('toevoegen weegt zwaarder dan bevestigen, en zwaarder dan een speeltuin bezoeken', () => {
  assert.equal(K.PT.toegevoegd, 50);
  assert.equal(K.PT.bevestigd, 10);
  assert.ok(K.PT.toegevoegd > K.PT.bevestigd);
  assert.ok(K.PT.toegevoegd > K.PT.speeltuin);
});

test('hulpPunten verdraagt een ontbrekend of leeg blokje', () => {
  assert.equal(K.hulpPunten(), 0);
  assert.equal(K.hulpPunten({}), 0);
  assert.equal(K.hulpPunten({ toegevoegd: 2 }), 2 * K.PT.toegevoegd);
});

test('het scoreoverzicht telt nog steeds precies op tot de puntentelling', () => {
  const hulp = { toegevoegd: 1, bevestigd: 1 };
  const o = K.scoreOverzicht(P, gezien('1', '2', '3'), 1, 2, hulp);
  const som = o.delen.speeltuin + o.delen.wijk + o.delen.plek + o.delen.soort + o.delen.toegevoegd + o.delen.bevestigd;
  assert.equal(som, o.punten, 'de opbouw in de tabel moet het totaal zijn');
  assert.equal(o.hulp, o.delen.toegevoegd + o.delen.bevestigd);
  assert.equal(o.punten, K.puntenTel(P, gezien('1', '2', '3'), 1, hulp).punten);
});

test('meehelppunten tellen mee voor Ontdekker, maar niet voor Speeltuinkampioen', () => {
  const o = K.scoreOverzicht(P, gezien('1'), 0, 2, { toegevoegd: 2 });
  const ontdekker = o.treden.find((t) => t.naam === 'Ontdekker');
  const kampioen = o.treden.find((t) => t.naam === 'Speeltuinkampioen');
  assert.equal(o.punten, K.PT.speeltuin + 2 * K.PT.toegevoegd);
  assert.ok(ontdekker.klaar, '110 punten is genoeg voor Ontdekker');
  assert.equal(kampioen.heb, 1, 'kampioen blijft over bezochte speeltuinen gaan');
  assert.equal(kampioen.nog, 1);
});

test('een woonplaats komt in het totaal, en verdwijnt er weer uit als de punten weg zijn', () => {
  let alle = K.totaalBij({}, 'meppel', { n: 'Meppel', p: 120, s: 9, d: '2026-09-20' });
  assert.deepEqual(Object.keys(alle), ['meppel']);
  alle = K.totaalBij(alle, 'zwolle', { n: 'Zwolle', p: 30, s: 3, d: '2026-09-20' });
  assert.equal(K.totaalTel(alle).punten, 150);

  alle = K.totaalBij(alle, 'meppel', { n: 'Meppel', p: 130, s: 10, d: '2026-09-21' });
  assert.equal(K.totaalTel(alle).punten, 160, 'dezelfde plaats wordt bijgewerkt, niet dubbel geteld');

  alle = K.totaalBij(alle, 'zwolle', { n: 'Zwolle', p: 0, s: 0, d: '2026-09-21' });
  assert.deepEqual(Object.keys(alle), ['meppel'], 'een plaats zonder punten hoort er niet in');
});

test('totaalBij laat het origineel ongemoeid', () => {
  const eerst = { meppel: { n: 'Meppel', p: 10, s: 1, d: '' } };
  const na = K.totaalBij(eerst, 'zwolle', { n: 'Zwolle', p: 20, s: 2, d: '' });
  assert.deepEqual(Object.keys(eerst), ['meppel']);
  assert.deepEqual(Object.keys(na).sort(), ['meppel', 'zwolle']);
});

test('de beste woonplaats staat bovenaan, bij gelijke punten op naam', () => {
  const alle = {
    a: { n: 'Assen', p: 40, s: 4 },
    b: { n: 'Breda', p: 90, s: 9 },
    c: { n: 'Culemborg', p: 40, s: 4 },
  };
  const t = K.totaalTel(alle);
  assert.deepEqual(t.lijst.map((x) => x.n), ['Breda', 'Assen', 'Culemborg']);
  assert.equal(t.punten, 170);
  assert.equal(t.speeltuinen, 17);
  assert.equal(t.plaatsen, 3);
});

test('een leeg totaal levert nullen op en geen fout', () => {
  for (const leeg of [undefined, null, {}]) {
    const t = K.totaalTel(leeg);
    assert.equal(t.punten, 0);
    assert.equal(t.plaatsen, 0);
    assert.deepEqual(t.lijst, []);
  }
});

test('Speeltuinreiziger vanaf drie woonplaatsen', () => {
  assert.equal(K.REISDOEL, 3);
  assert.equal(K.reisTitel(0), '');
  assert.equal(K.reisTitel(2), '');
  assert.equal(K.reisTitel(3), K.REISTITEL);
  assert.equal(K.reisTitel(9), K.REISTITEL);
});

test('de regel eronder zegt hoeveel woonplaatsen je nog nodig hebt', () => {
  assert.match(K.reisRegel(2), /Nog 1 woonplaats en/);
  assert.match(K.reisRegel(1), /Nog 2 woonplaatsen en/);
  assert.match(K.reisRegel(3), /Speeltuinreiziger: je speelde in 3 woonplaatsen/);
});

test('de startpagina rekent met precies dezelfde code als de kaart', () => {
  const start = fs.readFileSync(path.join(__dirname, '..', 'landing_template_v2.html'), 'utf8');
  const mKaart = /\/\*TOTAAL\*\/([\s\S]*?)\/\*\/TOTAAL\*\//.exec(kaart);
  const mStart = /\/\*TOTAAL\*\/([\s\S]*?)\/\*\/TOTAAL\*\//.exec(start);
  assert.ok(mStart, 'TOTAAL-blok ontbreekt in landing_template_v2.html');
  assert.equal(mStart[1], mKaart[1], 'de twee blokken moeten woord voor woord gelijk blijven');

  const S = new Function(mStart[1] + '; return {totaalTel,reisTitel,reisRegel};')();
  const alle = { meppel: { n: 'Meppel', p: 120, s: 9 }, zwolle: { n: 'Zwolle', p: 30, s: 3 } };
  assert.equal(S.totaalTel(alle).punten, K.totaalTel(alle).punten);
  assert.equal(S.reisTitel(3), K.reisTitel(3));
});

test('de landelijke titel wordt bij het openen stil voorgevuld, net als de feestjes per woonplaats', () => {
  // zonder deze regel zou juist de tik die je over de grens helpt niets vieren: het lijstje bestond dan nog niet
  assert.match(kaart, /feestGevierd\(\);[\s\S]{0,400}\nreisNieuw\(\);/, 'reisNieuw() hoort bij het opstarten te draaien');
  const tik = /function toggleGeweest\([^)]*\)\{([\s\S]*?)\n\}\n/.exec(kaart);
  assert.match(tik[1], /const reis=st\.v\?reisNieuw\(\):\[\]/, 'en alleen bij je eigen tik, niet bij het uitvinken');
});

test('de sleutel sj-totaal staat op beide pagina-soorten en gaat nooit naar de server', () => {
  const start = fs.readFileSync(path.join(__dirname, '..', 'landing_template_v2.html'), 'utf8');
  assert.ok(kaart.includes("'sj-totaal'"), 'de kaart schrijft het totaal weg');
  assert.ok(start.includes("'sj-totaal'"), 'de startpagina leest het totaal');
  const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');
  assert.ok(!api.includes('sj-totaal'), 'het totaal blijft op het toestel en gaat nooit naar de server');
});

test('de eerste foto van een speeltuin levert punten op en staat apart in het overzicht (9 okt 2026)', () => {
  const t = K.puntenTel(P, gezien('1'), 0, { foto: 2 });
  assert.equal(t.punten, K.PT.speeltuin + 2 * K.PT.foto);
  assert.equal(t.foto, 2);
  const o = K.scoreOverzicht(P, gezien('1'), 0, 2, { foto: 2 });
  assert.equal(o.delen.foto, 2 * K.PT.foto);
  assert.equal(o.hulp, 2 * K.PT.foto, 'een foto is meehelpen, net als een speelplek toevoegen');
});
