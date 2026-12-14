// Eigen adres per speeltuin (25 nov 2026, advies Fable spoor A): /speeltuin/<plaats>/<nummer>-<naam>/
// Er zijn ruim 28.000 speeltuinen en Pages staat maar 20.000 bestanden toe, dus deze pagina's worden niet gebouwd maar hier
// gemaakt: de kaartpagina van de plaats, met een eigen titel, omschrijving, deelvoorbeeld en gegevens voor zoekmachines,
// en de speeltuin opent meteen (window.SJ_START). Een verkeerde of oude naam in het adres stuurt door naar de juiste;
// een onbekend nummer gaat naar de kaart van de plaats. Zelfde slugify als gen_site.py (sitemap) en de deelknop.
const GROOTTE = { 1: 'klein buurtplekje', 2: 'middelgrote speeltuin', 3: 'grote speeltuin' };
// [een, meer]; hooguit 4 in de omschrijving, de meeste eerst
const TOESTEL = { swing: ['een schommel', 'schommels'], basketswing: ['een nestschommel', 'nestschommels'], slide: ['een glijbaan', 'glijbanen'],
  climbingframe: ['een klimrek', 'klimrekken'], structure: ['een speeltoestel', 'speeltoestellen'], seesaw: ['een wip', 'wippen'],
  springy: ['een veerwip', 'veerwippen'], roundabout: ['een draaimolen', 'draaimolens'], horizontal_bar: ['een duikelrek', 'duikelrekken'],
  trampoline: ['een trampoline', "trampolines"], sandpit: ['een zandbak', 'zandbakken'], playhouse: ['een speelhuisje', 'speelhuisjes'],
  climbingwall: ['een klimwand', 'klimwanden'], zipwire: ['een kabelbaan', 'kabelbanen'], climbing_net: ['een klimnet', 'klimnetten'],
  water: ['water om mee te spelen', 'water om mee te spelen'] };

/*SLUG*/
function slugify(t) {
  return String(t || '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}
function speeltuinNaam(p) {
  return (p.n || p.nm || (p.s && p.s !== 'Onbekende straat' ? 'Speeltuin ' + p.s : 'Speeltuin zonder straatnaam')) + (p.o ? ' (' + p.o + ')' : '');
}
/*/SLUG*/
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/*INFO*/
// Eigen inhoud per speeltuinpagina (4 dec 2026): zonder dit ziet Google 19.000 pagina's met dezelfde app-tekst.
// Een blok in de detailkaart met wat er staat en de speeltuinen in de buurt, als gewone HTML.
function afstand(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}
function fmtAfstand(m) { return m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'; }
function opsomming(l) { return l.length > 1 ? l.slice(0, -1).join(', ') + ' en ' + l[l.length - 1] : (l[0] || ''); }
function toestellen(p, max) {
  return Object.entries(p.ts || {}).filter(([k]) => TOESTEL[k]).sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([k, n]) => (n > 1 ? n + ' ' + TOESTEL[k][1] : TOESTEL[k][0]));
}
function overTekst(p, d) {
  const naam = speeltuinNaam(p);
  const wijk = p.w && p.w !== d.naam && !p.t ? ` in de wijk ${p.w}` : '';
  const straat = p.s && p.s !== 'Onbekende straat' && !naam.includes(p.s) ? `, aan de ${p.s}` : '';
  let over = `${naam} ligt${wijk} in ${d.naam}${straat}.`;
  const ts = toestellen(p, 6);
  const m2 = p.m2 > 50 ? ` van ongeveer ${(Math.round(p.m2 / 10) * 10).toLocaleString('nl-NL')} m²` : '';
  if (p.g) over += ` Het is een ${GROOTTE[p.g]}${m2}${ts.length ? ' met ' + opsomming(ts) : ''}.`;
  else if (ts.length) over += ` Er is ${opsomming(ts)}.`;
  return over;
}
// Eén alinea die op zichzelf te lezen is (AEO, 14 dec 2026). De scan vond op een speeltuinpagina vijf eigen woorden
// ("Speeltuin Tulpenstraat ligt in Meppel."); de rest was de tekst van de plaatspagina. Deze alinea zegt alles wat de
// gegevens van deze ene speelplek echt bevatten: ligging, grootte en toestellen (overTekst), kenmerken uit OpenStreetMap,
// de dichtstbijzijnde speeltuin en hoeveel speeltuinen de wijk en de plaats tellen. Ontbreekt een gegeven, dan vervalt
// de zin: de alinea wordt dan korter, er komt geen opvulling voor in de plaats. Rond de 60 woorden is het genoeg.
const ALINEA_MAX = 62;
const woorden = (t) => t.split(/\s+/).filter(Boolean).length;
function datumGewijzigd(p, d) {
  // gw komt uit gen_site.py (gewijzigd.json): {p: datum van de plaatspagina, s: {datum: [nummers]}}
  for (const [datum, nrs] of Object.entries((d.gw && d.gw.s) || {})) if (nrs.includes(p.id)) return datum;
  return null;
}
function alinea(p, d) {
  const zinnen = [overTekst(p, d)];
  const erbij = (z) => { if (z && woorden(zinnen.join(' ') + ' ' + z) <= ALINEA_MAX) zinnen.push(z); };
  const alle = (d.speeltuinen || []).filter((q) => !q.weg);
  const speeltuinen = alle.filter((q) => !q.t);
  const e = p.e || {}, ts = p.ts || {};
  if (p.t) {
    if (p.w && p.w !== 'Extra') erbij(`Op de kaart staat deze plek in de categorie ${p.w}.`);
  } else {
    // kenmerken die nog niet bij de toestellen staan (zelfde regel als de kaart: zandbak, water en kabelbaan niet dubbel)
    const eig = [];
    if (e.zb && !ts.sandpit) eig.push('een zandbak');
    if (e.wa && !ts.water) eig.push('water');
    if (e.kb && !ts.zipwire) eig.push('een kabelbaan');
    if (e.bk) eig.push('een bankje');
    if (eig.length) erbij(`Er is ${toestellen(p, 6).length ? 'ook ' : ''}${opsomming(eig)}.`);
    if (p.b) erbij('Deze plek staat op de kaart als speelbos.');
    if (e.rs) erbij('Volgens OpenStreetMap is de speeltuin bereikbaar met een rolstoel.');
    if (p.nieuw) erbij('Deze plek is aangedragen door een ouder en na bevestiging op de kaart gezet.');
  }
  const buur = speeltuinen.filter((q) => q.id !== p.id).map((q) => [afstand(p, q), q]).sort((a, b) => a[0] - b[0])[0];
  if (buur) erbij(`De dichtstbijzijnde ${p.t ? '' : 'andere '}speeltuin is ${speeltuinNaam(buur[1])}, op ${fmtAfstand(buur[0])}.`);
  const n = d.n || speeltuinen.length;
  const inWijk = !p.t && p.w && p.w !== d.naam ? speeltuinen.filter((q) => q.w === p.w).length : 0;
  if (inWijk >= 2 && n > inWijk) erbij(`In ${p.w} staan ${inWijk} speeltuinen op de kaart van Speeltuinjacht, in heel ${d.naam} ${n}.`);
  else if (n >= 2) erbij(`In ${d.naam} staan ${n} speeltuinen op de kaart van Speeltuinjacht.`);
  return zinnen.join(' ');
}
// Titel van de pagina (AEO, 14 dec 2026): de scan mat 49 tekens waar 50 tot 60 gangbaar is. Is er ruimte, dan komt erbij
// wat de pagina biedt; de langste vorm die binnen de 60 tekens past wint. Een lange naam blijft zoals hij was.
function paginaTitel(naam, plaats) {
  const vormen = [': kaart en fietsroute', ' op de kaart', ': kaart', ''].map((t) => `${naam} in ${plaats}${t} | Speeltuinjacht`);
  return vormen.find((t) => t.length <= 60) || vormen[vormen.length - 1];
}
// Beschrijving voor zoekmachines (AEO, 14 dec 2026): tot ongeveer 155 tekens, opgebouwd uit hele zinsdelen en nooit afgekapt.
// Past de volledige vorm niet, dan vervalt eerst de fietsroute in het slot, dan wat er staat, dan de wijk.
function paginaBeschrijving(wie, wijk, wat) {
  const lang = '. Bekijk hem op de kaart, met fietsroute, en vink af als jullie er waren. Gratis en zonder account.';
  const kort = '. Bekijk hem op de kaart en vink af als jullie er waren. Gratis en zonder account.';
  const vormen = [wie + wijk + wat + lang, wie + wijk + wat + kort, wie + wijk + lang, wie + wijk + kort, wie + lang, wie + kort];
  return vormen.find((t) => t.length <= 155) || vormen[vormen.length - 1];
}
function infoBlok(p, d, plaats) {
  const e = esc, over = alinea(p, d);
  const alle = d.speeltuinen || [];
  const buren = alle.filter((q) => q.id !== p.id && !q.weg).map((q) => [afstand(p, q), q]).sort((a, b) => a[0] - b[0]).slice(0, 5);
  const li = buren.map(([m, q]) => `<li><a href="/speeltuin/${plaats}/${q.id}-${slugify(speeltuinNaam(q))}/">${e(speeltuinNaam(q))}</a> <small>${fmtAfstand(m)}</small></li>`).join('');
  return `<div class="sec stinfo" id="stInfo" data-id="${p.id}">` +
    `<h3>Over deze speeltuin</h3><p>${e(over)}</p>` +
    (li ? `<h3>In de buurt</h3><ul>${li}</ul>` : '') +
    `<p><a href="/${plaats}/">Alle ${d.n || alle.filter((q) => !q.t).length} speeltuinen in ${e(d.naam)}</a></p></div>`;
}
/*/INFO*/

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const delen = Array.isArray(params.path) ? params.path : String(params.path || '').split('/');
  const plaats = delen[0] || '';
  if (!/^[a-z0-9-]+$/.test(plaats)) return Response.redirect(new URL('/', url), 302);
  const m = /^(\d+)(?:-|$)/.exec(delen[1] || '');
  if (!m) return Response.redirect(new URL(`/${plaats}/`, url), 302);
  const id = +m[1];
  const [dr, hr] = await Promise.all([
    env.ASSETS.fetch(new URL(`/${plaats}/data.json`, url)),
    env.ASSETS.fetch(new URL(`/${plaats}/`, url)),
  ]);
  if (!dr.ok || !hr.ok) return Response.redirect(new URL('/', url), 302);
  const d = await dr.json();
  const p = (d.speeltuinen || []).find((x) => x.id === id);
  if (!p) return Response.redirect(new URL(`/${plaats}/`, url), 302);
  const naam = speeltuinNaam(p);
  const juist = `/speeltuin/${plaats}/${id}-${slugify(naam)}/`;
  if (url.pathname !== juist) return Response.redirect(new URL(juist + url.search, url), 301);

  const adres = url.origin + juist;
  const wijk = p.w && p.w !== d.naam && !p.t ? `, wijk ${p.w}` : '';
  const wat = [];
  if (p.g) wat.push(GROOTTE[p.g]);
  const ts = toestellen(p, 4);
  if (ts.length) wat.push('met ' + (ts.length > 1 ? ts.slice(0, -1).join(', ') + ' en ' + ts[ts.length - 1] : ts[0]));
  const titel = paginaTitel(naam, d.naam);
  const beschrijving = paginaBeschrijving(`${naam} in ${d.naam}`, wijk, wat.length ? ': ' + wat.join(', ') : '');
  const ld = {
    '@context': 'https://schema.org', '@type': 'WebPage', name: naam, url: adres, description: beschrijving, inLanguage: 'nl',
    mainEntity: { '@type': 'Place', name: naam, description: alinea(p, d),
      containedInPlace: { '@type': 'City', name: d.naam, url: `${url.origin}/${plaats}/` }, geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lon },
      address: { '@type': 'PostalAddress', ...(p.s && p.s !== 'Onbekende straat' ? { streetAddress: p.s } : {}), addressLocality: d.naam, addressCountry: 'NL' } },
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Speeltuinjacht', item: url.origin + '/' },
      { '@type': 'ListItem', position: 2, name: d.naam, item: `${url.origin}/${plaats}/` },
      { '@type': 'ListItem', position: 3, name: naam, item: adres }] },
  };
  const gewijzigd = datumGewijzigd(p, d);
  if (gewijzigd) ld.dateModified = gewijzigd;
  let h = await hr.text();
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(titel)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(beschrijving)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${esc(adres)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(naam + ' in ' + d.naam)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(beschrijving)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${esc(adres)}">`)
    // deelplaatje: luchtfoto van PDOK rond deze speeltuin (functions/og-speeltuin); de maten 1200 x 630 blijven gelijk
    .replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${url.origin}/og-speeltuin/${plaats}/${id}.jpg">\n<meta property="og:image:alt" content="${esc('Luchtfoto van ' + naam)}">`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
    .replace('</head>', `<script>window.SJ_START=${id}</script>\n</head>`)
    // de kop van de pagina is deze speeltuin; zichtbaar blijft de plaatsnaam in de balk
    .replace(/<h1>([^<]*)<\/h1>/, (_, pl) => `<h1><span class="sr">${esc(naam)} in </span>${pl}</h1>`)
    // detailkaart al gevuld in de HTML (het script zet bij openen dezelfde tekst)
    .replace('<h2 id="cs" tabindex="-1"></h2>', `<h2 id="cs" tabindex="-1">${esc(naam)}</h2>`)
    .replace('<div class="wk" id="cw"></div>', `<div class="wk" id="cw">${p.w ? esc(p.t ? p.w : 'Wijk ' + p.w) : ''}</div>`)
    .replace('<div class="sec stinfo" id="stInfo" hidden></div>', () => infoBlok(p, d, plaats));
  // plaatsen die nog niet geopend zijn, hebben geen deelplaatje: dan voegen we het hier toe
  if (!h.includes('property="og:image"')) h = h.replace('</head>', `<meta property="og:image" content="${url.origin}/og-speeltuin/${plaats}/${id}.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n</head>`);
  return new Response(h, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
