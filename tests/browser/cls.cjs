// welke elementen verspringen tijdens het laden: node cls.cjs <url> <breedte>
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await (await b.newContext({ viewport: { width: +process.argv[3], height: 900 } })).newPage();
  await p.addInitScript(() => { window.__ls = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__ls.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), src: e.sources.map(s => s.node ? (s.node.nodeName + '#' + (s.node.id || '') + '.' + (typeof s.node.className === 'string' ? s.node.className : '')).slice(0, 50) + ' y ' + Math.round(s.previousRect.y) + '>' + Math.round(s.currentRect.y) + ' h ' + Math.round(s.previousRect.height) + '>' + Math.round(s.currentRect.height) : '?') }); }).observe({ type: 'layout-shift', buffered: true }); });
  await p.goto(process.argv[2], { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  console.log(JSON.stringify(await p.evaluate(() => window.__ls), null, 1)); await b.close();
})();
