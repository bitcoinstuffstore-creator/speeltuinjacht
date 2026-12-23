// Duidelijker en logischer (23 december 2026): menu, dichtstbijzijnde speeltuin, kop van de lijst en ingeklapte vragen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lees = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const spel = lees('template_v2.html'), kop = lees('huisstijl.html'), gen = lees('gen_site.py'), start = lees('landing_template_v2.html');

test('menu: Kaart gaat naar een kaart en niet naar de startpagina', () => {
  assert.match(kop, /<nav aria-label="Hoofdmenu"><a href="\/kaart\/" class="naarkaart">Kaart<\/a>/);
  assert.ok(!/<nav aria-label="Hoofdmenu">[\s\S]*?href="\/"[\s\S]*?<\/nav>/.test(kop), 'geen menu-item naar de startpagina: dat is het logo');
  assert.ok(gen.includes("huisstijl(h,'/kaart/',spel=True)"), 'op een plaatskaart is Kaart het actieve onderdeel');
});

// het script achter het menu, met een nagebootst toestel
function menu(opgeslagen, actief) {
  const code = /<script>([\s\S]*?)<\/script>/.exec(kop)[1];
  const k = { href: '/kaart/', attr: actief ? { 'aria-current': 'page' } : {}, hasAttribute(n) { return n in this.attr; }, setAttribute(n, v) { this.attr[n] = v; } };
  const terug = { href: '/', textContent: '\u2039 Naar de startpagina' };
  const document = { querySelector: () => k, querySelectorAll: () => [terug], addEventListener: (_, f) => f() };
  new Function('localStorage', 'document', code)({ getItem: () => opgeslagen }, document);
  return { k, terug };
}
test('menu en terugknop onthouden de plaats die het laatst open was', () => {
  const { k, terug } = menu('{"s":"meppel","n":"Meppel"}');
  assert.equal(k.href, '/meppel/');
  assert.equal(terug.href, '/meppel/');
  assert.equal(terug.textContent, '\u2039 Terug naar Meppel');
});
test('zonder plaats, of met iets vreemds in de opslag, blijft alles zoals het in de pagina staat', () => {
  for (const w of [null, '{}', 'x', '{"s":"//kwaad.nl","n":"Kwaad"}', '{"s":"meppel"}']) {
    const { k, terug } = menu(w);
    assert.equal(k.href, '/kaart/', String(w));
    assert.equal(terug.href, '/', String(w));
  }
});
test('op de kaart zelf blijft het actieve menu-item staan zoals het is', () => {
  assert.equal(menu('{"s":"meppel","n":"Meppel"}', true).k.href, '/kaart/');
});
test('de laatste plaats wordt pas onthouden nadat de eerste dag is vastgelegd, anders lijkt elk nieuw toestel oud', () => {
  const eerst = spel.indexOf("localStorage.setItem('sj-eerst'"), plaats = spel.indexOf("localStorage.setItem('sj-plaats'");
  assert.ok(eerst > 0 && plaats > eerst);
});

const lijstKop = new Function(/function lijstKop\([\s\S]*?\n\}/.exec(spel)[0] + ' return lijstKop;')();
test('kop van de lijst is een gewone zin', () => {
  assert.equal(lijstKop('', 111, 19, 0), '111 speeltuinen en 19 andere plekken');
  assert.equal(lijstKop('', 111, 19, 5), '111 speeltuinen en 19 andere plekken, 5 bezocht');
  assert.equal(lijstKop('Wijk Oosterboer', 1, 1, 1), 'Wijk Oosterboer: 1 speeltuin en 1 andere plek, 1 bezocht');
  assert.equal(lijstKop('Basketbal', 0, 5, 0), 'Basketbal: 5 plekken');
  assert.equal(lijstKop('Bewaard', 0, 0, 0), 'Bewaard: geen plekken');
});

test('de uitleg bij de eerste speeltuin verwijst niet naar een knop die er op de telefoon niet is', () => {
  const hint = /<p class="keHint"[\s\S]*?<\/p>/.exec(spel)[0];
  assert.ok(!hint.includes('Meer onder'));
  assert.ok(hint.includes('id="keMeer"'));
});
test('op de telefoon is Andere plaats even breed als de andere panelen', () => {
  assert.match(spel, /@media \(min-width:561px\)\{dialog\.paneel\.smal\{/);
});
test('afstanden met een komma', () => {
  const f = new Function(/function fmtDist\([\s\S]*?\n/.exec(spel)[0] + ' return fmtDist;')();
  assert.equal(f(1234), '1,2 km');
  assert.equal(f(263), '260 m');
});
test('vragen op de startpagina staan ingeklapt, met dezelfde tekst als in de JSON-LD', () => {
  assert.ok(gen.includes("vragen_vouw(aeo_ld(landing,'/'))"), 'eerst de JSON-LD uit de vragen halen, dan pas inklappen');
  assert.ok(start.includes('<section class="faq" id="vragen">'));
});
test('de lege sterknop leent niet de stijl van een lege lijst (.leeg heeft marges van 1,5 rem)', () => {
  assert.ok(spel.includes("bk.classList.toggle('nul',!n)"));
  assert.ok(!/bewK\.leeg/.test(spel));
});
test('richtkruis: de kaart schuift al bij de eerste tik naar jullie plek, behalve als je ergens anders bent', () => {
  const klik = /document\.getElementById\('zloc'\)\.onclick=\(\)=>\{[\s\S]*?\n\};/.exec(spel)[0];
  assert.ok(klik.includes('kruisWacht=true'));
  assert.ok(spel.includes('if(kruisWacht){kruisWacht=false;if(!elders())map.setView([me.lat,me.lon],16)}'));
  assert.ok(spel.includes('nearWacht=kruisWacht=false'), 'mislukt de locatie, dan blijft er niets hangen');
});
test('ben je ergens anders, dan zegt de knop dat; je gaat pas naar een andere kaart na een eigen tik', () => {
  assert.ok(spel.includes('Jullie zijn nu niet in ${SJ.plaats}'));
  assert.ok(spel.includes('if(nearWacht){nearWacht=false;if(!elders())dichtstbijToon()}'));
  assert.ok(spel.includes('<span class="sr" id="nearZeg" role="status"></span>'));
});
