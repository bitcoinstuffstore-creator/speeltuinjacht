// Kort adres voor een jacht met groepscode (26 nov 2026, advies Fable spoor C): speeltuinjacht.nl/j/K7Q2P9 is over te typen
// van papier en stuurt door naar de kaart van de plaats met ?jacht=CODE (de kaartpagina doet de rest). Onbekend: naar /scholen/.
export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const code = String(Array.isArray(params.path) ? params.path[0] : params.path || '').toUpperCase();
  if (/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
    const doc = await env.SJDATA.get('jacht:' + code, 'json');
    if (doc && /^[a-z0-9-]{2,30}$/.test(doc.p)) return Response.redirect(`${url.origin}/${doc.p}/?jacht=${code}&bron=school`, 302);
  }
  return Response.redirect(`${url.origin}/scholen/`, 302);
}
