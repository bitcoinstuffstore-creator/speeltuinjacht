// Wijzigingsdatum per pagina (14 dec 2026, AEO): gewijzigd.json bewaart per pagina een kenmerk van de inhoud en een datum.
// De datum mag alleen opschuiven als de inhoud verandert: een sitemap waarin elke pagina de bouwdatum draagt, zegt niets.
// Het blok #TESTBAAR-GW uit gen_site.py draait hier los (gen_site.py zelf importeren zou een bouwslot en een log aanmaken).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const gen = fs.readFileSync(path.join(__dirname, '..', 'gen_site.py'), 'utf8');
const blok = /#TESTBAAR-GW[^\n]*\n([\s\S]*?)#\/TESTBAAR-GW/.exec(gen);
assert.ok(blok, 'blok #TESTBAAR-GW ontbreekt in gen_site.py');

// voert stappen uit in één Python-proces per 'bouw'; elke bouw leest gewijzigd.json opnieuw van schijf
function bouw(map, dag, code) {
  const py = 'import os, json, re as _re, sys\nSP=sys.argv[1]\n' + blok[1] +
    `\n_gw_vandaag=lambda: ${JSON.stringify(dag)}\nuit=[]\n${code}\ngw_schrijven()\nprint(json.dumps(uit))`;
  return JSON.parse(execFileSync('python3', ['-c', py, map]).toString());
}
const tijdelijk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sj-gw-'));
const lees = (map) => fs.readFileSync(path.join(map, 'gewijzigd.json'), 'utf8');

test('de datum blijft staan zolang de inhoud gelijk is, en schuift op als die verandert', () => {
  const map = tijdelijk();
  assert.deepEqual(bouw(map, '2026-12-14', "uit.append(gw_datum('meppel','p',{'n':112}))"), ['2026-12-14']);
  assert.deepEqual(bouw(map, '2026-12-20', "uit.append(gw_datum('meppel','p',{'n':112}))"), ['2026-12-14'], 'zelfde inhoud, latere bouw');
  assert.deepEqual(bouw(map, '2026-12-21', "uit.append(gw_datum('meppel','p',{'n':113}))"), ['2026-12-21'], 'andere inhoud');
  assert.deepEqual(bouw(map, '2026-12-22', "uit.append(gw_datum('meppel','p',{'n':113}))"), ['2026-12-21']);
});

test('speeltuinen: alleen de veranderde speelplek krijgt een nieuwe datum, een verdwenen nummer vervalt', () => {
  const map = tijdelijk();
  const a = "[{'id':0,'s':'Tulpenstraat'},{'id':1,'s':'Ereprijs'},{'id':10,'s':'Mensinge'}]";
  assert.deepEqual(bouw(map, '2026-12-14', `uit.append(gw_speeltuinen('meppel',${a}))`), [{ 0: '2026-12-14', 1: '2026-12-14', 10: '2026-12-14' }]);
  const b = "[{'id':0,'s':'Tulpenstraat'},{'id':1,'s':'Ereprijs','ts':{'swing':2}},{'id':11,'s':'Nieuw'}]";
  assert.deepEqual(bouw(map, '2026-12-20', `uit.append(gw_speeltuinen('meppel',${b}))`), [{ 0: '2026-12-14', 1: '2026-12-20', 11: '2026-12-20' }]);
  const stand = JSON.parse(lees(map));
  assert.deepEqual(Object.keys(stand.meppel.s), ['2026-12-14', '2026-12-20']);
  assert.deepEqual(Object.keys(stand.meppel.s['2026-12-14']), ['0'], 'nummer 10 bestaat niet meer');
  assert.deepEqual(bouw(map, '2026-12-25', `uit.append(gw_groepen(gw_speeltuinen('meppel',${b})))`), [{ '2026-12-14': [0], '2026-12-20': [1, 11] }]);
});

test('een nummer dat twee keer voorkomt telt één keer, en maakt de stand niet onrustig', () => {
  const map = tijdelijk();
  const a = "[{'id':69,'s':'De Schuilplaats'},{'id':69,'s':'Dingstedepad'},{'id':70,'s':'Lepelaar'}]";
  assert.deepEqual(bouw(map, '2026-12-14', `uit.append(gw_speeltuinen('meppel',${a}))`), [{ 69: '2026-12-14', 70: '2026-12-14' }]);
  const eerst = lees(map);
  assert.deepEqual(bouw(map, '2026-12-20', `uit.append(gw_speeltuinen('meppel',${a}))`), [{ 69: '2026-12-14', 70: '2026-12-14' }]);
  assert.equal(lees(map), eerst);
  // alleen een wijziging in de eerste (de plek die de speeltuinpagina toont) verschuift de datum
  const b = a.replace("'s':'Dingstedepad'", "'s':'Dingstedepad','m2':75");
  assert.deepEqual(bouw(map, '2026-12-21', `uit.append(gw_speeltuinen('meppel',${b}))`), [{ 69: '2026-12-14', 70: '2026-12-14' }]);
  const c = a.replace("'s':'De Schuilplaats'", "'s':'De Schuilplaats','m2':75");
  assert.deepEqual(bouw(map, '2026-12-22', `uit.append(gw_speeltuinen('meppel',${c}))`), [{ 69: '2026-12-22', 70: '2026-12-14' }]);
});

test('het bestand is stabiel: één regel per plaats, en een bouw zonder wijziging laat het met rust', () => {
  const map = tijdelijk();
  const stap = "gw_datum('zwolle','p','x'); gw_datum('/','/over/','tekst'); gw_speeltuinen('meppel',[{'id':2},{'id':1}]); gw_datum('meppel','p','y')";
  bouw(map, '2026-12-14', stap);
  const eerst = lees(map);
  assert.deepEqual(eerst.trim().split('\n').map((r) => r.split(':')[0]), ['{', '"/"', '"meppel"', '"zwolle"', '}']);
  const tijd = fs.statSync(path.join(map, 'gewijzigd.json')).mtimeMs;
  bouw(map, '2026-12-30', stap);
  assert.equal(lees(map), eerst);
  assert.equal(fs.statSync(path.join(map, 'gewijzigd.json')).mtimeMs, tijd, 'niet opnieuw geschreven');
  // een plaats die in een bouw niet meedoet (bouw zonder .stats_key.txt) houdt zijn datums
  bouw(map, '2026-12-31', "gw_datum('zwolle','p','x2')");
  assert.ok(JSON.parse(lees(map)).meppel.s['2026-12-14']);
});

test('kenmerk van een vaste pagina: de leesbare tekst, zonder stijl en script', () => {
  const [a, b, c] = bouw(tijdelijk(), '2026-12-14',
    "uit+= [zichtbare_tekst('<style>p{color:red}</style><h1>Over</h1><script>var a=1</script><p>Tekst</p>')," +
    "zichtbare_tekst('<style>p{color:blue}</style><h1>Over</h1>\\n<script>var a=2</script><p class=\"x\">Tekst</p>')," +
    "zichtbare_tekst('<h1>Over</h1><p>Andere tekst</p>')]");
  assert.equal(a, 'Over Tekst'); assert.equal(b, a); assert.notEqual(c, a);
});

test('de sitemaps en de JSON-LD halen hun datum uit dezelfde bron, en AEO=0 slaat alles over', () => {
  assert.ok(gen.includes("AEO = os.environ.get('AEO','1') == '1'"));
  assert.ok(gen.includes('<lastmod>{LASTMOD[u]}</lastmod>" if AEO and u in LASTMOD'), 'lastmod alleen met AEO en alleen waar een datum bekend is');
  assert.ok(gen.includes("pagina['dateModified'] = d"));
  assert.ok(gen.includes('if AEO: gw_schrijven()'), 'zonder AEO blijft gewijzigd.json ongemoeid');
  assert.ok(!/lastmod>\{?_gw_vandaag|lastmod>\{?vandaag/.test(gen), 'nooit de bouwdatum rechtstreeks als lastmod');
});
