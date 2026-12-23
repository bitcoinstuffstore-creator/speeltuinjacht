// AEO-controles in een echte browser (14 dec 2026). Draaien tegen een lokale bouw:
//   node tests/browser/aeo.cjs <basis-url> [uitmap voor schermafbeeldingen]
// 1. Speeltuinlijst op een plaatspagina: een gewone tik doet wat hij altijd deed (speeltuin opent op de kaart, adres krijgt
//    #s=<nr>, geen nieuwe pagina); zonder script, met Ctrl of met de middelste muisknop geldt het echte adres van de speeltuin.
// 2. /gemeente/ zonder script: kop, tussenkoppen en tekst staan in de HTML (de scan telde 27 woorden en geen koppen).
// 3. Vragen en antwoorden op de startpagina en /over/: zichtbaar, en de FAQPage in de JSON-LD heeft letterlijk dezelfde tekst.
//    Met een uitmap: schermafbeeldingen van het blok op 390 en 1280 px breed.
// Schrijft niets weg. Zelfde uitvoer op een bouw met AEO=0 laat zien wat er wel en niet veranderd is.
const pw = (() => { try { return require('playwright-core'); } catch (e) { return require('playwright'); } })();
const log = (t, x) => console.log(t.padEnd(34), JSON.stringify(x));

(async () => {
  const base = (process.argv[2] || '').replace(/\/$/, ''); const uit = process.argv[3];
  if (!base) { console.error('gebruik: node tests/browser/aeo.cjs <basis-url> [uitmap]'); process.exit(2); }
  const b = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: 'chrome' }));
  const fouten = [];

  // ---- 1. speeltuinlijst op de plaatspagina ----
  {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('sj-test', '1'); localStorage.setItem('sj-why-gezien', '1'); } catch (e) {} });
    // geen verkeer naar buiten: kaarttegels en de API doen er voor deze controle niet toe
    await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', (e) => fouten.push(e.message));
    await p.goto(base + '/meppel/', { waitUntil: 'load' }); await p.waitForFunction(() => typeof openCard === 'function' && typeof P !== 'undefined');
    await p.evaluate(() => { window.zelfdePagina = true; showWhy(); document.querySelector('.wlijst').open = true; });
    const link = p.locator('.wlijst li a').nth(3);
    const info = await link.evaluate((a) => ({ href: a.getAttribute('href'), nr: a.dataset.s, naam: a.textContent }));
    log('link in de lijst', info);
    const nr = info.nr !== undefined ? +info.nr : +info.href.slice(3);
    await link.scrollIntoViewIfNeeded(); await link.click(); await p.waitForTimeout(600);
    log('gewone tik', await p.evaluate((nr) => ({ pad: location.pathname, hash: location.hash, kaartOpen: card.classList.contains('open'), kop: document.getElementById('cs').textContent,
      juisteSpeeltuin: cur && cur.id === nr, zelfdePagina: window.zelfdePagina === true, uitlegDicht: !document.getElementById('wOverlay').open, zoom: map.getZoom() }), nr));
    // Ctrl-tik en middelste muisknop: opent er een tabblad, en met welk adres?
    for (const [naam, opties] of [['Ctrl-tik', { modifiers: ['Control'] }], ['middelste muisknop', { button: 'middle' }]]) {
      await p.evaluate(() => { closeCard(); showWhy(); document.querySelector('.wlijst').open = true; });
      await link.scrollIntoViewIfNeeded();
      const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 2500 }).catch(() => null), link.click(opties)]);
      log(naam, tab ? { tabblad: new URL(tab.url() === 'about:blank' ? await tab.waitForURL(/./).then(() => tab.url()) : tab.url()).pathname } : { tabblad: null, hash: await p.evaluate(() => location.hash) });
      if (tab) await tab.close();
    }
    await ctx.close();
    // zonder script: wat ziet een zoekmachine?
    const kaal = await b.newContext({ javaScriptEnabled: false }); const q = await kaal.newPage();
    await q.goto(base + '/meppel/', { waitUntil: 'domcontentloaded' });
    log('zonder script', await q.evaluate(() => { const l = [...document.querySelectorAll('.wlijst li a')].map((a) => a.getAttribute('href'));
      return { links: l.length, eigenAdres: l.filter((h) => /^\/speeltuin\/meppel\/\d+-[a-z0-9-]+\/$/.test(h)).length, hash: l.filter((h) => h.startsWith('#s=')).length, eerste: l[0] }; }));
    log('zonder script, klaarstaande plaats', await (async () => { await q.goto(base + '/aalden/', { waitUntil: 'domcontentloaded' });
      return q.evaluate(() => { const l = [...document.querySelectorAll('.wlijst li a')].map((a) => a.getAttribute('href')); return { links: l.length, hash: l.filter((h) => h.startsWith('#s=')).length }; }); })());
    await kaal.close();
  }
  // ---- 2. /gemeente/ zonder script ----
  {
    const kaal = await b.newContext({ javaScriptEnabled: false }); const q = await kaal.newPage();
    await kaal.route((u) => !u.href.startsWith(base), (r) => r.abort());
    await q.goto(base + '/gemeente/', { waitUntil: 'domcontentloaded' });
    log('/gemeente/ zonder script', await q.evaluate(() => { const i = document.getElementById('inhoud');
      return { woorden: i.innerText.trim().split(/\s+/).filter(Boolean).length, h1: [...i.querySelectorAll('h1')].map((h) => h.textContent), h2: i.querySelectorAll('h2').length, laden: /Laden…/.test(i.innerText) }; }));
    if (uit) await q.screenshot({ path: uit + '/gemeente-zonder-script.png', fullPage: true });
    await kaal.close();
  }
  // ---- 3. vragen en antwoorden ----
  for (const pad of ['/', '/over/']) for (const breed of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: breed, height: 900 } });
    await ctx.route((u) => !u.href.startsWith(base), (r) => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', (e) => fouten.push(pad + ': ' + e.message));
    await p.goto(base + pad, { waitUntil: 'load' });
    const m = await p.evaluate(() => {
      const s = document.querySelector('section.faq'); if (!s) return { blok: false };
      s.querySelectorAll('details').forEach((d) => { d.open = true; });   // sinds 23 dec 2026 staan de antwoorden ingeklapt
      const zicht = [...s.querySelectorAll('h3')].map((h) => [h.innerText.trim(), h.closest('details').querySelector('p').innerText.trim()]);
      const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => JSON.parse(x.textContent)).find((x) => x['@type'] === 'FAQPage');
      const uitLd = ld ? ld.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]) : [];
      const r = s.getBoundingClientRect();
      return { blok: true, vragen: zicht.length, zichtbaar: r.height > 0 && getComputedStyle(s).display !== 'none', gelijkAanJsonLd: JSON.stringify(zicht) === JSON.stringify(uitLd),
        woorden: zicht.map((x) => x[1].split(/\s+/).length), bredeRegel: Math.round(s.querySelector('p').getBoundingClientRect().width), paginaBreedte: document.documentElement.scrollWidth };
    });
    log(`vragen ${pad} ${breed}px`, m);
    if (uit && m.blok) await p.locator('section.faq').screenshot({ path: `${uit}/vragen-${pad === '/' ? 'start' : 'over'}-${breed}.png` });
    await ctx.close();
  }
  log('fouten', fouten); await b.close();
})();
