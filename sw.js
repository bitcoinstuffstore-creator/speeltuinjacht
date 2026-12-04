// Speeltuinjacht service worker: het seintje bij speelweer (proef, 10 sep 2026) en sinds 25 nov 2026 offline gebruik (onderaan).
// Een melding komt zonder inhoud binnen. Hier wordt het signaal van de plaats opgehaald en met de voortgang op dit toestel
// (door de kaart gespiegeld naar IndexedDB) een eigen tekst gemaakt. Voortgang en locatie gaan dus nergens heen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

function idb(sleutel, waarde) {
  return new Promise((res) => {
    try {
      const rq = indexedDB.open('sj', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => {
        const tx = rq.result.transaction('kv', waarde === undefined ? 'readonly' : 'readwrite');
        const os = tx.objectStore('kv');
        const r = waarde === undefined ? os.get(sleutel) : os.put(waarde, sleutel);
        tx.oncomplete = () => res(waarde === undefined ? r.result : true);
        tx.onerror = () => res(null);
      };
      rq.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}

const BEHEER = false;   // gen_site zet dit op true bij PUSH2: knop 'Seintje uitzetten' in de melding (14 sep 2026)

const aanDe = (s) => (/^(de|het) /i.test(s) ? 'aan ' : 'aan de ') + s;

async function maakTekst(cfg, sig) {
  const naam = cfg.naam || 'je plaats';
  if (sig.weer) {
    let lijst = [];
    try { lijst = ((await (await fetch(`/${cfg.p}/data.json`)).json()).speeltuinen || []).filter((p) => !p.t); } catch (e) {}
    const v = (await idb('voortgang-' + cfg.p)) || {};
    const geweest = (p) => !!(v[p.id] && v[p.id].v);
    const titel = sig.weer.temp ? `Droog en ${sig.weer.temp} graden in ${naam}` : `Speelweer in ${naam}`;
    if (!lijst.length) return { soort: 'weer', titel, tekst: 'Lekker weer om te spelen. Welke speeltuin pakken jullie vandaag?' };
    if (!lijst.some(geweest)) return { soort: 'weer', titel: `Speelweer in ${naam}`, tekst: `Er staan ${lijst.length} speeltuinen op de kaart. Welke wordt vandaag de eerste?` };
    const wijken = {};
    for (const p of lijst) {
      const w = wijken[p.w] = wijken[p.w] || { w: p.w, geweest: 0, open: [] };
      if (geweest(p)) w.geweest++; else w.open.push(p);
    }
    const ws = Object.values(wijken);
    const bijna = ws.filter((w) => w.open.length === 1 && w.geweest > 0).sort((a, b) => b.geweest - a.geweest)[0];
    if (bijna) {
      const p = bijna.open[0];
      const waar = p.nm ? `Het is ${p.nm}. ` : (p.s && p.s !== 'Onbekende straat') ? `Hij ligt ${aanDe(p.s)}. ` : '';
      return { soort: 'weer', titel: `Nog één speeltuin en ${bijna.w} is compleet`, tekst: `${waar}Halen jullie vandaag die medaille?` };
    }
    const favoriet = ws.filter((w) => w.open.length).sort((a, b) => b.geweest - a.geweest || a.open.length - b.open.length)[0];
    if (!favoriet) return { soort: 'weer', titel, tekst: 'Jullie hebben alle speeltuinen gevonden. Tijd voor een rondje langs je favoriet?' };
    const n = favoriet.open.length;
    return { soort: 'weer', titel, tekst: `In ${favoriet.w} ${n === 1 ? 'wacht nog 1 speeltuin' : `wachten nog ${n} speeltuinen`} op jullie.` };
  }
  if (sig.nieuw) return { soort: 'nieuw', titel: `Nieuwe speeltuin in ${naam}`, tekst: `Een andere ouder heeft hem gevonden (${sig.nieuw.s}). Zijn jullie de eersten die hem afvinken?` };
  if (sig.hulp) return { soort: 'hulp', titel: `Kun jij iets checken in ${naam}?`, tekst: `Een ouder meldde een nieuwe speeltuin (${sig.hulp.s}). Kom je erlangs, tik dan op Ja als hij klopt. Dan komt hij op de kaart.` };
  return null;
}

self.addEventListener('push', (e) => e.waitUntil((async () => {
  const cfg = await idb('push');
  let m = null, pad = '/';
  if (cfg && cfg.p) {
    pad = `/${cfg.p}/`;
    try { m = await maakTekst(cfg, await (await fetch(`/api/push/signaal?p=${cfg.p}`, { cache: 'no-store' })).json()); } catch (x) {}
  }
  // de browser eist bij elke push een zichtbare melding; lukt het ophalen niet, dan een algemene
  m = m || { soort: 'weer', titel: 'Speeltuinjacht', tekst: 'Zin om vandaag een nieuwe speeltuin te ontdekken?' };
  await idb('laatste', { ...m, tijd: Date.now() });
  return self.registration.showNotification(m.titel, {
    body: m.tekst, icon: '/iconen/icon-192.png?v=2', tag: 'speeltuinjacht', lang: 'nl',
    data: { url: `${pad}?bron=push&soort=${m.soort}` },
    actions: BEHEER ? [{ action: 'uit', title: 'Seintje uitzetten' }] : [],
  });
})()));

// uitzetten vanuit de melding zelf, zonder de kaart te openen. De vlag 'push-uit' zorgt dat de kaart niet opnieuw aanmeldt.
async function seintjeUit() {
  const cfg = await idb('push');
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (sub) {
      if (cfg && cfg.p) await fetch('/api/push/uit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, p: cfg.p, test: !!(cfg && cfg.x) }) }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch (x) {}
  await idb('push', null);
  await idb('push-uit', Date.now());
  return self.registration.showNotification('Het seintje staat uit', {
    body: 'Je krijgt geen meldingen meer van Speeltuinjacht. Aanzetten kan altijd weer onder Uitleg op de kaart.',
    icon: '/iconen/icon-192.png?v=2', tag: 'speeltuinjacht', lang: 'nl', data: { url: cfg && cfg.p ? `/${cfg.p}/` : '/' },
  });
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  if (e.action === 'uit') return e.waitUntil(seintjeUit());
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
  e.waitUntil((async () => {
    const vensters = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of vensters) {
      if (new URL(c.url).pathname !== url.pathname) continue;
      try { await c.focus(); return await c.navigate(url.href); } catch (x) { break; }
    }
    return self.clients.openWindow(url.href);
  })());
});

// ---- offline (25 nov 2026, advies Fable spoor B) ----
// Doel: de kaart opent ook in het park zonder bereik. Regels, zodat er nooit een oude versie blijft hangen bij wie wel bereik heeft:
// - Pagina's (start, plaats, eigen speeltuinadres): eerst het netwerk; pas na 4 seconden zonder antwoord, of zonder verbinding,
//   de bewaarde versie. Bewaard worden hooguit de laatste 8 pagina's, zonder querystring (?test, ?wijk tellen niet).
// - /lib/ en /iconen/: namen met een versie of hash, dus eerst uit de eigen opslag (hooguit 60 bestanden).
// - Kaarttegels van OpenStreetMap: alleen wat je al bekeken hebt, hooguit 400 tegels, niets vooraf downloaden.
// - De API, /stats/ en /gemeente/ nooit bewaren.
// Noodknop: gen_site.py met OFFLINE=0 zet hieronder false; dan wist de service worker bij de volgende activering al zijn opslag.
const OFFLINE = false;
const C_PAG = 'sj-paginas-v1', C_LIB = 'sj-lib-v1', C_TEGEL = 'sj-tegels-v1';
const MAX = { [C_PAG]: 8, [C_LIB]: 60, [C_TEGEL]: 400 };

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const namen = await caches.keys();
  const houden = OFFLINE ? [C_PAG, C_LIB, C_TEGEL] : [];
  await Promise.all(namen.filter((n) => n.startsWith('sj-') && !houden.includes(n)).map((n) => caches.delete(n)));
})()));

async function bewaar(naam, sleutel, antwoord) {
  try {
    const c = await caches.open(naam);
    await c.put(sleutel, antwoord);
    const k = await c.keys();
    for (let i = 0; i < k.length - MAX[naam]; i++) await c.delete(k[i]);   // oudste eerst weg
  } catch (e) {}
}

function isPagina(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (/^\/(stats|gemeente|api)\//.test(p)) return false;
  return p === '/' || /^\/[a-z0-9-]+\/$/.test(p) || /^\/speeltuin\/[a-z0-9-]+\/[^/]+\/$/.test(p);
}

async function pagina(e, url) {
  const sleutel = new Request(url.origin + url.pathname);
  const netwerk = fetch(e.request).then((r) => {
    if (r.redirected) return Response.redirect(r.url, 302);   // doorsturen (bijv. /den-haag/) aan de browser laten
    if (r.ok) e.waitUntil(bewaar(C_PAG, sleutel, r.clone()));
    return r;
  });
  const bewaard = caches.open(C_PAG).then((c) => c.match(sleutel));
  const wacht = new Promise((res) => setTimeout(res, 4000));
  try {
    const eerst = await Promise.race([netwerk, wacht.then(() => null)]);
    if (eerst) return eerst;
    const b = await bewaard; if (b) return b;       // na 4 seconden: bewaarde versie als die er is
    return await netwerk;                          // anders toch op het netwerk blijven wachten
  } catch (x) {
    const b = await bewaard; if (b) return b;
    const start = await caches.open(C_PAG).then((c) => c.match(new Request(url.origin + '/')));
    if (start) return start;
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Geen verbinding</title><body style="font:16px system-ui;padding:2rem;text-align:center"><p>Geen verbinding. Open Speeltuinjacht opnieuw zodra je bereik hebt.</p></body>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}

// tegels: OSM vraagt om altijd opnieuw te controleren (no-cache), dus eerst het netwerk en alleen zonder verbinding de bewaarde tegel
async function netwerkEerst(e, naam) {
  try {
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(bewaar(naam, e.request, r.clone()));
    return r;
  } catch (x) {
    const b = await caches.open(naam).then((c) => c.match(e.request));
    if (b) return b;
    throw x;
  }
}
async function eerstBewaard(e, naam) {
  const c = await caches.open(naam);
  const b = await c.match(e.request);
  if (b) return b;
  const r = await fetch(e.request);
  if (r.ok) e.waitUntil(bewaar(naam, e.request, r.clone()));
  return r;
}

if (OFFLINE) self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (e.request.mode === 'navigate' && isPagina(url)) return e.respondWith(pagina(e, url));
  if (url.origin === self.location.origin && /^\/(lib|iconen)\//.test(url.pathname)) return e.respondWith(eerstBewaard(e, C_LIB));
  if (url.hostname === 'tile.openstreetmap.org') return e.respondWith(netwerkEerst(e, C_TEGEL));
});
