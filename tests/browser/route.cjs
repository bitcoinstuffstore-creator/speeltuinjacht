// kernroute met het toetsenbord: lijst > detail > gezichtje (bezoek en oordeel) > dubbel tikken > ongedaan maken > Escape.
// Schrijft één oordeel op plek 112 in Meppel en draait het daarna terug. Alleen tegen proto of lokaal draaien.
const { chromium } = require('playwright-core');
(async () => {
  const base = process.argv[2]; const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('sj-test')) { localStorage.setItem('sj-test', '1'); localStorage.setItem('sj-why-gezien', '1'); localStorage.setItem('sj-meppel-r5', '1'); } } catch (e) {} });
  const p = await ctx.newPage(); const fouten = [], posts = [];
  p.on('pageerror', e => fouten.push(e.message));
  p.on('request', r => { if (r.method() !== 'GET' && /\/api\//.test(r.url()) && !/\/api\/stats/.test(r.url())) posts.push(r.method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '') + ' ' + (r.postData() || '').slice(0, 40)); });
  await p.goto(base + '/meppel/?weergave=lijst', { waitUntil: 'networkidle' });
  const st = () => p.evaluate(() => ({ plek: JSON.parse(localStorage.getItem('sj-meppel') || '{}')[cur && cur.id], melding: document.getElementById('melding').innerText.replace(/\n/g, ' | '), focus: (document.activeElement.dataset.r ? 'gezichtje ' + document.activeElement.dataset.r : document.activeElement.id || document.activeElement.className) }));
  const log = (t, x) => console.log(t.padEnd(28), JSON.stringify(x));
  await p.focus('.lrij'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  log('Enter op lijstrij', await st());
  for (let i = 0; i < 14; i++) { await p.keyboard.press('Tab'); if (await p.evaluate(() => document.activeElement.dataset.r)) break; }
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  log('Enter op gezichtje 4', await st());
  const voor = posts.length;
  await p.evaluate(() => { const b = document.querySelector('.rtrack [data-r="5"]'), x = b.getBoundingClientRect().x + 5; for (let i = 0; i < 2; i++) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, button: 0 })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x })); } });
  await p.waitForTimeout(1500);
  log('dubbel tikken: verzoeken', posts.slice(voor)); log('na gezichtje 5', await st());
  const k = await p.$('#melding button'); if (k) { await k.click(); await p.waitForTimeout(1500); log('na Ongedaan maken', await st()); }
  // en de rest terug: bezoek weghalen, dan haalt de site ook het gezichtje weg (geen losse stem meer)
  await p.click('#cb'); await p.waitForTimeout(1500); log('bezoek weggehaald', await st());
  await p.focus('#cs'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  log('Escape', await p.evaluate(() => ({ open: card.classList.contains('open'), focus: document.activeElement.className || document.activeElement.id })));
  log('alle verzoeken', posts); log('fouten', fouten); await b.close();
})();
