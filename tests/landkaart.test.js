// Landelijke kaart per soort (22 dec 2026): rekenwerk uit het sjabloon, en de soorten gelijk aan het filter op de plaatskaart.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const lees=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const blok=/\/\*LANDKAART\*\/([\s\S]*?)\/\*\/LANDKAART\*\//.exec(lees('landkaart_template.html'))[1];
const F=new Function(blok+'; return {afstand,afstandTekst,uitpakken,dichtstbij,getal};')();
test('afstand Meppel naar Zwolle is ruim 20 km',()=>{const m=F.afstand(52.696,6.194,52.512,6.094);assert.ok(m>20000&&m<23000,String(m))});
test('afstand als tekst',()=>{assert.equal(F.afstandTekst(3),'10 m');assert.equal(F.afstandTekst(444),'440 m');assert.equal(F.afstandTekst(1540),'1,5 km')});
test('getallen met punten',()=>{assert.equal(F.getal(980),'980');assert.equal(F.getal(15832),'15.832')});
test('dichtstbijzijnde eerst, met plaats en nummer uit het databestand',()=>{
  const p=F.uitpakken({pl:[['zwolle','Zwolle'],['','Lhee']],p:[[52.51,6.09,'Ver',0,7],[52.70,6.19,'Dichtbij',1,0]]},'bb');
  const l=F.dichtstbij(p,52.696,6.194);
  assert.deepEqual(l.map(x=>x.p.naam),['Dichtbij','Ver']); assert.equal(l[1].p.slug,'zwolle'); assert.equal(l[1].p.id,7); assert.equal(l[0].p.slug,'');
});
test('elke soort op de plaatskaart staat ook op de landelijke kaart, met dezelfde filtersleutel',()=>{
  const gen=/LANDSOORTEN = \{([\s\S]*?)\n\}/.exec(lees('gen_site.py'))[1];
  const land=Object.fromEntries([...gen.matchAll(/'(\w+)':\(.*'(__\w+)'\)/g)].map(m=>[m[1],m[2]]));
  const spel=Object.fromEntries([...lees('template_v2.html').matchAll(/\{key:'(__\w+)'.*?test:p=>p\.t==='(\w+)'\}/g)].map(m=>[m[2],m[1]]));
  assert.ok(Object.keys(spel).length>=10); spel.bos='__bos'; assert.match(gen,/'sp':\('speeltuinen'.*,''\)/);
  assert.deepEqual(land,spel);
  for(const m of gen.matchAll(/'([\w-]+)','__\w+'\)/g))assert.ok(fs.existsSync(path.join(__dirname,'..','iconen/tw',m[1]+'.svg')),m[1]);
});
test('één kleurregel: cijfers in het oranje van de plaatskaart, geen eigen kleur per soort, losse plek uitgezoomd een 1',()=>{
  const t=lees('landkaart_template.html');
  assert.match(t,/\.groep\{[^}]*background:var\(--accent\)/); assert.match(lees('template_v2.html'),/\.grp\{[^}]*background:var\(--accent\)/);
  assert.doesNotMatch(t,/\.sp\.\w+\{/);
  assert.match(t,/cijfer\(1\)/); assert.match(t,/disableClusteringAtZoom:LOS/); assert.match(t,/getZoom\(\)>=LOS/);
});
