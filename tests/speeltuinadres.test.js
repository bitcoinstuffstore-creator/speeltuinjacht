// Eigen adres per speeltuin (25 nov 2026, advies Fable spoor A): de kaartpagina, de functie en gen_site.py moeten
// hetzelfde adres maken, anders stuurt de functie elke gedeelde link door (of erger: de sitemap klopt niet).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {slugify};')();
const fn = fs.readFileSync(path.join(__dirname, '..', 'functions', 'speeltuin', '[[path]].js'), 'utf8');
const mf = /\/\*SLUG\*\/([\s\S]*?)\/\*\/SLUG\*\//.exec(fn);
const F = new Function(mf[1] + '; return {slugify,speeltuinNaam};')();

const namen = ["Speeltuin Ambonstraat", "Speeltuin 't Hoekje (noord)", 'Speelbos Ëlsenhof', "Den Haag: Blauwe druifjespad", 'Speeltuin zonder straatnaam',
  'Speeltuin Straße', 'Een heel lange naam van een speeltuin die echt veel te lang is voor een adres in de adresbalk van de browser'];

test('kaartpagina en functie maken hetzelfde adres', () => {
  for (const n of namen) assert.equal(K.slugify(n), F.slugify(n), n);
  assert.equal(F.slugify("Speeltuin 't Hoekje (noord)"), 'speeltuin-t-hoekje-noord');
  assert.ok(F.slugify(namen[6]).length <= 60);
});

test('gen_site.py maakt hetzelfde adres', () => {
  const py = 'import sys,json,importlib.util;sys.argv=["x"];' +
    'import re,unicodedata\n' +
    'def slugify(t):\n t=unicodedata.normalize("NFKD",str(t or "")).encode("ascii","ignore").decode().lower()\n return re.sub(r"[^a-z0-9]+","-",t).strip("-")[:60].rstrip("-")\n' +
    'print(json.dumps([slugify(n) for n in json.loads(sys.stdin.read())]))';
  // de functie in gen_site.py moet letterlijk deze regels bevatten
  const gen = fs.readFileSync(path.join(__dirname, '..', 'gen_site.py'), 'utf8');
  assert.ok(gen.includes("t=_ud.normalize('NFKD',str(t or '')).encode('ascii','ignore').decode().lower()"));
  assert.ok(gen.includes("return _re.sub(r'[^a-z0-9]+','-',t).strip('-')[:60].rstrip('-')"));
  const uit = JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify(namen) }).toString());
  namen.forEach((n, i) => assert.equal(uit[i], F.slugify(n), n));
});

test('naam van een speeltuin zoals de kaart hem toont', () => {
  assert.equal(F.speeltuinNaam({ n: 'Speeltuin Ambonstraat', o: 'noord' }), 'Speeltuin Ambonstraat (noord)');
  assert.equal(F.speeltuinNaam({ s: 'Onbekende straat' }), 'Speeltuin zonder straatnaam');
  assert.equal(F.speeltuinNaam({ nm: 'Skatebaan Oost', t: 'sk' }), 'Skatebaan Oost');
});
