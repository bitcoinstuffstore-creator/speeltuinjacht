// Regressietests voor de puntentelling met bonuspunten (18 september 2026).
// Leest het blok /*TESTBAAR*/ uit template_v2.html, dus dezelfde code als de site.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const m = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(html);
assert.ok(m, 'TESTBAAR-blok ontbreekt in template_v2.html');
const { PT, PUNTENREGEL, puntenTel, titelVan, eersteVanSoort, afvinkMelding, soortVan } =
  new Function(m[1] + '; return {PT, PUNTENREGEL, puntenTel, titelVan, eersteVanSoort, afvinkMelding, soortVan};')();

// twee speeltuinen, een speelbos, twee trapveldjes, een skatebaan
const P = [
  { id: 1, w: 'Oost' }, { id: 2, w: 'Oost' }, { id: 3, w: 'West', b: 1 },
  { id: 4, w: 'Oost', t: 'tv' }, { id: 5, w: 'West', t: 'tv' }, { id: 6, w: 'West', t: 'sk' },
];
const v = (...ids) => Object.fromEntries(ids.map(i => [i, { v: true }]));

test('de afgesproken waarden: 10, 50, 5 en 25, en sinds 20 sep 50 en 10 voor meehelpen', () => {
  assert.deepEqual(PT, { speeltuin: 10, wijk: 50, plek: 5, soort: 25, toegevoegd: 50, bevestigd: 10, gemeld: 25, foto: 25 });
  for (const getal of ['10', '5', '25', '50']) assert.ok(PUNTENREGEL.includes(getal), `de uitleg mist ${getal}`);
  assert.match(PUNTENREGEL, /toevoegt/, 'de uitleg noemt ook het meehelpen');
});

test('alleen speeltuinen: de oude telling blijft precies gelijk', () => {
  assert.equal(puntenTel(P, v(1, 2), 0).punten, 20);
  assert.equal(puntenTel(P, v(1, 2), 1).punten, 70);
  assert.equal(puntenTel(P, {}, 0).punten, 0);
});

test('een andere speelplek geeft 5 bonuspunten, de eerste van een soort 25 erbij', () => {
  assert.equal(puntenTel(P, v(4), 0).punten, 30);          // eerste trapveldje: 5 + 25
  assert.equal(puntenTel(P, v(4, 5), 0).punten, 35);       // tweede trapveldje: alleen 5 erbij
  assert.equal(puntenTel(P, v(4, 5, 6), 0).punten, 65);    // eerste skatebaan: weer 5 + 25
});

test('een speelbos blijft een speeltuin van 10 punten, met eenmalig de ontdekbonus', () => {
  const t = puntenTel(P, v(3), 0);
  assert.equal(t.n, 1);
  assert.equal(t.plek, 0);
  assert.equal(t.punten, 35);
});

test('andere plekken tellen niet mee als speeltuin, dus niet voor kampioen of de teller', () => {
  const t = puntenTel(P, v(1, 4, 6), 0);
  assert.equal(t.n, 1);
  assert.equal(t.plek, 2);
  assert.equal(t.soorten, 2);
  assert.equal(titelVan(t.n, 3, t.punten), 'Beginner');
  assert.equal(titelVan(3, 3, 30), 'Speeltuinkampioen');
  assert.equal(titelVan(0, 0, 0), '', 'een plaats zonder speeltuinen maakt niemand kampioen');
  assert.equal(titelVan(1, 3, 100), 'Ontdekker');
  assert.equal(titelVan(1, 3, 300), 'Speeltuinbaas');
});

test('eerste van een soort: alleen als er nog geen andere van die soort is afgevinkt', () => {
  assert.equal(eersteVanSoort(P[3], P, v(4)), true);
  assert.equal(eersteVanSoort(P[4], P, v(4, 5)), false);
  assert.equal(eersteVanSoort(P[5], P, v(4, 5, 6)), true);
  assert.equal(eersteVanSoort(P[0], P, v(1)), false, 'een gewone speeltuin heeft geen soort');
  assert.equal(soortVan(P[2]), 'bos');
});

test('de melding bij het afvinken noemt de bonus', () => {
  assert.equal(afvinkMelding(P[3], true), '🎉 Je eerste trapveldje! 30 bonuspunten');
  assert.equal(afvinkMelding(P[4], false), '✓ Afgevinkt: 5 bonuspunten');
  assert.equal(afvinkMelding(P[2], true), '🎉 Je eerste speelbos! 25 bonuspunten erbij');
  assert.equal(afvinkMelding(P[0], false), '✓ Afgevinkt als geweest');
});

// aanvullen door ouders (18 september 2026): ook bij andere speelplekken, met alleen de knoppen die daar passen
const { aanvulKnopTonen } = new Function(m[1] + '; return {aanvulKnopTonen};')();

test('bij een speeltuin staan alle aanvulknoppen er', () => {
  for (const veld of ['a0', 'a2', 'a6', 'bs', 'kb', 'zb', 'wa', 'sc', 'bk', 'sb']) assert.equal(aanvulKnopTonen(veld, { id: 1 }), true, veld);
});

test('bij een andere speelplek blijven leeftijd, water, schaduw en bankje, en vallen de toestellen weg', () => {
  const weide = { id: 9, t: 'di' };
  for (const veld of ['a0', 'a2', 'a6', 'wa', 'sc', 'bk']) assert.equal(aanvulKnopTonen(veld, weide), true, veld);
  for (const veld of ['bs', 'kb', 'zb', 'sb']) assert.equal(aanvulKnopTonen(veld, weide), false, veld);
});

test('bereikbaar met rolstoel is overal door te geven, ook bij een dierenweide', () => {
  assert.equal(aanvulKnopTonen('rs', { id: 1 }), true);
  assert.equal(aanvulKnopTonen('rs', { id: 9, t: 'di' }), true);
  assert.equal(aanvulKnopTonen('rs', { id: 9, t: 'zw' }), true);
});

test('de knop, het label op de kaart en de server kennen alle drie het rolstoelveld', () => {
  assert.ok(/data-w="rs"/.test(html), 'de knop ontbreekt in Help andere ouders');
  assert.ok(/EIG_LABEL=\{[^}]*rs:/.test(html), 'het label ontbreekt in EIG_LABEL');
  const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');
  assert.ok(/const WIE = \[[^\]]*'rs'/.test(api), "de server accepteert 'rs' niet, dan gaat elke stem verloren");
});

// filter op een kenmerk (18 september 2026): bekend uit de kaart of van minstens één ouder
const { heeftKenmerk } = new Function(m[1] + '; return {heeftKenmerk};')();

test('bereikbaar met rolstoel: uit de kaartgegevens of van een ouder, anders onbekend', () => {
  const idx = { 2: { w: { rs: 1, n: 1 } }, 3: { w: { rs: 0, bk: 2, n: 2 } }, 4: { f: 1 } };
  assert.equal(heeftKenmerk({ id: 1, e: { rs: 1 } }, idx, 'rs'), true, 'uit OpenStreetMap');
  assert.equal(heeftKenmerk({ id: 2 }, idx, 'rs'), true, 'van een ouder');
  assert.equal(heeftKenmerk({ id: 3 }, idx, 'rs'), false, 'stem weer ingetrokken telt niet');
  assert.equal(heeftKenmerk({ id: 4 }, idx, 'rs'), false, 'alleen een foto zegt niets');
  assert.equal(heeftKenmerk({ id: 5 }, idx, 'rs'), false);
  assert.equal(heeftKenmerk({ id: 5 }, {}, 'rs'), false, 'zolang de bijdragen nog laden mag het niet stuklopen');
  assert.equal(heeftKenmerk({ id: 9, t: 'di', e: { rs: 1 } }, null, 'rs'), true, 'ook een dierenweide doet mee');
});

test('het kenmerkfilter staat los van de soorten, zodat het Alles behalve speeltuinen niet beïnvloedt', () => {
  assert.ok(/const CATDIM=\{[^\n]*__rs:/.test(html), 'het filter __rs ontbreekt in CATDIM');
  assert.ok(/const KENMERK_DEF=\[\s*\{key:'__rs'/.test(html), 'het blokje ontbreekt in KENMERK_DEF');
  const mDef2 = /const CATS_DEF=\[[\s\S]*?\n\];/.exec(html);
  assert.ok(!/__rs/.test(mDef2[0]), '__rs hoort niet tussen de soorten');
});

// feestmomenten (18 september 2026): confetti alleen bij een mijlpaal, en elke mijlpaal één keer
const { feestMomenten, feestRedenen, feestMeldingMs } = new Function(m[1] + '; return {feestMomenten, feestRedenen, feestMeldingMs};')();
const zinnen = (nieuw, info) => feestRedenen(nieuw, info).map(r => r.tekst);

test('je allereerste plek is een feest, de tweede niet meer', () => {
  assert.deepEqual(feestMomenten([], { aantal: 1, punten: 10, wijken: [], kampioen: false }), ['eerste']);
  assert.deepEqual(feestMomenten(['eerste'], { aantal: 2, punten: 20, wijken: [], kampioen: false }), []);
  assert.deepEqual(feestMomenten([], { aantal: 0, punten: 0, wijken: [], kampioen: false }), []);
});

test('een nieuwe titel bij 100 en bij 300 punten, elk één keer', () => {
  assert.deepEqual(feestMomenten(['eerste'], { aantal: 9, punten: 95, wijken: [], kampioen: false }), []);
  assert.deepEqual(feestMomenten(['eerste'], { aantal: 10, punten: 100, wijken: [], kampioen: false }), ['t100']);
  assert.deepEqual(feestMomenten(['eerste', 't100'], { aantal: 11, punten: 110, wijken: [], kampioen: false }), []);
  assert.deepEqual(feestMomenten(['eerste', 't100'], { aantal: 25, punten: 300, wijken: [], kampioen: false }), ['t300']);
  assert.deepEqual(zinnen(['t100'], { punten: 105 }), ['Je bent nu Ontdekker: 105 punten']);
  assert.deepEqual(zinnen(['t100', 't300'], { punten: 310 }), ['Je bent nu Speeltuinbaas: 310 punten'], 'bij twee tegelijk telt de hoogste');
});

test('uitvinken en opnieuw aanvinken geeft geen tweede feest', () => {
  const gevierd = ['eerste', 'wijk:Oost'];
  assert.deepEqual(feestMomenten(gevierd, { aantal: 4, punten: 90, wijken: ['Oost'], kampioen: false }), []);
  assert.deepEqual(feestMomenten(gevierd, { aantal: 7, punten: 160, wijken: ['Oost', 'West'], kampioen: false }), ['t100', 'wijk:West']);
});

test('wie al speelde krijgt geen verlate confetti: het lijstje begint met wat al bereikt was', () => {
  const stand = { aantal: 14, punten: 190, wijken: ['Oost'], kampioen: false };
  const stilGevuld = feestMomenten([], stand);
  assert.deepEqual(stilGevuld, ['eerste', 't100', 'wijk:Oost']);
  assert.deepEqual(feestMomenten(stilGevuld, stand), []);
});

// waarom er confetti is (19 september 2026, feedback van Lin): elk feest zegt in één zin wat je bereikt hebt
test('elke soort feest krijgt zijn eigen zin, met de echte punten', () => {
  const info = { punten: 160, plaats: 'Zwolle', speeltuinen: 95 };
  assert.deepEqual(zinnen(['wijk:Assendorp'], info), ['Wijk Assendorp compleet! +50 punten']);
  assert.deepEqual(zinnen(['kampioen'], info), ['Speeltuinkampioen! Je hebt alle 95 speeltuinen van Zwolle gevonden']);
  assert.deepEqual(zinnen(['eerste'], info), ['Je eerste speeltuin! +10 punten. De jacht is begonnen']);
  assert.deepEqual(zinnen(['soort:sk'], info), ['Je eerste skatebaan! +30 bonuspunten']);
  assert.deepEqual(zinnen(['soort:bos'], info), ['Je eerste speelbos! +25 bonuspunten'], 'een speelbos is een speeltuin: alleen de ontdekbonus is extra');
  assert.deepEqual(zinnen([], info), []);
});

test('de zinnen volgen de waarden in PT, niet een vast getal', () => {
  const { PT } = new Function(m[1] + '; return {PT};')();
  assert.ok(zinnen(['wijk:Oost'], {})[0].endsWith(`+${PT.wijk} punten`));
  assert.ok(zinnen(['soort:tv'], {})[0].endsWith(`+${PT.plek + PT.soort} bonuspunten`));
  assert.ok(zinnen(['eerste'], {})[0].includes(`+${PT.speeltuin} punten`));
});

test('meerdere mijlpalen tegelijk: allemaal genoemd, het grootste eerst', () => {
  const info = { punten: 310, plaats: 'Meppel', speeltuinen: 12 };
  assert.deepEqual(zinnen(['t300', 'wijk:West', 'kampioen'], info),
    ['Speeltuinkampioen! Je hebt alle 12 speeltuinen van Meppel gevonden', 'Wijk West compleet! +50 punten', 'Je bent nu Speeltuinbaas: 310 punten']);
  assert.deepEqual(zinnen(['eerste', 'soort:di'], info), ['Je eerste dierenplek! +30 bonuspunten'], 'is je eerste plek een dierenweide, dan zegt de soortzin het al');
});

test('een wijknaam die al met Wijk begint krijgt het woord niet dubbel', () => {
  assert.deepEqual(zinnen(['wijk:Wijk01-Arkel'], {}), ['Wijk01-Arkel compleet! +50 punten']);
  assert.deepEqual(zinnen(['wijk:Wijk bij Duurstede'], {}), ['Wijk bij Duurstede compleet! +50 punten']);
});

test('elke zin heeft een pictogram, en nergens een gedachtestreepje', () => {
  const alles = feestRedenen(['kampioen', 'wijk:Oost', 't100', 'soort:zw', 'eerste'], { punten: 100, plaats: 'Kampen', speeltuinen: 3 });
  for (const r of alles) {
    assert.ok(r.ico && r.tekst, 'pictogram en tekst');
    assert.ok(!/[\u2013\u2014]/.test(r.tekst), `streepje in: ${r.tekst}`);
  }
});

test('de melding blijft minstens zo lang staan als de confetti, met leestijd per extra zin', () => {
  const confettiDuur = [4000, 4600, 5600];
  for (const maat of [0, 1, 2]) assert.ok(feestMeldingMs(maat, 1) >= confettiDuur[maat] + 1000);
  assert.equal(feestMeldingMs(1, 3) - feestMeldingMs(1, 1), 3000);
});

const { feestMaat } = new Function(m[1] + '; return {feestMaat};')();

test('een nieuwe soort is ook een feest, één keer per soort', () => {
  const stand = { aantal: 3, punten: 50, soorten: ['tv'], wijken: [], kampioen: false };
  assert.deepEqual(feestMomenten(['eerste'], stand), ['soort:tv']);
  assert.deepEqual(feestMomenten(['eerste', 'soort:tv'], stand), [], 'het tweede trapveldje viert niet opnieuw');
  assert.deepEqual(feestMomenten(['eerste', 'soort:tv'], { ...stand, soorten: ['tv', 'sk'] }), ['soort:sk']);
  assert.deepEqual(zinnen(['soort:sk'], {}), ['Je eerste skatebaan! +30 bonuspunten'], 'de feestmelding noemt dezelfde bonus als de afvinkmelding');
  assert.ok(afvinkMelding(P[5], true).endsWith('30 bonuspunten'));
});

test('met mate: klein feest bij een soort, gewoon bij een titel of wijk, groot bij kampioen', () => {
  assert.equal(feestMaat(['soort:di']), 0);
  assert.equal(feestMaat(['eerste', 'soort:di']), 1);
  assert.equal(feestMaat(['t100']), 1);
  assert.equal(feestMaat(['wijk:Oost', 'soort:zw']), 1);
  assert.equal(feestMaat(['kampioen', 'wijk:West']), 2);
});

// scoreoverzicht (18 september 2026): wat je hebt en wat je nog moet, per trede, plus bonus en totaal
const { scoreOverzicht } = new Function(m[1] + '; return {scoreOverzicht};')();

test('het scoreoverzicht telt op tot hetzelfde totaal als de puntentelling', () => {
  // 2 speeltuinen (20) + 1 wijk (50) + 2 trapveldjes en 1 skatebaan (15) + 2 soorten (50) = 135
  const o = scoreOverzicht(P, v(1, 2, 4, 5, 6), 1, 3);
  assert.deepEqual(o.delen, { speeltuin: 20, wijk: 50, plek: 15, soort: 50, toegevoegd: 0, bevestigd: 0, gemeld: 0, foto: 0 });
  assert.equal(o.bonus, 65);
  assert.equal(o.punten, 135);
  assert.equal(o.punten, puntenTel(P, v(1, 2, 4, 5, 6), 1).punten);
  assert.equal(o.delen.speeltuin + o.delen.wijk + o.bonus, o.punten);
});

test('per trede: wat je hebt, wat je nog moet, en behaald is behaald', () => {
  const o = scoreOverzicht(P, v(1, 2, 4, 5, 6), 1, 3);
  const [ontdekker, baas, kampioen] = o.treden;
  assert.deepEqual([ontdekker.naam, ontdekker.heb, ontdekker.nog, ontdekker.klaar], ['Ontdekker', 100, 0, true]);
  assert.deepEqual([baas.naam, baas.heb, baas.doel, baas.nog, baas.klaar], ['Speeltuinbaas', 135, 300, 165, false]);
  assert.deepEqual([kampioen.heb, kampioen.doel, kampioen.nog, kampioen.eenheid], [2, 3, 1, 'speeltuinen']);
});

test('een beginner ziet nul, en een plaats zonder speeltuinen maakt niemand kampioen', () => {
  const leeg = scoreOverzicht(P, {}, 0, 3);
  assert.equal(leeg.punten, 0);
  assert.deepEqual(leeg.treden.map(x => x.nog), [100, 300, 3]);
  assert.equal(scoreOverzicht([], {}, 0, 0).treden[2].klaar, false);
});
