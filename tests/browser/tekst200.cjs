// 200% tekstgrootte: basisletter op 32px; panelen moeten scrollbaar blijven en de hoofdknop bereikbaar
const { chromium } = require('playwright-core');
(async () => {
  const base = process.argv[2]; const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const w of [390, 1280]) {
    const c = await b.newContext({ viewport: { width: w, height: w < 768 ? 844 : 800 }, isMobile: w < 768, hasTouch: w < 768 });
    await c.addInitScript(() => { localStorage.setItem('sj-why-gezien', '1'); localStorage.setItem('sj-test', '1'); document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }); });
    const p = await c.newPage(); await p.goto(base + '/meppel/', { waitUntil: 'networkidle' });
    const r = {};
    const meet = async naam => { r[naam] = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const de = document.documentElement;
      const uit = { overloopPagina: de.scrollWidth - de.clientWidth };
      if (d) { const pin = d.querySelector('.pin'); const voet = d.querySelector('.pvoet .wGo'); const rd = d.getBoundingClientRect();
        uit.paneelInBeeld = rd.top >= -1 && rd.bottom <= innerHeight + 1; uit.scrollbaar = pin.scrollHeight > pin.clientHeight ? 'ja' : 'past';
        if (voet) { const rv = voet.getBoundingClientRect(); uit.hoofdknopInBeeld = rv.bottom <= innerHeight + 1 && rv.top >= 0; } }
      return uit; }); };
    await p.click('#wkeuze'); await p.waitForTimeout(300); await meet('filters'); await p.keyboard.press('Escape');
    await p.click('#doel'); await p.waitForTimeout(300); await meet('verzameling'); await p.keyboard.press('Escape');
    await p.click('#doel'); await p.click('#vGezin'); await p.waitForTimeout(300); await meet('gezin'); await p.keyboard.press('Escape');   // sinds 23 dec 2026 via Verzameling
    await p.evaluate(() => openCard(P[0])); await p.waitForTimeout(400);
    r.detail = await p.evaluate(() => { const rc = card.getBoundingClientRect(); return { inBeeld: rc.top >= 0 && rc.bottom <= innerHeight + 1, scrollbaar: card.scrollHeight > card.clientHeight, overloopKaart: card.scrollWidth - card.clientWidth }; });
    console.log(w, JSON.stringify(r)); await c.close();
  }
  await b.close();
})();
