// Planner van Speeltuinjacht.
// - Dagelijks om 7 uur: roept het digest-eindpunt aan. Dat mailt op vrijdag het weekoverzicht en op andere dagen alleen bij de rem (verbruik boven 50%).
// - Rond zaterdag, zondag 9:30 en woensdag 12:30: verstuurronde voor het seintje bij speelweer. Het eindpunt controleert
//   zelf of het in Nederland het juiste uur is (de planner draait in UTC, dus zowel zomer- als wintertijd wordt aangeroepen)
//   en verstuurt in porties van 40; hier wordt doorgevraagd tot alles klaar is.
// Secret: STATS_KEY (wrangler secret put STATS_KEY). Handmatig testen: GET /?key=<STATS_KEY> (digest) of /?key=<STATS_KEY>&push=1
const BASIS = 'https://speeltuinjacht.nl';
const PUSH_BASIS = 'https://speeltuinjacht.nl';   // pushmeldingen live sinds 11 sep 2026 (proef liep eerst op proto)

async function pushRonde(env) {
  const log = [];
  let na = '';
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${PUSH_BASIS}/api/stats/push?key=${env.STATS_KEY}&na=${encodeURIComponent(na)}`, { headers: { 'user-agent': 'speeltuinjacht-cron' } });
    let j;
    try { j = await r.json(); } catch (e) { log.push({ status: r.status }); break; }
    log.push({ moment: j.moment, verstuurd: j.verstuurd, weg: j.weg, fout: j.fout, klaar: j.klaar, error: j.error });
    if (!j.ok || !j.moment || j.klaar || !j.na) break;
    na = j.na;
  }
  return log;
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === '0 5 * * *') {
      ctx.waitUntil(fetch(`${BASIS}/api/stats/digest?key=${env.STATS_KEY}`, { headers: { 'user-agent': 'speeltuinjacht-cron' } }));
    } else {
      ctx.waitUntil(pushRonde(env));
    }
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.STATS_KEY || url.searchParams.get('key') !== env.STATS_KEY) return new Response('geen toegang', { status: 403 });
    if (url.searchParams.get('push') === '1') return new Response(JSON.stringify(await pushRonde(env)), { headers: { 'content-type': 'application/json' } });
    const r = await fetch(`${BASIS}/api/stats/digest?key=${env.STATS_KEY}&force=1`, { headers: { 'user-agent': 'speeltuinjacht-cron' } });
    return new Response(await r.text(), { headers: { 'content-type': 'application/json' } });
  },
};
