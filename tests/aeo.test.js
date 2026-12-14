// AEO (14 dec 2026, na de scan van de live site): wat de schakelaar AEO in gen_site.py doet, en dat AEO=0 de oude bouw geeft.
// De browsercontrole (tik in de lijst, zonder script) staat in tests/browser/aeo.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const lees = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const gen = lees('gen_site.py');
const kaart = lees('template_v2.html');
// zelfde regel als blok() in gen_site.py: aan = alleen de merktekens weg, uit = het hele blok weg
const blok = (h, naam, aan) => aan ? h.replace(new RegExp('/\\*/?' + naam + '\\*/|<!--/?' + naam + '-->', 'g'), '')
  : h.replace(new RegExp('/\\*' + naam + '\\*/[\\s\\S]*?/\\*/' + naam + '\\*/', 'g'), '').replace(new RegExp('<!--' + naam + '-->[\\s\\S]*?<!--/' + naam + '-->', 'g'), '');
const bouw = (h, aeo) => blok(h, 'AEO', aeo);

test('schakelaar AEO staat standaard aan en is met AEO=0 uit te zetten', () => {
  assert.ok(gen.includes("AEO = os.environ.get('AEO','1') == '1'   # 14 dec 2026, gebouwd op verzoek van Mario na de AEO-scan"));
  assert.ok(gen.includes("h=blok(h,'AEO',AEO)"), 'blokken /*AEO*/ in de kaartpagina vervallen met AEO=0');
});

test('speeltuinlijst: echt adres met het nummer in data-s, alleen in een geopende plaats', () => {
  assert.ok(gen.includes("eigen_adres=AEO and SPEELTUIN_ADRES and not g.get('verborgen')"));
  assert.ok(gen.includes(`if eigen_adres: return '<li><a href="%s" data-s="%d">%s</a></li>' % (_adres(p), p['id'], _esc(_naam(p)))`));
  assert.ok(gen.includes(`return '<li><a href="#s=%d">%s</a></li>' % (p['id'], _esc(_naam(p)))`), 'zonder AEO en in klaarstaande plaatsen blijft #s=N');
  // hetzelfde adres als in sitemap-speeltuinen.xml en in functions/speeltuin
  assert.ok(gen.includes(`def _adres(p): return f"/speeltuin/{g['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/"`));
  assert.ok(gen.includes(`sp_urls.append(f"{BASE_URL}/speeltuin/{g_['slug']}/{p['id']}-{slugify(speeltuin_naam(p))}/")`));
  assert.ok(gen.includes(`"url":(BASE_URL+_adres(p) if eigen_adres else f"{BASE_URL}/{g['slug']}/#s={p['id']}")`), 'ItemList in de JSON-LD volgt de lijst');
});

test('tik in de lijst: het spel opent de speeltuin zelf, Ctrl/Cmd/Shift laat de browser het echte adres volgen', () => {
  const nieuw = bouw(kaart, true), oud = bouw(kaart, false);
  const stuk = (h) => h.slice(h.indexOf("document.querySelector('.wlijst').addEventListener"), h.indexOf('// eigen adres per speeltuin (/speeltuin/'));
  assert.ok(stuk(nieuw).includes("const eigen=e.target.closest('a[data-s]');"));
  assert.ok(stuk(nieuw).includes("if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;"));
  assert.ok(stuk(nieuw).includes("const q=P.find(x=>x.id===+eigen.dataset.s); if(!q)return;"));
  // wat er daarna gebeurt is voor beide gelijk: uitleg dicht, #s= in het adres, kaart naar de speeltuin, detailkaart open
  assert.ok(stuk(nieuw).includes("hideWhy(); history.replaceState(null,'',location.pathname+location.search+'#s='+q.id);\n    map.setView([q.lat,q.lon],17); openCard(q);"));
  for (const h of [nieuw, oud]) assert.ok(stuk(h).includes("hideWhy(); history.replaceState(null,'',location.pathname+location.search+'#s='+p.id);\n  map.setView([p.lat,p.lon],17); openCard(p);"));
  // AEO=0: letterlijk de code van voor 14 dec 2026
  assert.ok(stuk(oud).includes(`{\n  const a=e.target.closest('a[href^="#s="]'); if(!a)return; e.preventDefault();\n  const p=P.find(x=>x.id===+a.getAttribute('href').slice(3)); if(!p)return;\n  hideWhy();`));
  assert.ok(!stuk(oud).includes('data-s') && !/AEO/.test(stuk(oud)));
});
