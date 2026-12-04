// Terugkomen meten (19 september 2026): eerste dag op het toestel, één stap per dag mee met de 'view'-telling.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const K = new Function(mk[1] + '; return {TERUGBAKKEN,dagIso,dagenTussen,terugEerst,terugBak};')();

const start = fs.readFileSync(path.join(__dirname, '..', 'landing_template_v2.html'), 'utf8');
const ms = /\/\*TERUG\*\/([\s\S]*?)\/\*\/TERUG\*\//.exec(start);
assert.ok(ms, 'TERUG-blok ontbreekt in landing_template_v2.html');
const S = new Function(ms[1] + '; return {dagIso,terugEerst};')();

const apiPad = path.join(__dirname, '..', 'functions', 'api', '[[path]].js');

test('de stap volgt het aantal dagen sinds het eerste bezoek', () => {
  const b = (eerst, vandaag) => K.terugBak(eerst, null, vandaag);
  assert.equal(b('2026-09-19', '2026-09-19'), 'dag0');
  assert.equal(b('2026-09-19', '2026-09-20'), 'dag1-6');
  assert.equal(b('2026-09-19', '2026-09-25'), 'dag1-6');
  assert.equal(b('2026-09-19', '2026-09-26'), 'dag7-29');
  assert.equal(b('2026-09-19', '2026-10-18'), 'dag7-29');
  assert.equal(b('2026-09-19', '2026-10-19'), 'dag30+');
  assert.equal(b('2026-10-24', '2026-10-26'), 'dag1-6', 'de wintertijd (25 okt) verschuift niets');
  assert.equal(b('2026-09-20', '2026-09-19'), 'dag0', 'een klok die achterloopt geeft geen negatieve dag');
  assert.equal(b('oud', '2026-09-19'), 'oud');
});

test('één keer per dag: dezelfde dag nog eens telt niet', () => {
  assert.equal(K.terugBak('2026-09-19', '2026-09-19', '2026-09-19'), null);
  assert.equal(K.terugBak('2026-09-19', '2026-09-19', '2026-09-20'), 'dag1-6');
});

test('eerste dag: nieuw toestel krijgt vandaag, wie al gegevens had krijgt oud, een bekende waarde blijft', () => {
  for (const F of [K, S]) {
    assert.equal(F.terugEerst(null, [], '2026-09-19'), '2026-09-19');
    assert.equal(F.terugEerst(null, ['sj-test', 'andere-site'], '2026-09-19'), '2026-09-19', 'testvlag en vreemde sleutels tellen niet');
    assert.equal(F.terugEerst(null, ['sj-meppel'], '2026-09-19'), 'oud');
    assert.equal(F.terugEerst(null, ['sj-why-gezien'], '2026-09-19'), 'oud');
    assert.equal(F.terugEerst('2026-09-01', ['sj-meppel'], '2026-09-19'), '2026-09-01');
    assert.equal(F.terugEerst('oud', [], '2026-09-19'), 'oud');
    assert.equal(F.terugEerst('rommel', [], '2026-09-19'), '2026-09-19');
    assert.equal(F.dagIso(new Date(2026, 8, 5)), '2026-09-05', 'lokale datum, met voorloopnul');
  }
});

test('de kaartpagina legt de eerste dag vast voordat ze zelf iets opslaat', () => {
  const eerst = kaart.indexOf("localStorage.setItem('sj-eerst'");
  const eersteEigen = kaart.search(/localStorage\.setItem\((STOREKEY|FEESTKEY|KEUZEKEY|TITELKEY)/);
  assert.ok(eerst > 0 && eersteEigen > 0 && eerst < eersteEigen, 'sj-eerst moet vóór de eerste eigen opslag staan, anders lijkt elk nieuw toestel oud');
  assert.ok(/stat\('view',terugVandaag\(\)\)/.test(kaart), 'de stap gaat mee met de view-telling');
});

// nep-KV: telt schrijfacties, zodat we zien dat meten niets extra kost
function nepKV() {
  const m = new Map(); let writes = 0;
  return {
    get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v) => { writes++; m.set(k, v); },
    list: async () => ({ keys: [] }),
    get writes() { return writes; }, m,
  };
}
async function post(api, env, body) {
  const request = new Request('https://x/api/stats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const r = await api.onRequest({ request, env, params: { path: ['stats'] }, waitUntil() {} });
  return r.status;
}

test('de server telt de stap in dezelfde schrijfactie als de view, per dag', async () => {
  const api = await import(pathToFileURL(apiPad).href);
  const env = { SJDATA: nepKV() };
  assert.equal(await post(api, env, { p: 'meppel', e: 'view', r: 'dag1-6' }), 200);
  assert.equal(env.SJDATA.writes, 1, 'één schrijfactie voor view plus stap');
  await post(api, env, { p: 'meppel', e: 'view' });
  const s = JSON.parse(env.SJDATA.m.get('stats:meppel'));
  const dag = new Date().toISOString().slice(0, 10);
  assert.equal(s.view, 2);
  assert.equal(s['dag1-6'], 1);
  assert.equal(s.d[dag]['dag1-6'], 1);
  assert.equal(env.SJDATA.writes, 2);
});

test('de server negeert onbekende stappen en een stap bij iets anders dan view', async () => {
  const api = await import(pathToFileURL(apiPad).href);
  const env = { SJDATA: nepKV() };
  await post(api, env, { p: 'meppel', e: 'view', r: 'dag999' });
  await post(api, env, { p: 'meppel', e: 'checkin', r: 'dag0' });
  const s = JSON.parse(env.SJDATA.m.get('stats:meppel'));
  assert.equal(s.dag999, undefined);
  assert.equal(s.dag0, undefined);
  assert.equal(s.view, 1);
});

test('kaart, server en dashboard gebruiken dezelfde vijf stappen', () => {
  const api = fs.readFileSync(apiPad, 'utf8');
  const dash = fs.readFileSync(path.join(__dirname, '..', 'stats2_template.html'), 'utf8');
  const srv = /const TERUG = (\[[^\]]*\])/.exec(api);
  assert.ok(srv, 'TERUG-lijst ontbreekt in de API');
  assert.deepEqual(JSON.parse(srv[1].replace(/'/g, '"')), K.TERUGBAKKEN);
  for (const k of K.TERUGBAKKEN) assert.ok(dash.includes(`['${k}',`), `het dashboard toont ${k} niet`);
});
