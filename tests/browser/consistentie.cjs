// Consistentie en uitlijning (23 dec 2026): node tests/browser/consistentie.cjs <gebouwde map of basis-url>
// Kijkt in een echte Chrome of de drie kaarten gelijk zijn, geen pagina breder is dan het scherm, een tik op een gezichtje dat gezichtje
// verstuurt, er op een laag scherm genoeg van een open speeltuin te zien is en er nergens iets over een knop of link ligt. Verstuurt niets: alles behalve GET wordt tegengehouden.
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const bron = process.argv[2], fout = [], taken = [];
const SOORT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const serveer = map => new Promise(ok => { const s = http.createServer((q, a) => {
  let f = path.join(map, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(map)) { a.writeHead(403); return a.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { a.writeHead(404); return a.end(); }
  a.writeHead(200, { 'content-type': SOORT[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(a); });
  s.listen(0, '127.0.0.1', () => ok({ adres: 'http://127.0.0.1:' + s.address().port, dicht: () => s.close() })); });
const naam = ['', 'Niet leuk', 'Ging wel', 'Leuk', 'Heel leuk', 'Super'];
(async () => {
  const srv = /^https?:/.test(bron) ? { adres: bron.replace(/\/$/, ''), dicht() {} } : await serveer(path.resolve(bron));
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const open = async (pad, w, h, { groot = 1, dpr = 1 } = {}) => { const mob = w < 900;
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, deviceScaleFactor: dpr, reducedMotion: 'reduce' });
    await c.addInitScript(g => { try { for (const k of ['sj-test', 'sj-why-gezien', 'sj-hint-weg']) localStorage.setItem(k, '1'); } catch (e) {}
      if (g > 1) document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = g * 100 + '%'; }); }, groot);
    const post = []; await c.route('**/*', r => { const q = r.request(); if (q.method() !== 'GET') { post.push(q.url() + ' ' + (q.postData() || '')); return r.abort(); } return /stats|insights/.test(q.url()) ? r.abort() : r.continue(); });
    const p = await c.newPage(); p.on('pageerror', e => fout.push(`${pad} ${w}: ${e.message}`)); await p.goto(srv.adres + pad, { waitUntil: 'load' }); return { p, c, post }; };
  // 1 de kaarten
  const kaart = {};
  for (const [pad, sel] of [['/', '#nlkaart'], ['/kaart/', '#nlk'], ['/meppel/', '#map']]) taken.push(async () => { const { p, c } = await open(pad, 1280, 860);
    await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await p.waitForSelector(sel + ' .leaflet-tile', { state: 'attached', timeout: 9000 });
    kaart[pad] = await p.evaluate(s => { const k = document.querySelector(s), z = document.querySelector('.zoom button, .leaflet-control-zoom-in').getBoundingClientRect(), cs = e => getComputedStyle(e);
      return JSON.stringify({ grond: cs(k).backgroundColor, tint: cs(k.querySelector('.leaflet-tile-pane')).filter, menging: cs(k.querySelector('.leaflet-tile')).mixBlendMode, zoom: [z.width, z.height] }); }, sel); await c.close(); });
  // 2 niets breder dan het scherm
  for (const pad of ['/', '/kaart/', '/zwolle/', '/over/', '/nieuw/', '/steun/', '/privacy/', '/gemeente/', '/gemeente/materiaal/', '/scholen/', '/scholen/jacht/', '/scholen/kaart/']) for (const w of [280, 375, 1280])
    taken.push(async () => { const { p, c } = await open(pad, w, 780); await p.waitForTimeout(400); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 1) fout.push(`${pad} op ${w}: ${o} px te breed`); await c.close(); });
  // 3 wat je aantikt, wordt verstuurd
  for (const w of [280, 320, 375]) for (const r of [1, 2, 3, 4, 5]) taken.push(async () => { const { p, c, post } = await open('/meppel/#s=15', w, 780); await p.waitForTimeout(500);
    const pt = await p.evaluate(r => { const k = document.querySelector(`#cr .rtrack button[data-r="${r}"]`); k.scrollIntoView({ block: 'center' }); const a = k.getBoundingClientRect(); return [a.left + a.width / 2, a.top + a.height / 2]; }, r);
    await p.waitForTimeout(150); await p.touchscreen.tap(...pt); await p.waitForTimeout(500);
    const m = /"(?:r|emoji|n|oordeel|smiley|to)":\s*"?(\d)/.exec(post.find(x => /smiley|oordeel/.test(x)) || ''); if (!m || +m[1] !== r) fout.push(`gezichtje ${naam[r]} op ${w}: verstuurd ${m ? naam[+m[1]] : 'niets'}`); await c.close(); });
  // 4 laag scherm: onder de vaste titel blijft iets te zien
  for (const [w, h, groot] of [[375, 780, 1], [280, 600, 1], [780, 360, 1], [667, 375, 1], [375, 780, 2], [360, 640, 2], [1280, 720, 2]]) taken.push(async () => { const { p, c } = await open('/meppel/#s=15', w, h, { groot }); await p.waitForTimeout(600);
    const vrij = await p.evaluate(() => { const z = document.getElementById('card'), r = z.getBoundingClientRect(), k = z.querySelector('.ckop').getBoundingClientRect(); return Math.round(Math.min(r.bottom, innerHeight) - Math.max(k.bottom, r.top)); });
    if (vrij < 150) fout.push(`open speeltuin op ${w}x${h}, tekst ${groot * 100}%: ${vrij} px onder de titel`); await c.close(); });
  // 5 grote letters: in een open speeltuin steekt niets buiten de binnenlijn (behalve het raakvlak van het kruisje: het kruisje zelf valt op de lijn)
  for (const [w, groot] of [[280, 1], [280, 1.3], [320, 2], [375, 2]]) taken.push(async () => { const { p, c } = await open('/meppel/#s=15', w, 2400, { groot }); await p.waitForTimeout(600);
    const uit = await p.evaluate(() => { const k = document.getElementById('card'); k.querySelectorAll('details').forEach(d => { d.open = true; }); const q = k.getBoundingClientRect(), s = getComputedStyle(k), L = q.left + parseFloat(s.paddingLeft), R = q.right - parseFloat(s.paddingRight);
      return [...k.querySelectorAll('*')].filter(e => e.offsetParent && !e.closest('svg') && e.id !== 'cx').filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && (b.right > R + 2.5 || b.left < L - 2.5); }).map(e => `${e.tagName.toLowerCase()} "${e.textContent.trim().slice(0, 24)}"`).slice(-3); });
    if (uit.length) fout.push(`open speeltuin op ${w}, tekst ${groot * 100}%: buiten de lijn: ${uit.join(', ')}`); await c.close(); });
  // 6 kaartknoppen: ook gekanteld allemaal in beeld en vrij aan te tikken
  for (const [w, h] of [[568, 320], [667, 375], [740, 360], [844, 390], [280, 600], [375, 780], [1280, 500]]) taken.push(async () => { const { p, c } = await open('/meppel/', w, h); await p.waitForTimeout(900);
    const mis = await p.evaluate(() => [...document.querySelectorAll('.zoom button, #near, .leaflet-control-attribution a')].filter(e => e.checkVisibility({ visibilityProperty: true })).filter(e => { const b = e.getBoundingClientRect(); if (!b.width) return false;
      const mx = b.left + b.width / 2, my = b.top + b.height / 2; return [[b.left + 3, my], [b.right - 3, my], [mx, b.top + 3], [mx, b.bottom - 3], [mx, my]].some(([x, y]) => { const t = document.elementFromPoint(x, y); return !t || !(e.contains(t) || t.contains(e)); }); }).map(e => e.id || e.textContent.trim()));
    if (mis.length) fout.push(`kaartknoppen op ${w}x${h}: niet vrij: ${mis.join(', ')}`); await c.close(); });
  // 8 kaart van Nederland: bij het openen valt er geen aantal onder de zoomknoppen
  for (const pad of ['/kaart/', '/kaart/speeltuinen/', '/kaart/voetbal/']) for (const w of [280, 375, 412]) taken.push(async () => { const { p, c } = await open(pad, w, 800); await p.waitForSelector('.leaflet-marker-icon'); await p.waitForTimeout(900);
    const dek = await p.evaluate(() => { const k = document.querySelector('.leaflet-control-zoom').getBoundingClientRect(); return [...document.querySelectorAll('.leaflet-marker-icon')].filter(i => { const q = i.getBoundingClientRect(); return Math.min(q.right, k.right) - Math.max(q.left, k.left) > 1 && Math.min(q.bottom, k.bottom) - Math.max(q.top, k.top) > 1; }).map(i => i.textContent.trim()); });
    if (dek.length) fout.push(`${pad} op ${w} px: onder de zoomknoppen: ${dek.join(', ')}`); await c.close(); });
  // 7 op elke pagina: er ligt niets over een knop of link heen
  for (const pad of ['/', '/kaart/', '/kaart/speeltuinen/', '/meppel/#s=15', '/over/', '/nieuw/', '/steun/', '/gemeente/', '/gemeente/materiaal/', '/scholen/', '/scholen/jacht/', '/scholen/kaart/']) for (const [w, h] of [[280, 700], [375, 780], [667, 375], [1280, 860]]) taken.push(async () => { const { p, c } = await open(pad, w, h); await p.waitForTimeout(800);
    const mis = await p.evaluate(() => { const uit = [], blad = document.querySelector('#card.open'); for (const k of document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary')) {
      if (!k.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || k.disabled || k.closest('.leaflet-pane,[inert],[aria-hidden=true]') || (blad && k.closest('.leaflet-control-attribution'))) continue;
      let q = k.getBoundingClientRect(); if (q.width < 3 || q.height < 3 || q.right < 0) continue; k.scrollIntoView({ block: 'center', inline: 'nearest' }); q = k.getClientRects()[0]; if (!q) continue;
      const x = q.left + q.width / 2, y = q.top + q.height / 2; if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) continue; const e = document.elementFromPoint(x, y);
      if (!(e && (k === e || k.contains(e) || e.contains(k) || [...(k.labels || [])].some(l => l.contains(e))))) uit.push((k.textContent.trim() || k.getAttribute('aria-label') || k.id || '?').slice(0, 22)); } return uit; });
    if (mis.length) fout.push(`${pad} op ${w}x${h}: bedekt: ${mis.slice(0, 6).join(', ')}`); await c.close(); });
  await Promise.all(Array.from({ length: 7 }, async () => { while (taken.length) { try { await taken.shift()(); } catch (e) { fout.push(e.message.split('\n')[0]); } } }));
  if (new Set(Object.values(kaart)).size !== 1) fout.push('de kaarten verschillen: ' + JSON.stringify(kaart));
  console.log(fout.length ? fout.sort().join('\n') : 'alles gelijk en in lijn: ' + kaart['/']); await b.close(); srv.dicht(); process.exit(fout.length ? 1 : 0);
})();
