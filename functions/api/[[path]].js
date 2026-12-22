// Speeltuinjacht API: gedeelde foto's en opmerkingen per speeltuin, opgeslagen in Workers KV.
// Routes:
//   GET  /api/:plaats/:id        -> {notes:[{text,t}], photos:[{img,t}]}
//   POST /api/:plaats/:id/note   {text}
//   POST /api/:plaats/:id/photo  {img}  (jpeg-data-URL, client verkleint vooraf)
// ruim genoeg voor de langste plaats, valkenburg-valkenburg-aan-de-geul (33 tekens); tests/plaatsslug.test.js bewaakt het
const PLAATS_RE = /^[a-z0-9-]{2,60}$/;
const ID_RE = /^\d{1,4}$/;
const GEM_RE = /^[a-z0-9]{12,40}$/;
const MAX_NOTES = 50, MAX_PHOTOS = 12, MAX_IMG = 260000, MAX_TEXT = 200;

const J = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

// Mailnotificatie bij nieuwe opmerking of foto. Doet niets zolang de
// e-mailconfiguratie (secrets) nog niet is gezet; fouten breken de API nooit.
async function notify(env, { plaats, id, soort, tekst }) {
  if (!env.RESEND_KEY || !env.NOTIFY_TO) return;
  const naam = plaats.charAt(0).toUpperCase() + plaats.slice(1);
  const link = `https://speeltuinjacht.nl/${plaats}/`;
  const onderwerp = soort === 'photo'
    ? `Nieuwe foto bij speeltuin #${id} (${naam})`
    : `Nieuwe opmerking bij speeltuin #${id} (${naam})`;
  const regel = soort === 'photo'
    ? 'Er is een nieuwe foto geplaatst.'
    : `Nieuwe opmerking: "${tekst}"`;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
      body: JSON.stringify({
        from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>',
        to: [env.NOTIFY_TO],
        subject: onderwerp,
        text: `${regel}\n\nSpeeltuin #${id} in ${naam}.\nBekijk hem op de kaart: ${link}\n\n(Automatisch bericht van Speeltuinjacht)`,
        html: `<p>${regel.replace(/</g, '&lt;')}</p><p>Speeltuin #${id} in ${naam}.<br><a href="${link}">Bekijk hem op de kaart</a></p><p style="color:#888;font-size:12px">Automatisch bericht van Speeltuinjacht</p>`,
      }),
    });
  } catch (e) { /* nooit de API laten falen op een mailfout */ }
}

const PLAATSEN = ['meppel', 'hoogeveen', 'zwolle', 'nieuwleusen', 'deventer', 'zutphen', 'echten', 'veeningen', 'staphorst', 'gorinchem', 'biddinghuizen', 'houten', 'vinkeveen', 'heerde', 'aalsmeer', 'den-ham', 'kampen', 'wapenveld'];
const TERUG = ['dag0', 'dag1-6', 'dag7-29', 'dag30+', 'oud'];   // dagen sinds het eerste bezoek op dit toestel; oud = al gegevens van voor 19 sep 2026
// Keuze van een soort speelplek (22 dec 2026, Mario): per soort een sleutel 'soortkeuze:<soort>' met een teller per dag.
// Eigen sleutels, omdat KV tot een minuut een oude stand kan teruglezen: twee soorten vlak na elkaar zouden elkaar anders wissen. De startpagina
// toont de meest gekozen soorten. Zelfde codes als LANDSOORTEN in gen_site.py (tests/soortkeuze.test.js bewaakt dat).
const SOORTKEUZE = ['sp', 'bb', 'tv', 'sk', 'tt', 'pt', 'w', 'bos', 'di', 'zw', 'fi', 'jb', 'fc', 'kl'];
/*SOORTKEUZE*/
const KEUZE_DAGEN = 90;
// telt één keuze op en laat dagen ouder dan 90 dagen vallen
function keuzeErbij(s, k, nu) {
  const dag = new Date(nu).toISOString().slice(0, 10), grens = new Date(nu - KEUZE_DAGEN * 86400000).toISOString().slice(0, 10);
  const uit = {};
  for (const d of Object.keys(s || {})) if (d >= grens) uit[d] = { ...s[d] };
  uit[dag] = uit[dag] || {};
  uit[dag][k] = (uit[dag][k] || 0) + 1;
  return uit;
}
function keuzeTotaal(s, nu) {
  const grens = new Date(nu - KEUZE_DAGEN * 86400000).toISOString().slice(0, 10), uit = {};
  for (const d of Object.keys(s || {})) if (d >= grens) for (const k of Object.keys(s[d])) uit[k] = (uit[k] || 0) + s[d][k];
  return uit;
}
/*/SOORTKEUZE*/
async function keuzeStand(env) {
  const nu = Date.now(), uit = {};
  const alle = await Promise.all(SOORTKEUZE.map((k) => env.SJDATA.get('soortkeuze:' + k, 'json')));
  for (const s of alle) Object.assign(uit, keuzeTotaal(s, nu));
  return uit;
}
const EVENTS = ['view', 'checkin', 'uncheck', 's1', 's2', 's3', 'q1', 'q2', 'q3', 'q4', 'q5', 'share', 'deep', 'steun', 'steunkaart', 'pk_weer', 'pk_nieuw', 'pk_hulp', 'pc_weer', 'pc_nieuw', 'pc_hulp', 'ck_q', 'wil', 'qr', 'fav', 'uitleg', 'app', 't100', 't300', 'kamp', 'volgende', 'foto1', 'fvraag', 'fvraag_ja', 'inst', 'inst_ja', 'inst_ok', 'school'];   // school = geopend via de nieuwsbrieflink of QR van /scholen/ (?bron=school, 26 nov 2026)
  //   // inst = kaartje 'op je beginscherm' getoond, inst_ja = op Android geinstalleerd via dat kaartje, inst_ok = appinstalled (25 nov 2026)   // foto1 = eerste foto van een speeltuin geplaatst; fvraag = terugblik om een foto getoond, fvraag_ja = daarop 'Kies een foto' (9 okt 2026)   // volgende = na het afvinken op 'Volgende: <speeltuin>' getikt (9 okt 2026)   // t100, t300, kamp = titel behaald: Ontdekker, Speeltuinbaas, Speeltuinkampioen (18 sep 2026)   // app = gestart vanaf het beginscherm of uit de Android-app (start_url ?bron=app)   // ck_q = afgevinkt via een tik op een gezichtje (proef kaart2)   // steun = klik op de steunlink, steunkaart = het kaartje is getoond; pk_ = melding aangetikt, pc_ = check-in binnen 3 uur na aantikken

/*JACHT*/
// jacht met groepscode (26 nov 2026, spoor C): losse regels, getest in tests/jacht.test.js
const JACHT_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const JACHT_TEKENS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // zonder I, O, 0 en 1: goed over te typen van papier
function jachtCode() {
  const r = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(r, (x) => JACHT_TEKENS[x % JACHT_TEKENS.length]).join('');
}
function jachtDag(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T12:00:00Z')); }
function jachtDagen(van, tot) { return Math.round((Date.parse(tot + 'T12:00:00Z') - Date.parse(van + 'T12:00:00Z')) / 86400000); }
function jachtTtl(eind) { return Math.max(86400, (jachtDagen(new Date().toISOString().slice(0, 10), eind) + 90) * 86400); }   // 90 dagen na het eind weg
function jachtNieuw(b, vandaag) {
  if (!b || typeof b !== 'object') return { error: 'geen gegevens' };
  const p = String(b.p || '');
  if (!/^[a-z0-9-]{2,60}$/.test(p)) return { error: 'ongeldige plaats' };
  const naam = String(b.naam || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (naam.length < 2) return { error: 'geef de jacht een naam' };
  const doel = Math.round(+b.doel);
  if (!(doel >= 1 && doel <= 50)) return { error: 'doel tussen 1 en 50' };
  if (!jachtDag(b.eind)) return { error: 'ongeldige einddatum' };
  const d = jachtDagen(vandaag, b.eind);
  if (d < 1 || d > 120) return { error: 'einddatum tussen morgen en 120 dagen' };
  return { doc: { p, naam, doel, start: vandaag, eind: b.eind, n: 0, v: 0, g: 0, u: {}, t: Date.now() } };
}
// b = {e:'doe'} bij meedoen, {e:'tel', id, d:1|-1, gehaald:true|false} bij afvinken of weghalen.
// gehaald: +1 als dit toestel net het doel haalde, -1 als het er door weghalen weer onder zakte.
function jachtTel(doc, b, vandaag) {
  if (!b || typeof b !== 'object') return { error: 'geen gegevens' };
  if (vandaag > doc.eind) return { error: 'deze jacht is afgelopen' };
  const nieuw = { ...doc, u: { ...(doc.u || {}) }, t: Date.now() };
  if (b.e === 'doe') { nieuw.n = (nieuw.n || 0) + 1; return { doc: nieuw }; }
  if (b.e !== 'tel') return { error: 'onbekend' };
  const id = String(b.id || '');
  if (!/^\d{1,5}$/.test(id)) return { error: 'ongeldige speeltuin' };
  const d = b.d === -1 ? -1 : 1;
  if (d === 1 && Object.keys(nieuw.u).length >= 2000 && !nieuw.u[id]) return { error: 'te veel' };
  nieuw.v = Math.max(0, (nieuw.v || 0) + d);
  const u = Math.max(0, (nieuw.u[id] || 0) + d);
  if (u) nieuw.u[id] = u; else delete nieuw.u[id];
  if (b.gehaald === true) nieuw.g = (nieuw.g || 0) + 1;
  if (b.gehaald === false) nieuw.g = Math.max(0, (nieuw.g || 0) - 1);
  return { doc: nieuw };
}
function jachtOpenbaar(doc, vandaag) {
  return { p: doc.p, naam: doc.naam, doel: doc.doel, start: doc.start, eind: doc.eind, deelnemers: doc.n || 0, bezoeken: doc.v || 0,
    speeltuinen: Object.keys(doc.u || {}).length, gehaald: doc.g || 0, afgelopen: vandaag > doc.eind, dagen: Math.max(0, jachtDagen(vandaag, doc.eind)) };
}
/*/JACHT*/

/*GEBREK*/
// opmerking van een ouder die op een gebrek wijst (spoor E, 26 nov 2026): grove woordenlijst, liever een melding te veel
// in het rapport dan een gemiste kapotte schommel. Woorden als 'niet kapot' tellen dus ook; de beheerder leest de tekst.
const GEBREK_RE = /\b(kapot|stuk|defect|beschadigd|vernield|vernielingen|gesloopt|kapotte|gebroken|los|losse|loszit|loszitten|scherp|scherpe|splinters?|roest|verroest|rot|verrot|gevaarlijke?|onveilige?|beschadigde|vernielde|smerige|vieze|glas|glasscherven|scherven|vies|smerig|vuil|afval|zwerfafval|hondenpoep|poep|onkruid|brandnetels|overwoekerd|afgesloten|afgezet|hek dicht|weggehaald|verdwenen|ontbreekt|onderhoud|reparatie|gerepareerd worden|wateroverlast|plassen|modder)\b/i;
function isGebrek(t) { return typeof t === 'string' && GEBREK_RE.test(t); }
/*/GEBREK*/

/*HERKOMSTVELDEN*/
// herkomst (26 nov 2026, advies Fable spoor D): de kaartpagina stuurt één grof woord mee (h). Per dag tellen we per herkomst
// hv_ (kaart geopend), hc_ (check-ins), hd_ (bezoekdagen met een terugstap) en ht_ (daarvan een terugkomer, dus niet dag0).
const HERKOMSTEN = ['zoek', 'deel', 'qr', 'app', 'school', 'sociaal', 'site', 'direct'];
function herkomstVelden(e, h, terug) {
  if (!HERKOMSTEN.includes(h)) return [];
  if (e === 'checkin') return ['hc_' + h];
  if (e !== 'view') return [];
  const v = ['hv_' + h];
  if (terug) { v.push('hd_' + h); if (terug !== 'dag0') v.push('ht_' + h); }
  return v;
}
/*/HERKOMSTVELDEN*/

// oordeel: oude 3-schaal (1 ging wel, 2 leuk, 3 super) eenmalig omzetten naar de 5-schaal
function norm5(m) {
  if (!m || m.v5) return m || {};
  const n = { v5: 1 };
  if (m[1]) n[2] = m[1];
  if (m[2]) n[3] = m[2];
  if (m[3]) n[5] = m[3];
  return n;
}

// gezinscode-document: oude 3-schaal eenmalig omzetten. Alles wat na 6 sep 2026 00:00 NL-tijd is gepusht
// komt van een client die zijn store al had omgezet (gebeurt bij laden, voor de eerste push); markering r5 daarna vast.
const FAM_T5 = Date.parse('2026-09-05T22:00:00Z');
function famNorm5(doc) {
  if (!doc) return {};
  if (!doc.r5 && !(doc.t >= FAM_T5)) {
    const M = { 1: 2, 2: 3, 3: 5 };
    for (const [k, per] of Object.entries(doc)) {
      if (k === 't' || !per || typeof per !== 'object') continue;
      for (const e of Object.values(per)) if (e && M[e.r]) e.r = M[e.r];
    }
  }
  doc.r5 = 1;
  return doc;
}

// overzicht per plaats (15 sep 2026, voor de lijstweergave): één document idx:<plaats> met per speeltuin
// het aantal foto's (f) en de tijd van de nieuwste (ft), de leeftijd/kenmerken-telling (w) en de oordelen (r).
// Wordt bijgewerkt bij elke bijdrage; zo leest de lijst 1 sleutel in plaats van honderden. Herbouwen: POST /api/stats/index.
async function idxZet(env, plaats, id, velden) {
  try {
    const key = 'idx:' + plaats;
    const doc = (await env.SJDATA.get(key, 'json')) || {};
    const it = Object.assign(doc[id] || {}, velden);
    if (!it.f) { delete it.f; delete it.ft; }
    for (const k of Object.keys(it)) if (it[k] == null) delete it[k];
    if (Object.keys(it).length) doc[id] = it; else delete doc[id];
    await env.SJDATA.put(key, JSON.stringify(doc));
  } catch (e) { /* overzicht mag nooit een bijdrage breken */ }
}
// hoofdfoto (15 sep 2026): een foto met h:1 staat voorop in lijst en detail; anders de nieuwste. Kiezen kan op de statspagina.
const hoofdEerst = (list) => list.slice().sort((a, b) => ((b.h ? 1 : 0) - (a.h ? 1 : 0)) || (b.t - a.t));
const fotoVelden = (list) => ({ f: list.length, ft: list.length ? hoofdEerst(list)[0].t : null });

// anonieme gebruiksstatistieken: alleen tellers, totaal én per dag
// ook = een tweede teller die in dezelfde schrijfactie meeloopt (terugkomen, 19 sep 2026), zodat meten geen extra KV-write kost
async function bumpStats(env, plaats, field, pg, aantal = 1, ook = null) {
  try {
    const key = 'stats:' + plaats;
    const s = (await env.SJDATA.get(key, 'json')) || {};
    s[field] = (s[field] || 0) + aantal;
    const dag = new Date().toISOString().slice(0, 10);
    s.d = s.d || {};
    const dd = s.d[dag] = s.d[dag] || {};
    dd[field] = (dd[field] || 0) + aantal;
    for (const o of [].concat(ook || [])) { s[o] = (s[o] || 0) + 1; dd[o] = (dd[o] || 0) + 1; }   // ook: één veld of een lijst (herkomst, 26 nov 2026)
    if (field === 'checkin') {
      // drukste uren (Nederlandse tijd)
      const uur = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', hour12: false, timeZone: 'Europe/Amsterdam' }).format(new Date());
      s.h = s.h || {};
      s.h[uur] = (s.h[uur] || 0) + 1;
    }
    if (pg && (field === 'wil' || field === 'fav')) {
      // lijstje 'hier wil ik heen' en favorieten per speeltuin (11 en 12 sep 2026), los van de check-ins
      const bak = field === 'wil' ? 'wl' : 'fv';
      s[bak] = s[bak] || {};
      const c = s[bak][pg.id] || { n: pg.n, c: 0 };
      c.c += 1; if (pg.n) c.n = pg.n;
      s[bak][pg.id] = c;
      pg = null;
    }
    if (pg) {
      // per dag per speeltuin, voor 'populair deze week' (oude dagen worden opgeruimd na 14 dagen)
      s.pgd = s.pgd || {};
      const pd = s.pgd[dag] = s.pgd[dag] || {};
      pd[pg.id] = (pd[pg.id] || 0) + 1;
      for (const d of Object.keys(s.pgd)) if (d < new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)) delete s.pgd[d];
      s.pg = s.pg || {};
      const cur = s.pg[pg.id] || { n: pg.n, c: 0 };
      cur.c += 1; if (pg.n) cur.n = pg.n;
      s.pg[pg.id] = cur;
    }
    await env.SJDATA.put(key, JSON.stringify(s));
  } catch (e) { /* statistiek mag nooit de app breken */ }
}

// ---- systeem: verbruik tegenover het tegoed van Workers Paid ----
// Workers Paid loopt sinds 27 nov 2026 voor het hele Cloudflare-account (afgesloten voor Kan ik schaatsen).
// Inbegrepen per maand: 1 miljoen schrijf-, lijst- en verwijderacties, 10 miljoen leesacties en 10 miljoen verzoeken
// (developers.cloudflare.com/kv/platform/pricing en /workers/platform/pricing). Hieronder het dagdeel: maandtegoed gedeeld door 30.
// De cijfers van Cloudflare gelden voor het hele account, dus Speeltuinjacht, Kan ik schaatsen en de rest samen.
// Boven het tegoed valt niets uit: Cloudflare rekent dan per gebruik.
const LIMIET = { write: 33333, read: 333333, list: 33333, delete: 33333, functions: 333333, opslagMB: 1024, mail: 100 };
// Welk project hoort bij een KV-naamruimte, Pages-project of Worker: var CF_PROJECTEN in wrangler.toml,
// JSON {"<begin van id of scriptnaam>": "Projectnaam"}. Onbekend blijft zichtbaar onder de eigen naam.
function projectVan(env, naam) {
  let m = {}; try { m = JSON.parse(env.CF_PROJECTEN || '{}'); } catch (e) {}
  const k = Object.keys(m).sort((a, b) => b.length - a.length).find((x) => String(naam).startsWith(x));
  return k ? m[k] : String(naam).slice(0, 28);
}
async function systeem(env, vers) {
  const cache = await env.SJDATA.get('sys:cache', 'json');
  if (!vers && cache && Date.now() - cache.t < 600000) return cache;
  const dagen = [];
  for (let i = 7; i >= 0; i--) dagen.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  const out = { t: Date.now(), dagen, kv: {}, functions: {}, per: {}, limiet: LIMIET, bron: env.CF_ANALYTICS_TOKEN ? 'cloudflare' : 'geen token' };
  for (const d of dagen) { out.kv[d] = { read: 0, write: 0, list: 0, delete: 0 }; out.functions[d] = 0; out.per[d] = {}; }
  if (env.CF_ANALYTICS_TOKEN && env.CF_ACCOUNT_ID) {
    try {
      const q = `{viewer{accounts(filter:{accountTag:"${env.CF_ACCOUNT_ID}"}){
        kv:kvOperationsAdaptiveGroups(limit:2000,filter:{date_geq:"${dagen[0]}"}){sum{requests} dimensions{date actionType namespaceId}}
        fn:pagesFunctionsInvocationsAdaptiveGroups(limit:2000,filter:{date_geq:"${dagen[0]}"}){sum{requests} dimensions{date scriptName}}
        wk:workersInvocationsAdaptive(limit:2000,filter:{date_geq:"${dagen[0]}"}){sum{requests} dimensions{date scriptName}}}}}`;
      const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ query: q }) });
      const j = await r.json();
      const acc = j.data && j.data.viewer && j.data.viewer.accounts && j.data.viewer.accounts[0];
      if (!acc) out.bron = 'fout: ' + JSON.stringify(j.errors || j).slice(0, 200);
      else {
        // totalen van het hele account, plus dezelfde cijfers per project (out.per[dag][project])
        const tel = (d, naam, veld, n) => { const p = out.per[d][projectVan(env, naam)] ||= { read: 0, write: 0, list: 0, delete: 0, verzoeken: 0 }; p[veld] = (p[veld] || 0) + n; };
        for (const x of acc.kv || []) { const d = x.dimensions; if (!out.kv[d.date]) continue; out.kv[d.date][d.actionType] = (out.kv[d.date][d.actionType] || 0) + x.sum.requests; tel(d.date, d.namespaceId, d.actionType, x.sum.requests); }
        for (const x of [...(acc.fn || []), ...(acc.wk || [])]) { const d = x.dimensions; if (!(d.date in out.functions)) continue; out.functions[d.date] += x.sum.requests; tel(d.date, d.scriptName, 'verzoeken', x.sum.requests); }
      }
    } catch (e) { out.bron = 'fout: ' + e.message; }
  }
  // opslag: schatting op basis van het aantal foto's (max 190 KB per stuk, gemiddeld ~120 KB) en aantal sleutels
  let fotos = 0, sleutels = 0;
  try {
    const sk = await env.SJDATA.list({ prefix: 'stats:', limit: 1000 });
    for (const k of sk.keys) { const s = (await env.SJDATA.get(k.name, 'json')) || {}; fotos += s.photos || 0; }
    let cursor; do { const l = await env.SJDATA.list({ limit: 1000, cursor }); sleutels += l.keys.length; cursor = l.list_complete ? null : l.cursor; } while (cursor);
  } catch (e) {}
  out.opslag = { fotos, sleutels, geschatMB: Math.round(fotos * 0.12 + sleutels * 0.002) };
  await env.SJDATA.put('sys:cache', JSON.stringify(out));
  return out;
}

// ---- digest: overzicht per mail ----
// Vrijdag (of soort=week): weekoverzicht van de afgelopen 7 dagen tegenover de 7 dagen ervoor.
// Andere dagen alleen de rem: komt het verbruik van gisteren op of boven REM % van het dagdeel van het maandtegoed,
// of is het verbruik niet te meten, dan volgt een korte waarschuwing. Anders geen mail (7 okt 2026, op verzoek van Mario).
const REM = 50;
async function digest(env, force, soort, mailen = true) {
  const dag = (i) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
  const gisteren = dag(1);
  soort = soort || (new Date().getUTCDay() === 5 ? 'week' : 'rem');
  const slot = 'digest:' + gisteren;
  if (!force && mailen && await env.SJDATA.get(slot)) return { ok: true, al: true, dag: gisteren };
  const week = [1, 2, 3, 4, 5, 6, 7].map(dag), vorige = [8, 9, 10, 11, 12, 13, 14].map(dag);
  const datumNL = (d) => new Date(d).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
  // systeem: per onderdeel de drukste dag in de periode, tegenover het dagdeel van het maandtegoed
  const sys = await systeem(env);
  const meetbaar = sys.bron === 'cloudflare';
  const periode = soort === 'week' ? week : [gisteren];
  const piek = (f) => Math.max(...periode.map((d) => f === 'functions' ? sys.functions[d] || 0 : (sys.kv[d] || {})[f] || 0));
  const pct = (a, b) => Math.round(100 * a / b);
  const regels = [
    ['Schrijfacties KV', piek('write'), LIMIET.write], ['Lijstacties KV', piek('list'), LIMIET.list], ['Leesacties KV', piek('read'), LIMIET.read],
    ['API-verzoeken', piek('functions'), LIMIET.functions], ['Opslag (schatting, MB)', sys.opslag.geschatMB, LIMIET.opslagMB],
  ];
  const alarm = regels.filter(([, a, b]) => pct(a, b) >= REM);
  // per project: som over de periode, grootste verbruiker bovenaan
  const per = {};
  for (const d of periode) for (const [p, v] of Object.entries((sys.per || {})[d] || {})) { const t = per[p] ||= {}; for (const f in v) t[f] = (t[f] || 0) + v[f]; }
  const nl = (x) => (x || 0).toLocaleString('nl-NL');
  const perTxt = Object.entries(per).sort((a, b) => (b[1].verzoeken || 0) - (a[1].verzoeken || 0)).map(([p, v]) =>
    `- ${p}: ${nl(v.verzoeken)} verzoeken` + ((v.read || v.write || v.list) ? `, KV ${nl(v.read)} lezen, ${nl(v.write)} schrijven, ${nl(v.list)} lijsten` : ''));
  const sysTxt = [
    `Systeem (${meetbaar ? (soort === 'week' ? 'Workers Paid, alle projecten samen, drukste dag van de week' : 'Workers Paid, alle projecten samen, gisteren') : 'verbruik onbekend: ' + sys.bron}):`,
    ...regels.map(([l, a, b]) => `- ${l}: ${a} van ${b} (${pct(a, b)}%)${pct(a, b) >= REM ? '  <-- LET OP' : ''}`),
    ...(perTxt.length ? ['', `Per project (${soort === 'week' ? 'som van de week' : 'gisteren'}):`, ...perTxt] : []),
    '',
    alarm.length ? `Boven ${REM}% van het dagdeel van het maandtegoed (maandtegoed gedeeld door 30). Er valt niets uit: boven het tegoed rekent Cloudflare per gebruik. Blijft het zo hoog, kijk dan in het Cloudflare-dashboard welk project het veroorzaakt.`
      : meetbaar ? 'Alles ruim binnen het tegoed van Workers Paid.' : 'Het verbruik kon niet worden opgevraagd, dus de rem werkt nu niet. Controleer het token CF_ANALYTICS_TOKEN.',
  ];
  const link = 'Statistieken: https://speeltuinjacht.nl/stats/?key=' + (env.STATS_KEY || '');
  let onderwerp, txt;
  if (soort === 'rem') {
    if (!alarm.length && meetbaar) return { ok: true, soort, stil: true, dag: gisteren, tekst: sysTxt.join('\n') };
    onderwerp = 'REM: Speeltuinjacht ' + (alarm.length ? `${alarm.map(([l]) => l).join(', ')} boven ${REM}%` : 'verbruik niet te meten');
    txt = [`Speeltuinjacht op ${datumNL(gisteren)}`, '', ...sysTxt, '', link, '(Automatische waarschuwing van Speeltuinjacht; het weekoverzicht komt op vrijdag)'].join('\n');
  } else {
    const tel = { g: {}, e: {} };
    const plaatsen = [];
    const sk = await env.SJDATA.list({ prefix: 'stats:', limit: 1000 });
    for (const k of sk.keys) {
      const s = (await env.SJDATA.get(k.name, 'json')) || {};
      const p = { slug: k.name.slice(6), view: 0, checkin: 0 };
      for (const [dagen, t] of [[week, tel.g], [vorige, tel.e]]) {
        for (const d of dagen) for (const [f, n] of Object.entries((s.d || {})[d] || {})) {
          t[f] = (t[f] || 0) + n;
          if (t === tel.g && (f === 'view' || f === 'checkin')) p[f] += n;
        }
      }
      if (p.view || p.checkin) plaatsen.push(p);
    }
    plaatsen.sort((a, b) => b.checkin - a.checkin || b.view - a.view);
    const n = (f) => tel.g[f] || 0, v = (f) => tel.e[f] || 0;
    const bijdragen = n('notes') + n('photos') + n('wie'), bijdragenV = v('notes') + v('photos') + v('wie');
    const oordelen = ['q1', 'q2', 'q3', 'q4', 'q5'].reduce((a, f) => a + n(f), 0);
    // te doen
    let wacht = 0, nieuwePlaatsen = [], gemVragen = 0;
    try { const vk = await env.SJDATA.list({ prefix: 'v:', limit: 1000 }); for (const k of vk.keys) wacht += ((await env.SJDATA.get(k.name, 'json')) || []).filter((x) => x.st !== 'ok').length; } catch (e) {}
    try { const ak = await env.SJDATA.list({ prefix: 'aanvraag:', limit: 1000 }); for (const k of ak.keys) { const a = (await env.SJDATA.get(k.name, 'json')) || {}; if (a.t && week.includes(new Date(a.t).toISOString().slice(0, 10))) nieuwePlaatsen.push(a.naam || k.name.slice(9)); } } catch (e) {}
    try { const gk = await env.SJDATA.list({ prefix: 'gemvraag:', limit: 1000 }); for (const k of gk.keys) gemVragen += ((await env.SJDATA.get(k.name, 'json')) || []).length; } catch (e) {}
    const delta = (a, b) => ` (${a >= b ? '+' : ''}${a - b} t.o.v. vorige week)`;
    txt = [
      `Speeltuinjacht van ${datumNL(week[6])} tot en met ${datumNL(gisteren)}`,
      '',
      `Kaart geopend: ${n('view')}${delta(n('view'), v('view'))}`,
      `Check-ins: ${n('checkin')}${delta(n('checkin'), v('checkin'))}`,
      `Bijdragen: ${bijdragen}${delta(bijdragen, bijdragenV)} (${n('photos')} foto's, ${n('notes')} opmerkingen, ${n('wie')} leeftijdstips)`,
      `Oordelen: ${oordelen} · Gedeeld: ${n('share')} · Via gedeelde link: ${n('deep')}`,
      plaatsen.length ? `Actiefste plaatsen: ${plaatsen.slice(0, 5).map((p) => `${p.slug} (${p.checkin} check-ins, ${p.view}x geopend)`).join(', ')}` : 'Geen plaats met gebruik.',
      '',
      'Te doen:',
      `- Voorstellen die wachten: ${wacht}`,
      `- Nieuwe plaatsen geopend: ${nieuwePlaatsen.length ? nieuwePlaatsen.join(', ') : 'geen'}`,
      `- Gemeente-aanvragen open: ${gemVragen}`,
      '',
      ...sysTxt,
      '',
      link,
      `(Automatisch weekoverzicht van Speeltuinjacht, elke vrijdag; op andere dagen alleen een mail als het verbruik boven ${REM}% komt)`,
    ].join('\n');
    onderwerp = (alarm.length || !meetbaar ? 'LET OP: ' : '') + `Speeltuinjacht deze week: ${n('view')}x geopend, ${n('checkin')} check-ins, ${bijdragen} bijdragen`;
  }
  let gemaild = false;
  if (mailen && env.RESEND_KEY && env.NOTIFY_TO) {
    try {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO], subject: onderwerp, text: txt }) });
      gemaild = r.ok;
    } catch (e) {}
  }
  if (gemaild) await env.SJDATA.put(slot, '1', { expirationTtl: 3 * 86400 });
  return { ok: true, soort, gemaild, dag: gisteren, onderwerp, tekst: txt };
}

// ---- pushmeldingen (proef, 10 sep 2026) ----
// Webpush zonder inhoud: de server stuurt alleen een tik, de service worker haalt het signaal op (/api/push/signaal)
// en maakt de tekst zelf met de voortgang op het toestel. Daardoor is er geen versleuteling van inhoud nodig.
// KV: pushcfg:vapid = {pub, jwk} (aangemaakt via POST /api/stats/pushsleutel)
//     pushsub:<plaats>:<id> = meldingsadres, metadata {e: adres, h: hulpvragen 0/1, l: laatst verstuurd, x: testtoestel 0/1}
//     pushsig:<plaats> = {t, uur, meting, weer?, nieuw?, hulp?}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uTxt = (s) => b64u(new TextEncoder().encode(s));
async function pushId(adres) { return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adres))).slice(0, 32); }

async function vapidMaak(env) {
  const oud = await env.SJDATA.get('pushcfg:vapid', 'json');
  if (oud) return { pub: oud.pub, nieuw: false };
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  const pub = b64u(await crypto.subtle.exportKey('raw', k.publicKey));
  await env.SJDATA.put('pushcfg:vapid', JSON.stringify({ pub, jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d } }));
  return { pub, nieuw: true };
}
// VAPID-kop (RFC 8292): JWT met ES256, per push-dienst (aud) één keer ondertekend per ronde
async function vapidKop(cfg, adres, cache) {
  const aud = new URL(adres).origin;
  if (cache[aud]) return cache[aud];
  if (!cache._key) cache._key = await crypto.subtle.importKey('jwk', { ...cfg.jwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const data = b64uTxt(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
    b64uTxt(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:hallo@speeltuinjacht.nl' }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cache._key, new TextEncoder().encode(data));
  return (cache[aud] = `vapid t=${data}.${b64u(sig)}, k=${cfg.pub}`);
}

function nlTijd(d = new Date()) {
  const o = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', weekday: 'short', hour: '2-digit', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { dag: o.weekday, uur: +o.hour % 24, datum: `${o.year}-${o.month}-${o.day}` };
}
// vaste momenten: zaterdag en zondag 9:30, woensdag 12:30 (de planner roept elk half uur rond die tijden aan, hier wordt het uur gecontroleerd)
const pushMoment = (t) => ((t.dag === 'Sat' || t.dag === 'Sun') && t.uur === 9) || (t.dag === 'Wed' && t.uur === 12);

// speelweer vandaag tussen 10 en 18 uur: droog, minstens 15 graden (12 na drie natte dagen) en weinig wind. Bron: Open-Meteo.
async function speelweer(coords) {
  const out = {};
  if (!coords.length) return out;
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${coords.map((c) => c.lat).join(',')}&longitude=${coords.map((c) => c.lon).join(',')}` +
    '&hourly=temperature_2m,precipitation,wind_speed_10m&daily=precipitation_sum&past_days=3&forecast_days=1&timezone=Europe%2FAmsterdam';
  try {
    let j = await (await fetch(u, { headers: { 'user-agent': 'speeltuinjacht' } })).json();
    if (!Array.isArray(j)) j = [j];
    coords.forEach((c, i) => {
      const x = j[i];
      if (!x || !x.hourly || !x.daily) return;
      const vandaag = x.daily.time[x.daily.time.length - 1];
      const uren = x.hourly.time.map((t, k) => [t, k]).filter(([t]) => t.startsWith(vandaag) && +t.slice(11, 13) >= 10 && +t.slice(11, 13) <= 17).map(([, k]) => k);
      if (!uren.length) return;
      const regen = uren.reduce((a, k) => a + (x.hourly.precipitation[k] || 0), 0);
      const temp = Math.max(...uren.map((k) => x.hourly.temperature_2m[k]));
      const wind = Math.max(...uren.map((k) => x.hourly.wind_speed_10m[k]));
      const nat = x.daily.precipitation_sum.slice(0, 3).every((m) => m >= 1);
      out[c.p] = { temp: Math.round(temp), regen: +regen.toFixed(1), wind: Math.round(wind), nat, ok: regen < 0.3 && temp >= (nat ? 12 : 15) && wind < 30 };
    });
  } catch (e) { /* geen weer = geen speelweer-melding */ }
  return out;
}

// één verstuurronde; o = {force, soort, p, na, iedereen}. Verstuurt hooguit 40 per aanroep (gratis laag: 50 uitgaande verzoeken),
// de planner roept opnieuw aan met na=<laatste sleutel> tot klaar. Force = testmelding: negeert moment en weekgrens, telt niets,
// en gaat alleen naar testtoestellen tenzij iedereen=true.
async function pushRonde(env, request, o) {
  const t = nlTijd();
  if (!o.force && !pushMoment(t)) return { ok: true, moment: false, tijd: t, klaar: true };
  const cfg = await env.SJDATA.get('pushcfg:vapid', 'json');
  if (!cfg) return { ok: false, error: 'nog geen sleutel' };
  const nu = Date.now(), WEEK = 6.5 * 86400000, MAX = 40;
  const alle = [];
  let cursor;
  do {
    const l = await env.SJDATA.list({ prefix: o.p ? `pushsub:${o.p}:` : 'pushsub:', cursor });
    alle.push(...l.keys);
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  const kandidaten = alle.filter((k) => k.metadata && k.metadata.e && (o.force ? (o.iedereen || k.metadata.x) : !(k.metadata.l > nu - WEEK)));
  // signalen per plaats, één keer per uur berekend en bewaard zodat de service worker ze kan ophalen
  const uurSleutel = o.force ? 'test' : `${t.datum}-${t.uur}`;
  const sig = {}, teBerekenen = [];
  for (const p of [...new Set(kandidaten.map((k) => k.name.split(':')[1]))]) {
    const s = await env.SJDATA.get('pushsig:' + p, 'json');
    if (!o.force && s && s.uur === uurSleutel) sig[p] = s; else teBerekenen.push(p);
  }
  if (teBerekenen.length) {
    let coords = [];
    try {
      const pl = await (await env.ASSETS.fetch(new URL('/plaatsen.json', request.url))).json();
      coords = teBerekenen.map((p) => { const x = pl.find((y) => y.slug === p); return x && x.lat ? { p, lat: x.lat, lon: x.lon } : null; }).filter(Boolean);
    } catch (e) {}
    const weer = await speelweer(coords);
    for (const p of teBerekenen) {
      const s = { t: nu, uur: uurSleutel };
      if (weer[p]) { s.meting = weer[p]; if (weer[p].ok) s.weer = { temp: weer[p].temp }; }
      const lijst = (await env.SJDATA.get('v:' + p, 'json')) || [];
      const nieuw = lijst.filter((v) => v.st === 'ok' && v.ok > nu - 7 * 86400000 && !v.pn).sort((a, b) => b.ok - a.ok)[0];
      if (nieuw) s.nieuw = { s: nieuw.s, id: nieuw.id };
      const hulp = lijst.filter((v) => v.st === 'wacht' && v.t < nu - 3 * 86400000 && !(v.ja > 0)).sort((a, b) => a.t - b.t)[0];
      if (hulp) s.hulp = { s: hulp.s };
      if (o.force && o.soort) {
        if (o.soort === 'weer' && !s.weer) s.weer = { temp: (weer[p] && weer[p].temp) || 18 };
        if (o.soort !== 'weer' && !s[o.soort]) s[o.soort] = { s: 'Voorbeeldstraat' };
        for (const x of ['weer', 'nieuw', 'hulp']) if (x !== o.soort) delete s[x];
      }
      sig[p] = s;
      await env.SJDATA.put('pushsig:' + p, JSON.stringify(s), { expirationTtl: 2 * 86400 });
    }
  }
  const cache = {}, tel = {}, nieuwGestuurd = new Set();
  let verstuurd = 0, weg = 0, fout = 0, na = o.na || '', klaar = true;
  for (const k of kandidaten) {
    if (k.name <= (o.na || '')) continue;
    if (verstuurd + weg + fout >= MAX) { klaar = false; break; }
    na = k.name;
    const p = k.name.split(':')[1], m = k.metadata, s = sig[p] || {};
    const soort = s.weer ? 'weer' : s.nieuw ? 'nieuw' : (s.hulp && (m.h || o.force)) ? 'hulp' : null;
    if (!soort) continue;
    let status = 0;
    try {
      const r = await fetch(m.e, { method: 'POST', headers: { TTL: '14400', Urgency: 'normal', Authorization: await vapidKop(cfg, m.e, cache) }, body: '' });
      status = r.status;
    } catch (e) {}
    if (status >= 200 && status < 300) {
      verstuurd++;
      if (!o.force) {
        await env.SJDATA.put(k.name, m.e, { metadata: { ...m, l: nu } });
        if (!m.x) { tel[p] = tel[p] || {}; tel[p]['pv_' + soort] = (tel[p]['pv_' + soort] || 0) + 1; }
        if (soort === 'nieuw') nieuwGestuurd.add(p);
      }
    } else if (status === 404 || status === 410) { weg++; await env.SJDATA.delete(k.name); }   // abonnement bestaat niet meer
    else fout++;
  }
  for (const p of nieuwGestuurd) {
    const lijst = (await env.SJDATA.get('v:' + p, 'json')) || [];
    const v = lijst.find((x) => x.id === sig[p].nieuw.id);
    if (v) { v.pn = nu; await env.SJDATA.put('v:' + p, JSON.stringify(lijst)); }
  }
  for (const [p, velden] of Object.entries(tel)) for (const [f, n] of Object.entries(velden)) await bumpStats(env, p, f, null, n);
  const signalen = Object.fromEntries(Object.entries(sig).map(([p, s]) => [p, { weer: s.weer, nieuw: s.nieuw, hulp: s.hulp, meting: s.meting }]));
  return { ok: true, moment: true, tijd: t, kandidaten: kandidaten.length, verstuurd, weg, fout, na, klaar, signalen };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const seg = Array.isArray(params.path) ? params.path : [params.path];

  if (seg[0] === 'stats') {
    if (request.method === 'POST' && seg.length === 1) {
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const p = typeof b.p === 'string' ? b.p : '';
      const e = typeof b.e === 'string' ? b.e : '';
      if (e === 'soort') {
        if (!SOORTKEUZE.includes(b.k)) return J({ error: 'ongeldig' }, 400);
        try { const sl = 'soortkeuze:' + b.k; await env.SJDATA.put(sl, JSON.stringify(keuzeErbij(await env.SJDATA.get(sl, 'json'), b.k, Date.now()))); } catch (x) {}
        return J({ ok: true });
      }
      if (!PLAATS_RE.test(p) || !EVENTS.includes(e)) return J({ error: 'ongeldig' }, 400);
      const pg = ((e === 'checkin' || e === 'wil' || e === 'fav') && typeof b.id === 'string' && ID_RE.test(b.id))
        ? { id: b.id, n: (typeof b.n === 'string' ? b.n : '').slice(0, 60) } : null;
      // terugkomen (19 sep 2026): één keer per dag per toestel een grove stap sinds het eerste bezoek, alleen mee met 'view'
      const terug = e === 'view' && TERUG.includes(b.r) ? b.r : null;
      await bumpStats(env, p, e, pg, 1, [terug, ...herkomstVelden(e, b.h, terug)].filter(Boolean));
      // titels ook als landelijk totaal bijhouden, zodat de startpagina één sleutel leest in plaats van alle plaatsen
      if (e === 't100' || e === 't300' || e === 'kamp') {
        try {
          const t = (await env.SJDATA.get('titels', 'json')) || {};
          t[e] = (t[e] || 0) + 1;
          await env.SJDATA.put('titels', JSON.stringify(t));
        } catch (x) {}
      }
      return J({ ok: true });
    }
    // publieke, anonieme totalen voor de verhaalpagina (geen sleutel nodig)
    if (request.method === 'GET' && seg.length === 2 && seg[1] === 'publiek') {
      let checkin = 0, uniek = 0;
      const sk = await env.SJDATA.list({ prefix: 'stats:', limit: 1000 });
      for (const k of sk.keys) {
        const s = (await env.SJDATA.get(k.name, 'json')) || {};
        checkin += s.checkin || 0;
        uniek += Object.keys(s.pg || {}).length;
      }
      return new Response(JSON.stringify({ checkin, uniek }), {
        headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
      });
    }
    const url = new URL(request.url);
    const toegang = env.STATS_KEY && url.searchParams.get('key') === env.STATS_KEY;
    if (request.method === 'GET' && seg.length === 2 && seg[1] === 'data') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const out = {};
      // 11 sep 2026: alle KV-reads parallel (was sequentieel: ruim 4 s bij 90 sleutels)
      const sk = await env.SJDATA.list({ prefix: 'stats:', limit: 1000 });
      const sv = await Promise.all(sk.keys.map((k) => env.SJDATA.get(k.name, 'json')));
      sk.keys.forEach((k, i) => { out[k.name.slice(6)] = sv[i] || {}; });
      for (const p of PLAATSEN) if (!out[p]) out[p] = {};
      // extra's die niet in de tellers zitten: gezinscodes, leeftijdstips en aanvragen
      const extra = { fams: 0, wie: {}, aanvragen: [] };
      try {
        const ak = await env.SJDATA.list({ prefix: 'aanvraag:', limit: 1000 });
        const av = await Promise.all(ak.keys.map((k) => env.SJDATA.get(k.name, 'json')));
        ak.keys.forEach((k, i) => extra.aanvragen.push({ slug: k.name.slice(9), ...(av[i] || {}) }));
        extra.aanvragen.sort((a, b) => (b.t || 0) - (a.t || 0));
      } catch (e) {}
      try {
        const fk = await env.SJDATA.list({ prefix: 'fam:', limit: 1000 });
        extra.fams = fk.keys.length;
        const wk = await env.SJDATA.list({ prefix: 'w:', limit: 1000 });
        const wv = await Promise.all(wk.keys.map((k) => env.SJDATA.get(k.name, 'json')));
        wk.keys.forEach((k, wi) => {
          const [, plaats] = k.name.split(':');
          const w = wv[wi] || {};
          const t = extra.wie[plaats] = extra.wie[plaats] || { a0: 0, a2: 0, a6: 0, bs: 0, n: 0, sp: 0 };
          for (const f of ['a0', 'a2', 'a6', 'bs', 'n']) t[f] += (w[f] || 0);
          t.sp += 1;
        });
      } catch (e) { /* extra's zijn optioneel */ }
      try {
        // pushmeldingen: aantal aanmeldingen per plaats (testtoestellen apart)
        const pk = await env.SJDATA.list({ prefix: 'pushsub:', limit: 1000 });
        extra.push = {}; extra.pushTestP = [];
        for (const k of pk.keys) {
          const p = k.name.split(':')[1];
          if (k.metadata && k.metadata.x) { if (!extra.pushTestP.includes(p)) extra.pushTestP.push(p); }
          else extra.push[p] = (extra.push[p] || 0) + 1;
        }
        extra.pushTest = pk.keys.filter((k) => k.metadata && k.metadata.x).length;
      } catch (e) {}
      try { extra.soortkeuze = await keuzeStand(env); } catch (e) {}
      out._extra = extra;
      return J(out);
    }
    // één foto uit de moderatie als plaatje
    if (request.method === 'GET' && seg.length === 2 && seg[1] === 'foto') {
      if (!toegang) return new Response('', { status: 403 });
      const p = url.searchParams.get('p') || '', id = url.searchParams.get('id') || '', t = +url.searchParams.get('t');
      if (!PLAATS_RE.test(p) || !ID_RE.test(id)) return new Response('', { status: 400 });
      const it = ((await env.SJDATA.get(`p:${p}:${id}`, 'json')) || []).find((x) => x.t === t);
      if (!it || typeof it.img !== 'string') return new Response('', { status: 404 });
      const bin = Uint8Array.from(atob(it.img.slice(it.img.indexOf(',') + 1)), (c) => c.charCodeAt(0));
      return new Response(bin, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } });
    }
    // moderatie: alle geplaatste foto's en opmerkingen bekijken
    if (request.method === 'GET' && seg.length === 2 && seg[1] === 'content') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const photos = [], notes = [];
      // 11 sep 2026: foto's niet meer als base64 in de lijst (was 2,9 MB) maar als url naar /api/stats/foto; reads parallel
      for (const [prefix, lijst, veld] of [['p:', photos, 'img'], ['n:', notes, 'text']]) {
        const keys = await env.SJDATA.list({ prefix });
        const vals = await Promise.all(keys.keys.map((k) => env.SJDATA.get(k.name, 'json')));
        keys.keys.forEach((k, i) => {
          const [, plaats, id] = k.name.split(':');
          for (const it of (vals[i] || [])) lijst.push(veld === 'img' ? { plaats, id, t: it.t, h: it.h ? 1 : 0, n: (vals[i] || []).length, url: `/api/stats/foto?key=${encodeURIComponent(env.STATS_KEY)}&p=${plaats}&id=${id}&t=${it.t}` } : { plaats, id, t: it.t, text: it.text });
        });
      }
      photos.sort((a, b) => b.t - a.t); notes.sort((a, b) => b.t - a.t);
      return J({ photos: photos.slice(0, 100), notes: notes.slice(0, 200) });
    }
    // moderatie: één foto of opmerking verwijderen
    if (request.method === 'POST' && seg.length === 2 && seg[1] === 'verwijder') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const soort = b.soort === 'photo' ? 'p' : b.soort === 'note' ? 'n' : null;
      if (!soort || !PLAATS_RE.test(b.plaats || '') || !ID_RE.test(String(b.id)) || typeof b.t !== 'number') {
        return J({ error: 'ongeldig' }, 400);
      }
      const key = `${soort}:${b.plaats}:${b.id}`;
      const items = (await env.SJDATA.get(key, 'json')) || [];
      const nieuw = items.filter((x) => x.t !== b.t);
      if (nieuw.length === items.length) return J({ error: 'niet gevonden' }, 404);
      if (nieuw.length) await env.SJDATA.put(key, JSON.stringify(nieuw));
      else await env.SJDATA.delete(key);
      if (soort === 'p') await idxZet(env, b.plaats, String(b.id), fotoVelden(nieuw));
      return J({ ok: true, over: nieuw.length });
    }
    // hoofdfoto kiezen: {plaats,id,t}; dezelfde t nog eens = hoofdfoto weer loslaten (terug naar nieuwste)
    if (request.method === 'POST' && seg.length === 2 && seg[1] === 'hoofdfoto') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      if (!PLAATS_RE.test(b.plaats || '') || !ID_RE.test(String(b.id)) || typeof b.t !== 'number') return J({ error: 'ongeldig' }, 400);
      const key = `p:${b.plaats}:${b.id}`;
      const items = (await env.SJDATA.get(key, 'json')) || [];
      const it = items.find((x) => x.t === b.t);
      if (!it) return J({ error: 'niet gevonden' }, 404);
      const aan = !it.h;
      for (const x of items) delete x.h;
      if (aan) it.h = 1;
      await env.SJDATA.put(key, JSON.stringify(items));
      await idxZet(env, b.plaats, String(b.id), fotoVelden(items));
      return J({ ok: true, hoofd: aan ? b.t : null });
    }
    // overzicht idx:<plaats> herbouwen uit de losse sleutels (eenmalig na invoering, of als het uit de pas loopt)
    if (request.method === 'POST' && seg.length === 2 && seg[1] === 'index') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const docs = {};
      for (const [prefix, veld] of [['p:', 'f'], ['w:', 'w'], ['r:', 'r']]) {
        let cursor;
        do {
          const res = await env.SJDATA.list({ prefix, cursor, limit: 1000 });
          const vals = await Promise.all(res.keys.map((k) => env.SJDATA.get(k.name, 'json')));
          res.keys.forEach((k, i) => {
            const [, plaats, id] = k.name.split(':');
            if (!PLAATS_RE.test(plaats || '') || !ID_RE.test(id || '')) return;
            const v = vals[i];
            const it = ((docs[plaats] = docs[plaats] || {})[id] = docs[plaats][id] || {});
            if (veld === 'f' && Array.isArray(v) && v.length) Object.assign(it, fotoVelden(v));
            if (veld === 'w' && v && v.n) it.w = v;
            if (veld === 'r' && v) { const m = norm5(v); if ([1, 2, 3, 4, 5].some((s) => m[s])) it.r = m; }
          });
          cursor = res.list_complete ? null : res.cursor;
        } while (cursor);
      }
      for (const [plaats, doc] of Object.entries(docs)) {
        for (const id of Object.keys(doc)) if (!Object.keys(doc[id]).length) delete doc[id];
        await env.SJDATA.put('idx:' + plaats, JSON.stringify(doc));
      }
      return J({ ok: true, plaatsen: Object.keys(docs).length });
    }
    if (seg[1] === 'voorstellen' && request.method === 'GET') {
    if (!toegang) return J({ error: 'geen toegang' }, 403);
    const out = [];
    const keys = await env.SJDATA.list({ prefix: 'v:', limit: 1000 });
    for (const k of keys.keys) {
      const lijst = (await env.SJDATA.get(k.name, 'json')) || [];
      for (const v of lijst) out.push({ plaats: k.name.slice(2), ...v });
    }
    out.sort((a, b) => (b.t || 0) - (a.t || 0));
    return J(out);
  }
    if (seg[1] === 'voorstel' && request.method === 'POST') {
    if (!toegang) return J({ error: 'geen toegang' }, 403);
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    if (!PLAATS_RE.test(b.plaats || '') || typeof b.id !== 'string' || !['ok', 'weg', 'osm'].includes(b.actie)) return J({ error: 'ongeldig' }, 400);
    const key = 'v:' + b.plaats;
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    const v = lijst.find((x) => x.id === b.id);
    if (!v) return J({ error: 'niet gevonden' }, 404);
    if (b.actie === 'weg') { await env.SJDATA.put(key, JSON.stringify(lijst.filter((x) => x.id !== b.id))); return J({ ok: true }); }
    if (b.actie === 'osm') { v.osm = Date.now(); await env.SJDATA.put(key, JSON.stringify(lijst)); return J({ ok: true }); }
    if (v.st !== 'ok') {
      const gebruikt = lijst.filter((x) => x.st === 'ok').map((x) => x.nr || 0);
      v.nr = Math.max(8999, ...gebruikt) + 1; v.st = 'ok'; v.ok = Date.now(); delete v.img;   // foto niet bewaren na goedkeuring (ruimte)
      await env.SJDATA.put(key, JSON.stringify(lijst));
    }
    return J({ ok: true, nr: v.nr });
  }
    // weg-meldingen bekijken en terugdraaien (20 sep 2026). Terugdraaien zet de plek weer gewoon op de kaart.
    if (seg[1] === 'wegmeldingen' && request.method === 'GET') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const out = [];
      const keys = await env.SJDATA.list({ prefix: 'weg:', limit: 1000 });
      for (const k of keys.keys) {
        const lijst = (await env.SJDATA.get(k.name, 'json')) || [];
        for (const w of lijst) out.push({ plaats: k.name.slice(4), ...w });
      }
      out.sort((a, b) => (b.t || 0) - (a.t || 0));
      return J(out);
    }
    if (seg[1] === 'wegmelding' && request.method === 'POST') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      if (!PLAATS_RE.test(b.plaats || '') || typeof b.id !== 'string' || !['terug', 'ok'].includes(b.actie)) return J({ error: 'ongeldig' }, 400);
      const key = 'weg:' + b.plaats;
      const lijst = (await env.SJDATA.get(key, 'json')) || [];
      if (b.actie === 'terug') {   // melding intrekken: de plek telt weer gewoon mee
        await env.SJDATA.put(key, JSON.stringify(lijst.filter((x) => x.id !== b.id)));
        return J({ ok: true });
      }
      const w = lijst.find((x) => x.id === b.id);
      if (!w) return J({ error: 'niet gevonden' }, 404);
      w.st = 'ok'; w.ja = Math.max(2, w.ja || 0);
      await env.SJDATA.put(key, JSON.stringify(lijst));
      return J({ ok: true });
    }
    // pushmeldingen: sleutel eenmalig aanmaken, en een verstuurronde (planner) of testmelding (force=1)
    if (seg[1] === 'pushsleutel' && request.method === 'POST') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      return J({ ok: true, ...(await vapidMaak(env)) });
    }
    if (seg[1] === 'push' && ['GET', 'POST'].includes(request.method)) {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const soort = url.searchParams.get('soort'), p = url.searchParams.get('p') || '';
      return J(await pushRonde(env, request, {
        force: url.searchParams.get('force') === '1', iedereen: url.searchParams.get('iedereen') === '1',
        soort: ['weer', 'nieuw', 'hulp'].includes(soort) ? soort : null, p: PLAATS_RE.test(p) ? p : null, na: url.searchParams.get('na') || '',
      }));
    }
    // systeemverbruik tegenover het tegoed van Workers Paid (Cloudflare GraphQL, alleen-lezen token in CF_ANALYTICS_TOKEN), 10 minuten gecachet
    if (seg[1] === 'systeem' && request.method === 'GET') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      return J(await systeem(env, url.searchParams.get('vers') === '1'));
    }
    // overzicht per mail (aangeroepen door de planner om 7 uur, of met de hand): vrijdag het weekoverzicht, andere dagen alleen de rem.
    // Met de hand: soort=week of soort=rem kiest zelf, mail=0 laat alleen de tekst zien zonder te mailen.
    if (seg[1] === 'digest' && ['GET', 'POST'].includes(request.method)) {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const force = url.searchParams.get('force') === '1';
      const soort = ['week', 'rem'].includes(url.searchParams.get('soort')) ? url.searchParams.get('soort') : null;
      return J(await digest(env, force, soort, url.searchParams.get('mail') !== '0'));
    }
    // gemeente-omgevingen: KV 'gem:<code>' = {naam, plaatsen:[slug], t}. De code is de toegang (zoals de statspagina).
    if (seg[1] === 'gemeenten' && request.method === 'GET') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const out = [];
      const keys = await env.SJDATA.list({ prefix: 'gem:', limit: 1000 });
      for (const k of keys.keys) { const g = (await env.SJDATA.get(k.name, 'json')) || {}; out.push({ code: k.name.slice(4), ...g }); }
      out.sort((a, b) => (b.t || 0) - (a.t || 0));
      return J(out);
    }
    if (seg[1] === 'gemeente' && request.method === 'POST') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      if (b.actie === 'weg') {
        if (!GEM_RE.test(b.code || '')) return J({ error: 'ongeldig' }, 400);
        await env.SJDATA.delete('gem:' + b.code); await env.SJDATA.delete('gemvraag:' + b.code); return J({ ok: true });
      }
      if (b.actie === 'vraagweg') {   // een afgehandelde rapportage-aanvraag opruimen
        if (!GEM_RE.test(b.code || '') || typeof b.t !== 'number') return J({ error: 'ongeldig' }, 400);
        const lijst = ((await env.SJDATA.get('gemvraag:' + b.code, 'json')) || []).filter((v) => v.t !== b.t);
        if (lijst.length) await env.SJDATA.put('gemvraag:' + b.code, JSON.stringify(lijst)); else await env.SJDATA.delete('gemvraag:' + b.code);
        return J({ ok: true });
      }
      const naam = (typeof b.naam === 'string' ? b.naam : '').trim().slice(0, 60);
      const plaatsen = Array.isArray(b.plaatsen) ? [...new Set(b.plaatsen.filter((x) => typeof x === 'string' && PLAATS_RE.test(x)))].slice(0, 40) : [];
      if (!naam || !plaatsen.length) return J({ error: 'naam en minstens één plaats nodig' }, 400);
      let code;
      if (b.code && GEM_RE.test(b.code)) code = b.code;   // bewerken: zelfde code houden
      else { const a = new Uint8Array(15); crypto.getRandomValues(a); code = [...a].map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join(''); }
      const oud = (await env.SJDATA.get('gem:' + code, 'json')) || {};
      const niveau = ['basis', 'volledig'].includes(b.niveau) ? b.niveau : (oud.niveau || 'basis');
      await env.SJDATA.put('gem:' + code, JSON.stringify({ naam, plaatsen, niveau, t: oud.t || Date.now() }));
      return J({ ok: true, code });
    }
    if (seg[1] === 'gemeentevragen' && request.method === 'GET') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      const out = [];
      const keys = await env.SJDATA.list({ prefix: 'gemvraag:', limit: 1000 });
      for (const k of keys.keys) for (const v of ((await env.SJDATA.get(k.name, 'json')) || [])) out.push({ code: k.name.slice(9), ...v });
      out.sort((a, b) => (b.t || 0) - (a.t || 0));
      return J(out);
    }
    // zelf geopende plaats verbergen/tonen op de startpagina
    if (seg[1] === 'aanvraag' && request.method === 'POST') {
      if (!toegang) return J({ error: 'geen toegang' }, 403);
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      if (!PLAATS_RE.test(b.slug || '') || !['verberg', 'toon'].includes(b.actie)) return J({ error: 'ongeldig' }, 400);
      const key = 'aanvraag:' + b.slug;
      const a = (await env.SJDATA.get(key, 'json')) || { n: 0, naam: b.slug };
      if (b.actie === 'verberg') a.verborgen = 1; else delete a.verborgen;
      await env.SJDATA.put(key, JSON.stringify(a));
      return J({ ok: true });
    }
    return J({ error: 'niet gevonden' }, 404);
  }

  // publiek: plaatsen die bezoekers zelf hebben geopend (komen automatisch op de startpagina)
  // publiek en anoniem: hoe vaak elke titel is behaald (voor de teller op de startpagina)
  if (seg[0] === 'titels' && request.method === 'GET') {
    const t = (await env.SJDATA.get('titels', 'json')) || {};
    return new Response(JSON.stringify({ t100: t.t100 || 0, t300: t.t300 || 0, kamp: t.kamp || 0 }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=600' } });
  }
  // publiek en anoniem: hoe vaak elke soort is gekozen in de laatste 90 dagen (volgorde van de knoppen op de startpagina)
  if (seg[0] === 'soortkeuze' && request.method === 'GET') {
    // tien minuten in de tussenopslag van Cloudflare, zodat niet elk bezoek aan de startpagina elf sleutels leest
    const ck = new Request(new URL('/api/soortkeuze', request.url)), bak = typeof caches !== 'undefined' ? caches.default : null;
    const oud = bak && await bak.match(ck).catch(() => null);
    if (oud) return oud;
    const r = new Response(JSON.stringify(await keuzeStand(env)), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=600' } });
    if (bak) await bak.put(ck, r.clone()).catch(() => {});
    return r;
  }
  if (seg[0] === 'plaatsen' && request.method === 'GET') {
    const out = [];
    const keys = await env.SJDATA.list({ prefix: 'aanvraag:', limit: 1000 });
    for (const k of keys.keys) {
      const a = (await env.SJDATA.get(k.name, 'json')) || {};
      if (a.verborgen) continue;
      out.push({ slug: k.name.slice(9), naam: a.naam || k.name.slice(9), n: a.n || 0, t: a.t || 0 });
    }
    out.sort((a, b) => (b.t || 0) - (a.t || 0));
    return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=600' } });
  }

  // gemeente-omgeving: alles over de eigen plaatsen, alleen met de gemeentecode
  if (seg[0] === 'gemeente' && seg[1] === 'data' && request.method === 'GET') {
    const code = new URL(request.url).searchParams.get('code') || '';
    if (!GEM_RE.test(code)) return J({ error: 'geen toegang' }, 403);
    const g = await env.SJDATA.get('gem:' + code, 'json');
    if (!g) return J({ error: 'geen toegang' }, 403);
    const grens = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
    const volledig = g.niveau === 'volledig';
    const per = {};
    for (const slug of g.plaatsen) {
      const s = (await env.SJDATA.get('stats:' + slug, 'json')) || {};
      if (s.d) for (const dag of Object.keys(s.d)) if (dag < grens) delete s.d[dag];
      const oordeel = {}, wie = {}, notes = {}, photos = {};
      const lees = async (prefix, doel, fn) => {
        const keys = await env.SJDATA.list({ prefix: `${prefix}:${slug}:`, limit: 1000 });
        for (const k of keys.keys) { const id = k.name.split(':')[2]; const v = await env.SJDATA.get(k.name, 'json'); if (v) doel[id] = fn(v); }
      };
      await lees('r', oordeel, (v) => { const m = norm5(v); delete m.v5; return m; });
      await lees('w', wie, (v) => v);
      // opmerkingen: aantal per speeltuin, en de opmerkingen die op een gebrek wijzen (spoor E, 26 nov 2026)
      const gebreken = [];
      await lees('n', notes, (v) => { return v; });
      for (const [id, lijst] of Object.entries(notes)) {
        for (const x of (Array.isArray(lijst) ? lijst : [])) if (x && isGebrek(x.text)) gebreken.push({ id, text: String(x.text).slice(0, 200), t: x.t || 0 });
        notes[id] = Array.isArray(lijst) ? lijst.length : 0;
      }
      gebreken.sort((a, b) => b.t - a.t);
      const wl = (await env.SJDATA.get('weg:' + slug, 'json')) || [];
      await lees('p', photos, (v) => v.length);
      const vl = (await env.SJDATA.get('v:' + slug, 'json')) || [];
      // samenvattingen (altijd): welke speeltuinen zijn bezocht, oordeel- en leeftijdstotalen, aantallen voorstellen
      const oordeelTot = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const m of Object.values(oordeel)) for (const k of [1, 2, 3, 4, 5]) oordeelTot[k] += (m[k] || 0);
      const wieTot = {};
      for (const w of Object.values(wie)) for (const [k, v] of Object.entries(w)) wieTot[k] = (wieTot[k] || 0) + (v || 0);
      const vTot = { wacht: vl.filter((v) => v.st !== 'ok').length, ok: vl.filter((v) => v.st === 'ok').length, osm: vl.filter((v) => v.osm).length };
      // deel 1 van het rapport, 'wat klopt er niet op de kaart': in het algemene beeld alleen de aantallen
      const wegTot = { ok: wl.filter((w) => w.st === 'ok').length, wacht: wl.filter((w) => w.st !== 'ok').length };
      const basis = { bezocht: Object.keys(s.pg || {}), oordeelTot, wieTot, vTot, wegTot, gebrekTot: gebreken.length };
      if (!volledig) { delete s.pg; delete s.pgd; per[slug] = { stats: s, ...basis }; continue; }
      const voorstellen = vl.map((v) => ({ id: v.id, s: v.s, k: v.k || '', lat: v.lat, lon: v.lon, t: v.t, st: v.st, nr: v.nr, ja: v.ja || 0, nee: v.nee || 0, osm: v.osm || 0, foto: !!v.img }));
      const weg = wl.map((w) => ({ id: w.id, s: w.s || '', t: w.t || 0, st: w.st, ja: w.ja || 0, nee: w.nee || 0 }));
      per[slug] = { stats: s, ...basis, oordeel, wie, notes, photos, voorstellen, weg, gebreken };
    }
    return J({ naam: g.naam, plaatsen: g.plaatsen, t: g.t, niveau: volledig ? 'volledig' : 'basis', per, nu: Date.now() });
  }
  // een gemeente meldt interesse via /gemeente/ (nog zonder code): bewaren en mailen
  if (seg[0] === 'gemeente' && seg[1] === 'interesse' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const veld = (k, max) => (typeof b[k] === 'string' ? b[k] : '').trim().slice(0, max);
    const gemeente = veld('gemeente', 60), naam = veld('naam', 80), functie = veld('functie', 80), email = veld('email', 120), tekst = veld('tekst', 1000);
    if (!gemeente || !naam || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return J({ error: 'ongeldig' }, 400);
    const key = 'gemvraag:nieuwegemeenten';
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    if (lijst.length >= 100) return J({ error: 'vol' }, 409);
    lijst.push({ email, wens: 'nieuw', tekst: `${gemeente} · ${naam}${functie ? ' (' + functie + ')' : ''}${tekst ? ' · ' + tekst : ''}`, t: Date.now() });
    await env.SJDATA.put(key, JSON.stringify(lijst));
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO], reply_to: email,
          subject: `Contactverzoek gemeente: ${gemeente}`,
          text: `${naam}${functie ? ' (' + functie + ')' : ''} van ${gemeente} wil contact over een rapport.\n\nContact: ${email}\nVraag: ${tekst || '(geen)'}\n\nNeem persoonlijk contact op om de vraag en de mogelijkheden te bespreken. Een omgeving met code maak je pas aan als dat is afgesproken (statistiekpagina, Gemeente-omgevingen).\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true });
  }
  // gemeente vraagt de volledige rapportage aan (eenmalig of periodiek); wordt gemaild en bewaard
  if (seg[0] === 'gemeente' && seg[1] === 'vraag' && request.method === 'POST') {
    const code = new URL(request.url).searchParams.get('code') || '';
    if (!GEM_RE.test(code)) return J({ error: 'geen toegang' }, 403);
    const g = await env.SJDATA.get('gem:' + code, 'json');
    if (!g) return J({ error: 'geen toegang' }, 403);
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const email = (typeof b.email === 'string' ? b.email : '').trim().slice(0, 120);
    const wens = ['eenmalig', 'maandelijks', 'kwartaal', 'jaarlijks', 'anders'].includes(b.wens) ? b.wens : 'anders';
    const tekst = (typeof b.tekst === 'string' ? b.tekst : '').trim().slice(0, 1000);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return J({ error: 'ongeldig e-mailadres' }, 400);
    const key = 'gemvraag:' + code;
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    if (lijst.length >= 20) return J({ error: 'vol' }, 409);
    lijst.push({ email, wens, tekst, t: Date.now() });
    await env.SJDATA.put(key, JSON.stringify(lijst));
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO], reply_to: email,
          subject: `Rapportage aangevraagd: ${g.naam} (${wens})`,
          text: `${g.naam} vraagt de volledige rapportage aan.\n\nContact: ${email}\nWens: ${wens}\nToelichting: ${tekst || '(geen)'}\n\nZet de omgeving op 'volledig' via de statistiekpagina (Gemeente-omgevingen) zodra de bijdrage is afgesproken.\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true });
  }

  // zelf een plaats openen: telt de aanvraag en mailt (max 1x per plaats per dag)
  if (seg[0] === 'aanvraag' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const slug = typeof b.slug === 'string' ? b.slug : '';
    if (!PLAATS_RE.test(slug)) return J({ error: 'ongeldig' }, 400);
    const naam = (typeof b.naam === 'string' ? b.naam : slug).slice(0, 60);
    const key = 'aanvraag:' + slug;
    const a = (await env.SJDATA.get(key, 'json')) || { n: 0, naam };
    a.n += 1; a.t = Date.now(); a.naam = naam;
    const vandaag = new Date().toISOString().slice(0, 10);
    const mailen = a.gemaild !== vandaag;
    if (mailen) a.gemaild = vandaag;
    await env.SJDATA.put(key, JSON.stringify(a));
    if (mailen && env.RESEND_KEY && env.NOTIFY_TO) {
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO],
          subject: `Nieuwe plaats geopend: ${naam} (${a.n}x aangevraagd)`,
          text: `Iemand opende ${naam} via het zoekveld.\nTotaal ${a.n} keer aangevraagd.\n\nKaart: https://speeltuinjacht.nl/${slug}/\n\nDe plaats staat nu automatisch op de startpagina (onder 'Geopend door bezoekers') en wordt bij de volgende sitebouw een volwaardige plaats. Verbergen kan op de statistiekpagina.\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true, n: a.n });
  }

  // pushmeldingen (proef): publieke sleutel, aan- en afmelden, en het signaal dat de service worker ophaalt
  if (seg[0] === 'push') {
    if (request.method === 'GET' && seg[1] === 'sleutel') {
      const cfg = await env.SJDATA.get('pushcfg:vapid', 'json');
      if (!cfg) return J({ error: 'nog geen sleutel' }, 503);
      return new Response(JSON.stringify({ key: cfg.pub }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' } });
    }
    if (request.method === 'GET' && seg[1] === 'signaal') {
      const p = new URL(request.url).searchParams.get('p') || '';
      if (!PLAATS_RE.test(p)) return J({ error: 'ongeldig' }, 400);
      const s = (await env.SJDATA.get('pushsig:' + p, 'json')) || {};
      return J({ weer: s.weer, nieuw: s.nieuw, hulp: s.hulp, t: s.t });
    }
    if (request.method === 'POST' && (seg[1] === 'aan' || seg[1] === 'uit')) {
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const e = (b && b.sub && typeof b.sub.endpoint === 'string') ? b.sub.endpoint : (b && typeof b.endpoint === 'string' ? b.endpoint : '');
      const p = typeof b.p === 'string' ? b.p : '';
      if (!/^https:\/\/\S{10,700}$/.test(e) || !PLAATS_RE.test(p)) return J({ error: 'ongeldig' }, 400);
      const id = await pushId(e), key = `pushsub:${p}:${id}`, test = b.test === true;
      const wissel = typeof b.oud === 'string' && PLAATS_RE.test(b.oud) && b.oud !== p;
      if (wissel) await env.SJDATA.delete(`pushsub:${b.oud}:${id}`);
      if (seg[1] === 'uit') {
        await env.SJDATA.delete(key);
        if (!test) context.waitUntil(bumpStats(env, p, 'push_uit'));
        return J({ ok: true });
      }
      const oud = await env.SJDATA.getWithMetadata(key);
      await env.SJDATA.put(key, e, { metadata: { e, h: b.h ? 1 : 0, l: (oud.metadata && oud.metadata.l) || 0, x: test ? 1 : 0 } });
      if (!oud.value && !test && !wissel) context.waitUntil(bumpStats(env, p, 'push_aan'));
      return J({ ok: true });
    }
    return J({ error: 'niet gevonden' }, 404);
  }

  // ---- melden dat een speelplek er niet meer is (20 sep 2026, Mario) ----
  // KV 'weg:<plaats>' = [{id (nummer van de plek), s, t, st:'wacht'|'ok', ja, nee, r?}]
  // r='nooit' (9 dec 2026): nooit een openbare speelplek geweest (schoolplein op slot, toestel in een tuin); bevestigd gaat hij van de kaart.
  // De melding hangt aan het vaste nummer uit ids/<plaats>_ids.json, dus een nieuwe OSM-import zet hem niet terug.
  // Eén ouder meldt, een andere ouder bevestigt. Pas dan st='ok' en telt de plek op de kaart niet meer mee.
  // Nooit op één stem: een bevestigde melding haalt een plek uit de telling, dus dat moet twee ouders kosten.
  // Terugdraaien kan op de statistiekpagina, net als bij een voorstel.
  if (seg.length === 2 && seg[1] === 'weg' && request.method === 'GET' && PLAATS_RE.test(seg[0])) {
    const lijst = (await env.SJDATA.get('weg:' + seg[0], 'json')) || [];
    return J(lijst.map((w) => ({ id: w.id, st: w.st, ja: w.ja || 0, nee: w.nee || 0, r: w.r === 'nooit' ? 'nooit' : 'weg' })));
  }
  if (seg.length === 2 && seg[1] === 'weg' && request.method === 'POST' && PLAATS_RE.test(seg[0])) {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const id = (typeof b.id === 'string' ? b.id : '').trim().slice(0, 24);
    if (!id) return J({ error: 'ongeldig' }, 400);
    const s = (typeof b.s === 'string' ? b.s : '').trim().slice(0, 60);
    const r = b.r === 'nooit' ? 'nooit' : 'weg';
    const key = 'weg:' + seg[0];
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    if (lijst.length >= 200) return J({ error: 'vol' }, 409);
    let w = lijst.find((x) => x.id === id);
    if (!w) { w = { id, s, t: Date.now(), st: 'wacht', ja: 1, nee: 0, ...(r === 'nooit' ? { r } : {}) }; lijst.push(w); await env.SJDATA.put(key, JSON.stringify(lijst)); }
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      const naam = seg[0].charAt(0).toUpperCase() + seg[0].slice(1);
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO],
          subject: `${w.r === 'nooit' ? 'Gemeld als niet openbaar' : 'Gemeld als weg'} in ${naam}: ${s || id}`,
          text: `Een ouder meldt dat "${s || id}" (nummer ${id}) in ${naam} ${w.r === 'nooit' ? 'geen openbare speelplek is (bijvoorbeeld een schoolplein op slot of een tuin)' : 'er niet meer is'}.\n\nHij staat er gewoon nog, tot een tweede ouder het bevestigt. Terugdraaien kan op de statistiekpagina.\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true, st: w.st, r: w.r === 'nooit' ? 'nooit' : 'weg' });
  }
  if (seg.length === 3 && seg[1] === 'weg' && seg[2] === 'bevestig' && request.method === 'POST' && PLAATS_RE.test(seg[0])) {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const id = (typeof b.id === 'string' ? b.id : '').trim().slice(0, 24);
    if (!id || !['ja', 'nee'].includes(b.stem)) return J({ error: 'ongeldig' }, 400);
    const key = 'weg:' + seg[0];
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    const w = lijst.find((x) => x.id === id);
    if (!w) return J({ error: 'onbekend' }, 404);
    if (b.stem === 'ja') w.ja = (w.ja || 0) + 1; else w.nee = (w.nee || 0) + 1;
    // twee ouders die zeggen dat hij weg is: van de telling af. Twee keer 'hij is er gewoon': melding vervalt.
    if ((w.ja || 0) >= 2) w.st = 'ok';
    const uit = (w.nee || 0) >= 2;
    await env.SJDATA.put(key, JSON.stringify(uit ? lijst.filter((x) => x.id !== id) : lijst));
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      const naam = seg[0].charAt(0).toUpperCase() + seg[0].slice(1);
      const wat = uit ? 'is ingetrokken na twee keer "hij is er gewoon"' : w.st === 'ok' ? (w.r === 'nooit' ? 'is bevestigd: niet openbaar, hij staat niet meer op de kaart' : 'staat nu als weg op de kaart') : `heeft nu ${w.ja || 0} keer ja en ${w.nee || 0} keer nee`;
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO],
          subject: `Weg-melding in ${naam}: ${w.s || id}`,
          text: `De melding over "${w.s || id}" (nummer ${id}) in ${naam} ${wat}.\n\nTerugdraaien kan op de statistiekpagina.\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true, st: uit ? 'uit' : w.st, ja: w.ja || 0, nee: w.nee || 0 });
  }

  // voorgestelde speelplekken (door ouders): KV 'v:<plaats>' = [{id, lat, lon, s, k?, t, st:'wacht'|'ok', img?}]
  // k = de soort die de ouder koos ('' of niets = speeltuin); t is het tijdstip, niet de soort
  // ids voor goedgekeurde voorstellen beginnen bij 9000, zodat ze niet botsen met de vaste nummers
  if (seg.length === 2 && seg[1] === 'voorstellen' && request.method === 'GET' && PLAATS_RE.test(seg[0])) {
    const lijst = (await env.SJDATA.get('v:' + seg[0], 'json')) || [];
    // publiek: goedgekeurde met nummer; wachtende alleen id/positie (zonder foto), zodat de indiener zijn eigen voorstel ziet
    return J(lijst.map((v) => v.st === 'ok' ? { id: v.id, nr: v.nr, lat: v.lat, lon: v.lon, s: v.s, k: v.k || '', st: 'ok' } : { id: v.id, lat: v.lat, lon: v.lon, s: v.s, k: v.k || '', st: 'wacht', ja: v.ja || 0, nee: v.nee || 0, foto: !!v.img }));
  }
  // foto bij een wachtend voorstel, als plaatje (11 sep 2026: ouders zien de foto in de popup voordat ze bevestigen)
  if (seg.length === 3 && seg[1] === 'voorstel' && seg[2] === 'foto' && request.method === 'GET' && PLAATS_RE.test(seg[0])) {
    const id = new URL(request.url).searchParams.get('id') || '';
    const v = ((await env.SJDATA.get('v:' + seg[0], 'json')) || []).find((x) => x.id === id);
    if (!v || !v.img) return new Response('', { status: 404 });
    const b64 = v.img.slice(v.img.indexOf(',') + 1);
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' } });
  }
  // een andere ouder bevestigt of ontkent een voorstel (1x per toestel, client bewaakt dat)
  if (seg.length === 3 && seg[1] === 'voorstel' && seg[2] === 'bevestig' && request.method === 'POST' && PLAATS_RE.test(seg[0])) {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    if (typeof b.id !== 'string' || !['ja', 'nee'].includes(b.stem)) return J({ error: 'ongeldig' }, 400);
    const key = 'v:' + seg[0];
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    const v = lijst.find((x) => x.id === b.id && x.st === 'wacht');
    if (!v) return J({ error: 'niet gevonden' }, 404);
    v[b.stem] = (v[b.stem] || 0) + 1;
    // ouders ronden het zelf af (15 sep 2026, besluit Mario: geen handwerk meer):
    // één bevestiging zet de speeltuin op de kaart, twee keer "staat er niet" haalt het voorstel weg.
    let nu = false;
    if ((v.ja || 0) >= 1) {
      const gebruikt = lijst.filter((x) => x.st === 'ok').map((x) => x.nr || 0);
      v.nr = Math.max(8999, ...gebruikt) + 1; v.st = 'ok'; v.ok = Date.now(); delete v.img;
      nu = true;
      await env.SJDATA.put(key, JSON.stringify(lijst));
    } else if ((v.nee || 0) >= 2) {
      await env.SJDATA.put(key, JSON.stringify(lijst.filter((x) => x.id !== v.id)));
    } else {
      await env.SJDATA.put(key, JSON.stringify(lijst));
    }
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      const naam = seg[0].charAt(0).toUpperCase() + seg[0].slice(1);
      const wat = nu ? `staat nu op de kaart als nummer ${v.nr}` : ((v.nee || 0) >= 2 ? 'is weggehaald na twee keer "staat er niet"' : `heeft nu ${v.ja || 0} keer ja en ${v.nee || 0} keer nee`);
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO],
          subject: `Voorstel bevestigd in ${naam}: ${v.s}`,
          text: `Een ouder bevestigde het voorstel "${v.s}" in ${naam} (${v.lat}, ${v.lon}). Het voorstel ${wat}.\n\nKlopt het toch niet? Haal het weg op de statistiekpagina onder Voorgestelde speeltuinen.\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true, ja: v.ja || 0, nee: v.nee || 0, st: v.st, nr: v.nr });
  }
  if (seg.length === 2 && seg[1] === 'voorstel' && request.method === 'POST' && PLAATS_RE.test(seg[0])) {
    let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
    const lat = Number(b.lat), lon = Number(b.lon);
    if (!(lat > 50 && lat < 54 && lon > 3 && lon < 8)) return J({ error: 'ongeldige plek' }, 400);
    const s = (typeof b.s === 'string' ? b.s : '').trim().slice(0, 60) || 'Nieuwe speeltuin';
    // 20 sep 2026: ouders kunnen ook een trapveldje of skatebaan toevoegen. Zelfde lijst als VOORSTEL_SOORTEN in
    // template_v2.html (tests/soorten.test.js bewaakt dat ze gelijk blijven); zwemwater staat er bewust niet bij.
    // Let op: het veld heet k, want t is in een voorstel al het tijdstip.
    const SOORTEN = ['tv', 'sk', 'bb', 'tt', 'jb', 'fi', 'fc', 'kl', 'pt', 'di', 'w', 'bos'];
    const SOORTNAAM = { tv: 'trapveldje', sk: 'skatebaan', bb: 'basketbalveld', tt: 'tafeltennistafel', jb: 'jeu-de-boulesbaan', fi: 'buitenfitnessplek', fc: 'fietscrossbaan', kl: 'klimplek', pt: 'pumptrack', di: 'dierenplek', w: 'waterpretplek', bos: 'speelbos' };
    const k = SOORTEN.includes(b.k) ? b.k : '';
    const img = (typeof b.img === 'string' && b.img.startsWith('data:image/jpeg;base64,') && b.img.length <= MAX_IMG) ? b.img : undefined;
    const key = 'v:' + seg[0];
    if (!img) return J({ error: 'foto nodig' }, 400);   // een foto is de controle: andere ouders zien hem bij het bevestigen (besluit Mario 16 sep 2026)
    const lijst = (await env.SJDATA.get(key, 'json')) || [];
    if (lijst.filter((x) => x.st === 'wacht').length >= 100) return J({ error: 'vol' }, 409);
    const v = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), lat: +lat.toFixed(5), lon: +lon.toFixed(5), s, t: Date.now(), st: 'wacht' };
    if (k) v.k = k;
    if (img) v.img = img;
    lijst.push(v);
    await env.SJDATA.put(key, JSON.stringify(lijst));
    if (env.RESEND_KEY && env.NOTIFY_TO) {
      const naam = seg[0].charAt(0).toUpperCase() + seg[0].slice(1);
      context.waitUntil(fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_KEY}` },
        body: JSON.stringify({ from: 'Speeltuinjacht <meldingen@speeltuinjacht.nl>', to: [env.NOTIFY_TO],
          subject: `Voorgestelde ${SOORTNAAM[k] || 'speeltuin'} in ${naam}: ${s}`,
          text: `Een ouder stelt een nieuwe ${SOORTNAAM[k] || 'speeltuin'} voor in ${naam}: "${s}" op ${v.lat}, ${v.lon}.\n\nGoedkeuren of weigeren op de statistiekpagina (Voorgestelde speeltuinen).\n\n(Automatisch bericht van Speeltuinjacht)` }),
      }).catch(() => {}));
    }
    return J({ ok: true, id: v.id });
  }

  // jacht met groepscode (26 nov 2026, advies Fable spoor C): een school of buurtsportcoach maakt een jacht met een naam,
  // een doel per kind en een einddatum. Wie via de link meedoet, telt mee als optelsom: aantal deelnemers, bezoeken, verschillende
  // speeltuinen en hoeveel kinderen het doel haalden. Geen namen, geen toestelkenmerk; het toestel onthoudt zelf wat het al telde.
  if (seg[0] === 'jacht') {
    const vandaag = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
    if (request.method === 'POST' && seg.length === 1) {
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const r = jachtNieuw(b, vandaag);
      if (r.error) return J(r, 400);
      const tk = 'jachtnieuw:' + vandaag, tel = +(await env.SJDATA.get(tk)) || 0;
      if (tel >= 200) return J({ error: 'vandaag te veel nieuwe jachten, probeer het morgen' }, 429);
      await env.SJDATA.put(tk, String(tel + 1), { expirationTtl: 2 * 86400 });
      let code = '';
      for (let i = 0; i < 5 && !code; i++) { const c = jachtCode(); if (!(await env.SJDATA.get('jacht:' + c))) code = c; }
      if (!code) return J({ error: 'probeer het opnieuw' }, 503);
      await env.SJDATA.put('jacht:' + code, JSON.stringify(r.doc), { expirationTtl: jachtTtl(r.doc.eind) });
      return J({ ok: true, code, ...jachtOpenbaar(r.doc, vandaag) });
    }
    const code = (seg[1] || '').toUpperCase();
    if (!JACHT_RE.test(code)) return J({ error: 'ongeldige code' }, 400);
    const doc = await env.SJDATA.get('jacht:' + code, 'json');
    if (!doc) return J({ error: 'niet gevonden' }, 404);
    if (request.method === 'GET' && seg.length === 2) return J({ code, ...jachtOpenbaar(doc, vandaag) });
    if (request.method === 'POST' && seg.length === 2) {
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const r = jachtTel(doc, b, vandaag);
      if (r.error) return J(r, 400);
      await env.SJDATA.put('jacht:' + code, JSON.stringify(r.doc), { expirationTtl: jachtTtl(r.doc.eind) });
      return J({ ok: true, code, ...jachtOpenbaar(r.doc, vandaag) });
    }
    return J({ error: 'niet gevonden' }, 404);
  }

  // gezinscode: gedeelde voortgang tussen toestellen, zonder account.
  // De code zelf is de sleutel; er staat niets persoonlijks in het document.
  if (seg[0] === 'fam') {
    const FAM_RE = /^[A-Z0-9-]{8,40}$/;
    const code = (seg[1] || '').toUpperCase();
    if (!FAM_RE.test(code)) return J({ error: 'ongeldige code' }, 400);
    const key = 'fam:' + code;
    if (request.method === 'GET' && seg.length === 2) {
      return J(famNorm5(await env.SJDATA.get(key, 'json')));
    }
    if (request.method === 'PUT' && seg.length === 3 && PLAATS_RE.test(seg[2])) {
      let b; try { b = await request.json(); } catch { return J({ error: 'geen json' }, 400); }
      const clean = {};
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        let i = 0;
        for (const [id, x] of Object.entries(b)) {
          if (++i > 600) break;
          if (!ID_RE.test(id) || !x || typeof x !== 'object' || x.v !== true) continue;
          const e = { v: true };
          if ([1, 2, 3, 4, 5].includes(x.r)) e.r = x.r;   // oordeel 1 tot 5 (5-schaal sinds 5 sep 2026)
          clean[id] = e;
        }
      }
      const doc = famNorm5(await env.SJDATA.get(key, 'json'));
      doc[seg[2]] = clean;
      doc.t = Date.now();
      const s = JSON.stringify(doc);
      if (s.length > 60000) return J({ error: 'te groot' }, 400);
      await env.SJDATA.put(key, s);
      return J({ ok: true });
    }
    return J({ error: 'niet gevonden' }, 404);
  }

  // populair deze week: check-ins per speeltuin over de laatste 7 dagen (anoniem, publiek)
  if (request.method === 'GET' && seg.length === 2 && seg[1] === 'trending' && PLAATS_RE.test(seg[0])) {
    const s = (await env.SJDATA.get('stats:' + seg[0], 'json')) || {};
    const tel = {};
    const grens = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    for (const [dag, per] of Object.entries(s.pgd || {})) {
      if (dag < grens) continue;
      for (const [id, n] of Object.entries(per)) tel[id] = (tel[id] || 0) + n;
    }
    const top = Object.entries(tel).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ id, n }));
    return new Response(JSON.stringify({ top, drempel: 5 }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=600' },
    });
  }

  // overzicht voor de lijstweergave: per speeltuin foto's, leeftijd/kenmerken en oordelen (publiek, anoniem)
  if (request.method === 'GET' && seg.length === 2 && seg[1] === 'overzicht' && PLAATS_RE.test(seg[0])) {
    const doc = (await env.SJDATA.get('idx:' + seg[0], 'json')) || {};
    return new Response(JSON.stringify(doc), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120' },
    });
  }
  // nieuwste foto van een speeltuin als los plaatje (t in het adres, dus lang cachebaar)
  if (request.method === 'GET' && seg.length === 3 && seg[2] === 'foto' && PLAATS_RE.test(seg[0]) && ID_RE.test(seg[1])) {
    const t = +new URL(request.url).searchParams.get('t');
    const lijst = (await env.SJDATA.get(`p:${seg[0]}:${seg[1]}`, 'json')) || [];
    const it = (t && lijst.find((x) => x.t === t)) || hoofdEerst(lijst)[0];
    if (!it || typeof it.img !== 'string') return new Response('', { status: 404 });
    const bin = Uint8Array.from(atob(it.img.slice(it.img.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
  }

  if (seg.length < 2 || !PLAATS_RE.test(seg[0]) || !ID_RE.test(seg[1])) {
    return J({ error: 'onbekend pad' }, 400);
  }
  const key = `${seg[0]}:${seg[1]}`;

  if (request.method === 'GET' && seg.length === 2) {
    const [notes, photos, wie, smiley] = await Promise.all([
      env.SJDATA.get('n:' + key, 'json'),
      env.SJDATA.get('p:' + key, 'json'),
      env.SJDATA.get('w:' + key, 'json'),
      env.SJDATA.get('r:' + key, 'json'),
    ]);
    return J({ notes: notes || [], photos: hoofdEerst(photos || []), wie: wie || {}, smiley: norm5(smiley) });
  }

  if (request.method === 'POST' && seg.length === 3) {
    let body;
    try { body = await request.json(); } catch { return J({ error: 'geen json' }, 400); }

    if (seg[2] === 'note') {
      const text = (typeof body.text === 'string' ? body.text : '').trim().slice(0, MAX_TEXT);
      if (!text) return J({ error: 'lege opmerking' }, 400);
      const list = (await env.SJDATA.get('n:' + key, 'json')) || [];
      list.unshift({ text, t: Date.now() });
      await env.SJDATA.put('n:' + key, JSON.stringify(list.slice(0, MAX_NOTES)));
      context.waitUntil(notify(env, { plaats: seg[0], id: seg[1], soort: 'note', tekst: text }));
      context.waitUntil(bumpStats(env, seg[0], 'notes'));
      return J({ ok: true });
    }

    // "voor wie?": anonieme stemmen per leeftijdsgroep + babyschommel.
    // add/del = velden die dit toestel aan- of uitzet; first = eerste stem van dit toestel.
    if (seg[2] === 'wie') {
      const WIE = ['a0', 'a2', 'a6', 'bs', 'zb', 'wa', 'sc', 'sb', 'kb', 'bk', 'rs'];   // rs = bereikbaar met rolstoel (18 sep 2026)
      const add = Array.isArray(body.add) ? body.add.filter((x) => WIE.includes(x)) : [];
      const del = Array.isArray(body.del) ? body.del.filter((x) => WIE.includes(x)) : [];
      if (!add.length && !del.length) return J({ error: 'niets te doen' }, 400);
      const w = (await env.SJDATA.get('w:' + key, 'json')) || {};
      for (const f of add) w[f] = (w[f] || 0) + 1;
      for (const f of del) w[f] = Math.max(0, (w[f] || 0) - 1);
      if (body.first === true) w.n = (w.n || 0) + 1;
      await env.SJDATA.put('w:' + key, JSON.stringify(w));
      await idxZet(env, seg[0], seg[1], { w: w.n ? w : null });
      if (body.first === true) context.waitUntil(bumpStats(env, seg[0], 'wie'));
      return J({ ok: true, wie: w });
    }

    // oordeel per speeltuin: anonieme telling per stap 1 tot 5; prev = vorige keuze van dit toestel
    if (seg[2] === 'smiley') {
      const R5 = [1, 2, 3, 4, 5];
      const r = R5.includes(body.r) ? body.r : null;
      const prev = R5.includes(body.prev) ? body.prev : null;
      if (!r && !prev) return J({ error: 'ongeldig' }, 400);
      const m = norm5(await env.SJDATA.get('r:' + key, 'json'));
      if (prev) m[prev] = Math.max(0, (m[prev] || 0) - 1);
      if (r) m[r] = (m[r] || 0) + 1;
      await env.SJDATA.put('r:' + key, JSON.stringify(m));
      await idxZet(env, seg[0], seg[1], { r: [1, 2, 3, 4, 5].some((s) => m[s]) ? m : null });
      return J({ ok: true, smiley: m });
    }

    if (seg[2] === 'photo') {
      const img = typeof body.img === 'string' ? body.img : '';
      if (!img.startsWith('data:image/jpeg;base64,') || img.length > MAX_IMG) {
        return J({ error: 'ongeldige foto' }, 400);
      }
      const list = (await env.SJDATA.get('p:' + key, 'json')) || [];
      if (list.length >= MAX_PHOTOS) return J({ error: 'vol' }, 409);
      list.unshift({ img, t: Date.now() });
      await env.SJDATA.put('p:' + key, JSON.stringify(list));
      await idxZet(env, seg[0], seg[1], fotoVelden(list));
      context.waitUntil(notify(env, { plaats: seg[0], id: seg[1], soort: 'photo' }));
      context.waitUntil(bumpStats(env, seg[0], 'photos'));
      return J({ ok: true });
    }
  }

  return J({ error: 'niet gevonden' }, 404);
}
