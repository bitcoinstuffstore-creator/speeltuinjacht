// LCP herhaald meten met een koude cache: node lcp.cjs <url> <breedte> <keren>
const { chromium } = require('playwright-core');
(async () => {
  const [url, w, n] = [process.argv[2], +process.argv[3], +process.argv[4] || 5]; const uit = [];
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (let i = 0; i < n; i++) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, isMobile: w < 768 });
    await ctx.addInitScript(() => { try { localStorage.setItem('sj-test', '1'); localStorage.setItem('sj-why-gezien', '1'); } catch (e) {} });
    const p = await ctx.newPage(); await p.goto(url, { waitUntil: 'networkidle' });
    uit.push(await p.evaluate(() => new Promise(r => new PerformanceObserver(l => { const e = l.getEntries(); r(Math.round(e[e.length - 1].startTime)); }).observe({ type: 'largest-contentful-paint', buffered: true }))));
    await ctx.close();
  }
  uit.sort((a, b) => a - b); console.log(url, w, 'mediaan', uit[uit.length >> 1], JSON.stringify(uit)); await b.close();
})();
