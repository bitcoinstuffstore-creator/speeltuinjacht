// maat van Nunito en Fredoka ten opzichte van Arial, voor de @font-face 'fallback' met size-adjust
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage();
  await p.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Nunito:ital,wght@0,400;0,700;0,800;1,400&display=swap"><p style="font:400 16px Nunito">x</p><p style="font:600 16px Fredoka">x</p><p style="font:800 16px Nunito">x</p>`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1500);
  console.log(JSON.stringify(await p.evaluate(() => {
    const t = 'Welke speeltuin ontdekken jullie vandaag? Vind een speelplek, ga samen op pad en verzamel jullie bezoeken. Gratis, zonder account. 0123456789';
    const c = document.createElement('canvas').getContext('2d');
    const m = f => { c.font = f; const x = c.measureText(t); return { w: x.width, a: x.fontBoundingBoxAscent, d: x.fontBoundingBoxDescent }; };
    const out = {};
    for (const [n, f, fb] of [['nunito400', '400 100px Nunito', '400 100px Arial'], ['nunito800', '800 100px Nunito', '700 100px Arial'], ['fredoka600', '600 100px Fredoka', '700 100px Arial']]) {
      const a = m(f), z = m(fb), sa = a.w / z.w;
      out[n] = { sizeAdjust: (sa * 100).toFixed(2) + '%', ascent: (a.a / sa).toFixed(2) + '%', descent: (a.d / sa).toFixed(2) + '%', geladen: document.fonts.check(f) };
    }
    return out;
  }), null, 1)); await b.close();
})();
