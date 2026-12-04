// Deelplaatje per speeltuin (25 nov 2026, advies Fable spoor A, akkoord Mario voor proto): de luchtfoto van PDOK
// (Beeldmateriaal.nl, CC BY 4.0) rond de speeltuin, 1200 x 630, ongeveer 120 x 63 meter. Adres: /og-speeltuin/<plaats>/<nr>.jpg
// We bewaren niets zelf: PDOK levert het beeld, Cloudflare houdt het 30 dagen in de cache.
const PDOK = 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0';

export async function onRequest({ request, env, params, waitUntil }) {
  const url = new URL(request.url);
  const delen = Array.isArray(params.path) ? params.path : String(params.path || '').split('/');
  const plaats = delen[0] || '';
  const m = /^(\d+)\.jpg$/.exec(delen[1] || '');
  const terug = () => env.ASSETS.fetch(new URL(`/og/${/^[a-z0-9-]+$/.test(plaats) ? plaats : 'home'}.png`, url));
  if (!/^[a-z0-9-]+$/.test(plaats) || !m) return terug();
  const cache = caches.default;
  const sleutel = new Request(url.origin + url.pathname);
  const bewaard = await cache.match(sleutel);
  if (bewaard) return bewaard;
  const dr = await env.ASSETS.fetch(new URL(`/${plaats}/data.json`, url));
  if (!dr.ok) return terug();
  const p = ((await dr.json()).speeltuinen || []).find((x) => x.id === +m[1]);
  if (!p) return terug();
  const dy = 31.5 / 111000, dx = 60 / (111000 * Math.cos(p.lat * Math.PI / 180));
  const bbox = [p.lat - dy, p.lon - dx, p.lat + dy, p.lon + dx].map((v) => v.toFixed(7)).join(',');
  const bron = `${PDOK}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Actueel_orthoHR&STYLES=&CRS=EPSG:4326&BBOX=${bbox}&WIDTH=1200&HEIGHT=630&FORMAT=image/jpeg`;
  let r;
  try { r = await fetch(bron, { headers: { 'User-Agent': 'speeltuinjacht.nl deelplaatje' } }); } catch (e) { return terug(); }
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/jpeg')) return terug();
  const uit = new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=2592000' } });
  waitUntil(cache.put(sleutel, uit.clone()));
  return uit;
}
