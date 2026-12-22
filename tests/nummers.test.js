// Vaste nummers per speelplek (22 dec 2026). Aan het nummer van een speeltuin hangen de voortgang op toestellen, foto's,
// opmerkingen en meldingen: dat mag nooit veranderen. Een veldje vlak bij een speeltuin kreeg vroeger hetzelfde nummer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const gen = fs.readFileSync(path.join(__dirname, '..', 'gen_site.py'), 'utf8');
const stuk = gen.slice(gen.indexOf('def ids_lezen(pad):'), gen.indexOf('import re as _re\n_BOS='));

// Draait de echte functies uit gen_site.py in een lege map. Elke bouw is [speeltuinen, andere plekken]; geeft per bouw de nummers.
function bouwen(start, bouwen_) {
  const map = fs.mkdtempSync(path.join(os.tmpdir(), 'sj-nummers-'));
  try {
    fs.mkdirSync(path.join(map, 'ids'));
    if (start) fs.writeFileSync(path.join(map, 'ids', 'x_ids.json'), JSON.stringify(start));
    const py = `import json,math,os,sys,time,contextlib\nd=json.load(sys.stdin); SP=d['sp']; uit=[]; g={'slug':'x'}\n${stuk}\n` +
      `with contextlib.redirect_stdout(sys.stderr):\n for sp,wp in d['bouwen']:\n  a=stabiele_ids(g,sp); b=soort_ids(g,wp,a); uit.append({'sp':a,'wp':b,'dub':dubbele_nummers([{'id':i} for i in a+b])})\n` +
      `print(json.dumps({'uit':uit,'m':ids_lezen(SP+'/ids/x_ids.json')}))`;
    return JSON.parse(execFileSync('python3', ['-c', py], { input: JSON.stringify({ sp: map, bouwen: bouwen_ }), stdio: ['pipe', 'pipe', 'ignore'] }).toString());
  } finally { fs.rmSync(map, { recursive: true, force: true }); }
}
const pl = (lat, lon, t) => ({ lat, lon, ...(t ? { t } : {}) });
const A = pl(52.5, 6.1), B = pl(52.51, 6.1);
const bij = (t, m = 10, p = A) => pl(p.lat + m / 111000, p.lon, t);   // m meter ten noorden van p
const sl = (p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

test('een veldje vlak bij of op een speeltuin krijgt een eigen nummer', () => {
  const { uit } = bouwen(null, [[[A, B], [bij('bb'), bij('tv', 0), bij('tt', 5)]]]);
  assert.deepEqual(uit[0].sp, [0, 1]);
  assert.deepEqual(uit[0].wp, [2, 3, 4]);
  assert.deepEqual(uit[0].dub, []);
});

test('overgang: speeltuinen houden hun nummer, alleen het dubbele veldje verandert, en daarna blijft alles gelijk', () => {
  const dub = bij('bb'), los = pl(52.52, 6.1, 'tv'), los2 = bij('tt', 10, los);
  const oud = { next: 8, ids: { [sl(A)]: 0, [sl(B)]: 5, [sl(dub)]: 0, [sl(los)]: 7, [sl(los2)]: 7 } };
  const b = [[A, B], [los2, dub, los]];
  const { uit, m } = bouwen(oud, [b, b, [[B, A], [los, los2, dub]]]);
  assert.deepEqual(uit[0].sp, [0, 5]);
  assert.equal(uit[0].wp[2], 7, 'het veldje dat er het eerst stond houdt zijn nummer');
  assert.ok(uit[0].wp[0] >= 8 && uit[0].wp[1] >= 8);
  assert.deepEqual(uit[1], uit[0], 'tweede bouw geeft dezelfde nummers');
  assert.deepEqual(uit[2].sp, [5, 0]);
  assert.deepEqual(uit[2].wp, [uit[0].wp[2], uit[0].wp[0], uit[0].wp[1]], 'volgorde maakt niet uit');
  for (const [k, v] of Object.entries(oud.ids)) assert.equal(m.ids[k], v, 'de oude lijst blijft staan');
});

test('een verschoven plek houdt zijn nummer, ook met een andere soort ernaast', () => {
  const { uit } = bouwen(null, [[[A], [bij('bb', 10), bij('tv', 14)]], [[bij(undefined, 3)], [bij('tv', 11), bij('bb', 13)]]]);
  assert.deepEqual(uit[1].sp, uit[0].sp);
  assert.deepEqual(uit[1].wp, [uit[0].wp[1], uit[0].wp[0]]);
});

test('een nieuwe speeltuin neemt geen nummer over van een buurspeeltuin of een veldje', () => {
  const veld = pl(52.52, 6.1, 'bb');
  const { uit } = bouwen(null, [[[A], [veld]], [[bij(undefined, 15), bij(undefined, 8, veld), A], [veld]]]);
  assert.equal(uit[1].sp[2], uit[0].sp[0]);
  assert.deepEqual(uit[1].wp, uit[0].wp);
  assert.deepEqual(uit[1].dub, []);
});

test('komt een verdwenen speeltuin terug, dan krijgt hij zijn eigen nummer en wijkt het veldje', () => {
  const veld = bij('tt');
  const oud = { next: 1, ids: { [sl(A)]: 0, [sl(veld)]: 0 } };
  const { uit } = bouwen(oud, [[[], [veld]], [[A], [veld]]]);
  assert.deepEqual(uit[1].sp, [0]);
  assert.deepEqual(uit[1].dub, []);
});

test('twee plekken van dezelfde soort op hetzelfde punt', () => {
  const b = [[A], [bij('tt'), bij('tt')]];
  const { uit } = bouwen(null, [b, b]);
  assert.deepEqual(uit[0].dub, []);
  assert.deepEqual(uit[1], uit[0]);
});

test('een bouw deelt nooit nummers uit vanaf 9000 (goedgekeurde voorstellen)', () => {
  assert.throws(() => bouwen({ next: 9000, ids: {} }, [[[A], []]]));
});

test('build_page gebruikt voor andere soorten soort_ids en houdt weggehaalde speeltuinen gereserveerd', () => {
  assert.ok(gen.includes("wids=soort_ids(g,wp,set(ids)|set(WEG.get(g['slug'],{})))"));
  assert.ok(!/stabiele_ids\(g,wp\)/.test(gen));
  assert.ok(gen.includes('dub=dubbele_nummers(pgs)'));
});
