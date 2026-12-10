// screenshots en metingen (CLS, LCP, horizontale overloop) op 5 breedtes
const { chromium } = require('playwright-core'); const fs = require('fs');
const [base, out, filterSel, verzSel] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const rapport = [];
  const metric = page => page.evaluate(async () => {
    let cls = 0, lcp = 0;
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    await new Promise(r => setTimeout(r, 200));
    const n = performance.getEntriesByType('navigation')[0], de = document.documentElement;
    return { cls: +cls.toFixed(4), lcp: Math.round(lcp), dcl: Math.round(n.domContentLoadedEventEnd), overflow: Math.max(0, de.scrollWidth - de.clientWidth) };
  });
  for (const w of [320, 390, 768, 1024, 1440]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, isMobile: w < 768, hasTouch: w < 768 });
    await ctx.addInitScript(() => { try { localStorage.setItem('sj-test', '1'); localStorage.setItem('sj-why-gezien', '1'); } catch (e) {} });
    const page = await ctx.newPage();
    const go = async (pad, naam, actie) => {
      await page.goto(base + pad, { waitUntil: 'networkidle' }); await page.waitForTimeout(800);
      const m = await metric(page);
      if (actie) { await actie(); await page.waitForTimeout(700); m.overflowNa = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)); }
      await page.screenshot({ path: `${out}/${w}-${naam}.png` }); rapport.push({ w, naam, ...m });
    };
    await go('/', 'start'); await go('/meppel/', 'kaart'); await go('/meppel/?weergave=lijst', 'lijst'); await go('/meppel/#s=1', 'detail');
    if (filterSel) await go('/meppel/', 'filters', () => page.click(filterSel));
    if (verzSel) await go('/meppel/', 'verzameling', () => page.click(verzSel));
    await go('/over/', 'over'); await go('/steun/', 'helpmee');
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${out}/rapport.json`, JSON.stringify(rapport, null, 1));
  for (const r of rapport) console.log(JSON.stringify(r));
})();
