// Ouders kunnen ook andere soorten toevoegen (20 september 2026, vraag Mario).
// Daarvoor moeten het formulier op de kaart en de controle op de server dezelfde lijst gebruiken.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {VOORSTEL_SOORTEN,soortGeldig,soortNaarPlek,soortNaam,SOORTWOORD};')();
const api = fs.readFileSync(path.join(__dirname, '..', 'functions', 'api', '[[path]].js'), 'utf8');

test('de server kent precies dezelfde soorten als het formulier', () => {
  const m = /const SOORTEN = \[([^\]]*)\]/.exec(api);
  assert.ok(m, 'de lijst SOORTEN ontbreekt in de api');
  const server = m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean);
  const kaartLijst = K.VOORSTEL_SOORTEN.map((s) => s.k).filter(Boolean);
  assert.deepEqual(server.slice().sort(), kaartLijst.slice().sort(),
    'server en formulier moeten dezelfde soorten aanbieden');
});

test('speeltuin is de eerste keuze en heeft geen eigen soort', () => {
  assert.equal(K.VOORSTEL_SOORTEN[0].k, '');
  assert.equal(K.VOORSTEL_SOORTEN[0].naam, 'Speeltuin');
  assert.deepEqual(K.soortNaarPlek(''), {}, 'een speeltuin krijgt geen extra veld');
});

test('zwemwater kan een ouder niet zelf toevoegen', () => {
  assert.ok(!K.VOORSTEL_SOORTEN.some((s) => s.k === 'zw'), 'zwemplek hoort niet in het formulier');
  assert.ok(!/'zw'/.test(/const SOORTEN = \[([^\]]*)\]/.exec(api)[1]), 'en ook niet in de controle op de server');
});

test('een speelbos blijft een speeltuin, de rest wordt een bonusplek', () => {
  assert.deepEqual(K.soortNaarPlek('bos'), { b: 1 }, 'een speelbos telt mee voor je wijk');
  assert.deepEqual(K.soortNaarPlek('sk'), { t: 'sk' });
  assert.deepEqual(K.soortNaarPlek('tv'), { t: 'tv' });
});

test('onzin valt terug op een gewone speeltuin', () => {
  for (const raar of ['', null, undefined, 'xx', 'zw', '<script>']) {
    assert.deepEqual(K.soortNaarPlek(raar), {}, `${raar} hoort geen eigen soort te krijgen`);
  }
  assert.ok(K.soortGeldig(''));
  assert.ok(!K.soortGeldig('zw'));
  assert.ok(!K.soortGeldig('onzin'));
});

test('elke soort in het formulier heeft ook een woord voor de meldingen', () => {
  for (const s of K.VOORSTEL_SOORTEN) {
    if (!s.k) continue;
    assert.ok(K.SOORTWOORD[s.k], `SOORTWOORD mist ${s.k}, dan klopt de melding bij een nieuwe soort niet`);
  }
});

test('de soort gaat mee naar de server en komt er weer uit', () => {
  assert.match(kaart, /k:k\|\|undefined/, 'het formulier stuurt de gekozen soort mee');
  assert.match(api, /if \(k\) v\.k = k;/, 'de server bewaart de soort');
  assert.match(api, /k: v\.k \|\| ''[\s\S]{0,200}st: 'wacht'/, 'en geeft hem terug in de publieke lijst');
});

test('een toegevoegde bonusplek telt niet mee voor de wijk of voor Speeltuinkampioen', () => {
  const m = /if\(v\.st==='ok'&&v\.nr&&!byId\[v\.nr\]\)\{([\s\S]*?)\n      \}/.exec(kaart);
  assert.ok(m, 'het blok dat een goedgekeurd voorstel op de kaart zet ontbreekt');
  assert.match(m[1], /if\(!p\.t\)\{PW\.push\(p\)/, 'alleen een speeltuin hoort bij PW en de wijken');
});

test('de meldingsmail noemt de soort', () => {
  assert.match(api, /Voorgestelde \$\{SOORTNAAM\[k\] \|\| 'speeltuin'\}/);
});
