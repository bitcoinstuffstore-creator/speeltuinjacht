// Melden dat een plek nooit een openbare speelplek was (9 december 2026, feedback van Bas via LinkedIn):
// een schoolplein dat altijd op slot zit of een speeltoestel in iemands tuin. Zelfde route als de weg-melding
// (twee ouders), maar bevestigd gaat de plek helemaal van de kaart in plaats van grijs te worden.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const H = require('./hulp');

// kleine nep-KV, genoeg voor de weg-routes
function nepEnv() {
  const kv = new Map();
  return {
    SJDATA: {
      get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
      put: async (k, v) => { kv.set(k, v); },
      delete: async (k) => { kv.delete(k); },
      list: async () => ({ keys: [...kv.keys()].map((name) => ({ name })) }),
    },
  };
}
async function api() {
  const mod = await import(pathToFileURL(path.join(__dirname, '..', 'functions', 'api', '[[path]].js')).href);
  return async (env, method, pad, body) => {
    const request = new Request('https://speeltuinjacht.nl/api/' + pad.join('/'), {
      method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    const res = await mod.onRequest({ request, env, params: { path: pad }, waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
}

test('server: de reden "nooit" wordt bewaard en pas na twee ouders bevestigd', async () => {
  const roep = await api(), env = nepEnv();
  let r = await roep(env, 'POST', ['meppel', 'weg'], { id: '17', s: 'Schoolplein', r: 'nooit' });
  assert.equal(r.status, 200);
  assert.equal(r.json.st, 'wacht', 'één melding haalt nooit iets weg');
  r = await roep(env, 'GET', ['meppel', 'weg']);
  assert.deepEqual(r.json, [{ id: '17', st: 'wacht', ja: 1, nee: 0, r: 'nooit' }]);
  r = await roep(env, 'POST', ['meppel', 'weg', 'bevestig'], { id: '17', stem: 'ja' });
  assert.equal(r.json.st, 'ok');
  r = await roep(env, 'GET', ['meppel', 'weg']);
  assert.equal(r.json[0].r, 'nooit');
});

test('server: zonder reden of met onzin blijft het een gewone weg-melding', async () => {
  const roep = await api(), env = nepEnv();
  await roep(env, 'POST', ['meppel', 'weg'], { id: '5', s: 'A' });
  await roep(env, 'POST', ['meppel', 'weg'], { id: '6', s: 'B', r: '<script>' });
  const r = await roep(env, 'GET', ['meppel', 'weg']);
  assert.deepEqual(r.json.map((w) => w.r), ['weg', 'weg']);
});

test('kaart: een bevestigde niet-openbare plek staat niet meer op de kaart, een weggehaalde wel (grijs)', () => {
  assert.match(kaart, /function zichtbaar\(\)\{return filterLijst\(P\.filter\(p=>!p\.prive\),store,filter,CATDIM\)\}/);
  assert.match(kaart, /const weg=st==='ok', prive=weg&&r==='nooit';/);
  const P = [{ id: 1, w: 'a' }, { id: 2, w: 'a', weg: true }, { id: 3, w: 'a', weg: true, prive: true }];
  const zicht = H.filterLijst(P.filter((p) => !p.prive), {}, null, {});
  assert.deepEqual(zicht.map((p) => p.id), [1, 2]);
});

test('kaart: de knop staat naast de weg-melding en stuurt de reden mee', () => {
  assert.match(kaart, /data-reden="nooit">Dit is geen openbare speelplek<\/button>/);
  assert.match(kaart, /body:JSON\.stringify\(\{id:String\(id\),s:p\.s\|\|'',r\}\)/);
  assert.match(kaart, /na schooltijd open is, is wel een speelplek/);
});

test('kaart: de knop "dichtstbij" stuurt niemand naar een plek die weg of niet openbaar is', () => {
  assert.match(kaart, /if\(store\[p\.id\]\?\.v\|\|p\.weg\)continue;/);
});

test('kaart: wie zelf meldde krijgt "Jouw melding" te zien, niet de vraag of het klopt', () => {
  // mijnWeg bewaart de nummers als tekst (uit data-wegmeld), p.id is een getal
  assert.match(kaart, /eigen=mijnWeg\.includes\(String\(p\.id\)\)/);
  assert.match(kaart, /if\(!mijnWeg\.includes\(id\)\)\{mijnWeg\.push\(id\)/);
});
