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
  const ts = Object.entries(p.ts || {}).filter(([k]) => TOESTEL[k]).sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([k, n]) => (n > 1 ? n + ' ' + TOESTEL[k][1] : TOESTEL[k][0]));
  if (ts.length) wat.push('met ' + (ts.length > 1 ? ts.slice(0, -1).join(', ') + ' en ' + ts[ts.length - 1] : ts[0]));
  const titel = `${naam} in ${d.naam} | Speeltuinjacht`;
  const beschrijving = `${naam} in ${d.naam}${wijk}${wat.length ? ': ' + wat.join(', ') : ''}. Bekijk hem op de kaart, met fietsroute, en vink af als jullie er waren. Gratis en zonder account.`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'WebPage', name: naam, url: adres, description: beschrijving, inLanguage: 'nl',
    mainEntity: { '@type': 'Place', name: naam, geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lon },
      address: { '@type': 'PostalAddress', ...(p.s && p.s !== 'Onbekende straat' ? { streetAddress: p.s } : {}), addressLocality: d.naam, addressCountry: 'NL' } },
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Speeltuinjacht', item: url.origin + '/' },
      { '@type': 'ListItem', position: 2, name: d.naam, item: `${url.origin}/${plaats}/` },
      { '@type': 'ListItem', position: 3, name: naam, item: adres }] },
  };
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
    .replace('</head>', `<script>window.SJ_START=${id}</script>\n</head>`);
  // plaatsen die nog niet geopend zijn, hebben geen deelplaatje: dan voegen we het hier toe
  if (!h.includes('property="og:image"')) h = h.replace('</head>', `<meta property="og:image" content="${url.origin}/og-speeltuin/${plaats}/${id}.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n</head>`);
  return new Response(h, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
