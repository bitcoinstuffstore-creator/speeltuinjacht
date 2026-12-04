/* Plaatskiezer (bouwbrief UI 8 okt 2026): één zoekveld met suggesties, voor de startpagina en voor 'Andere plaats'
   in het spel. Combobox volgens ARIA 1.2: pijltjes kiezen, Enter opent de gekozen suggestie, Escape sluit de lijst,
   een klik opent meteen. De plaatsen komen uit /plaatsen.json (dezelfde index als de landkaart).
   De zuivere functies (norm, matches, label, zoek) staan los, zodat tests/plaatskies.test.js ze kan nalopen.
   LET OP: /lib/ wordt 30 dagen bewaard. Na elke wijziging hier ?v= ophogen in landing_template_v2.html en template_v2.html
   (nu v=3, 25 nov 2026), anders zoeken terugkerende bezoekers met de oude versie. */
(function (g) {
  'use strict';
  function norm(s) {
    return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/\s*\(.*\)$/, '').replace(/[-'’.]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // hoe vaak een naam voorkomt: bij dubbele namen zetten we de gemeente erbij
  function dubbel(P) { const t = {}; for (const p of P) t[p.naam] = (t[p.naam] || 0) + 1; return t; }
  function label(p, P, tel) { tel = tel || dubbel(P); return p.naam + (p.gemeente && tel[p.naam] > 1 ? ' (' + p.gemeente + ')' : ''); }
  // volgorde: precies gelijk, dan begint ermee, dan een woord begint ermee ('ham' vindt 'Den Ham'); daarbinnen
  // eerst de plaatsen die al open zijn en dan de grootste. Hooguit max suggesties.
  function matches(P, q, max) {
    q = norm(q); if (q.length < 2) return [];
    const uit = [];
    // p.a is de officiële naam als de plaats onder een roepnaam staat ('s-Gravenhage bij Den Haag); beide vinden hem
    const rang = n => n === q ? 0 : n.startsWith(q) ? 1 : (' ' + n).includes(' ' + q) ? 2 : -1;
    for (const p of P) {
      const r1 = rang(norm(p.naam)), r2 = p.a ? rang(norm(p.a)) : -1;
      const r = r1 < 0 ? r2 : r2 < 0 ? r1 : Math.min(r1, r2);
      if (r >= 0) uit.push([r, p]);
    }
    uit.sort((a, b) => a[0] - b[0] || (b[1].live ? 1 : 0) - (a[1].live ? 1 : 0) || (b[1].n || 0) - (a[1].n || 0) || a[1].naam.localeCompare(b[1].naam, 'nl'));
    return uit.slice(0, max || 8).map(x => x[1]);
  }
  // getypte tekst naar één plaats: hoofdletters, spaties en '(gemeente)' maken niet uit
  function zoek(P, tekst) {
    const t = String(tekst || ''), n = norm(t), gm = /\(([^)]+)\)\s*$/.exec(t);
    const gelijk = P.filter(p => norm(p.naam) === n || (p.a && norm(p.a) === n));
    if (gm) { const x = gelijk.find(p => norm(p.gemeente) === norm(gm[1])); if (x) return x; }
    return gelijk.sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0) || (b.n || 0) - (a.n || 0))[0] || null;
  }
  let laden = null;
  function laad() {
    if (!laden) laden = Promise.all([
      fetch('/plaatsen.json').then(r => r.json()).catch(() => []),
      // plaatsen die bezoekers net openden tellen meteen als open (zonder nieuwe sitebouw)
      fetch('/api/plaatsen').then(r => r.ok ? r.json() : []).catch(() => []),
    ]).then(([P, open]) => {
      const os = new Set((open || []).map(o => o.slug));
      for (const p of P) if (os.has(p.slug)) p.live = true;
      return P.sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
    });
    return laden;
  }
  function testModus() { try { return localStorage.getItem('sj-test') === '1'; } catch (e) { return false; } }
  // een plaats die nog niemand opende registreren we als aanvraag; de kaart opent meteen
  function open(p, extra) {
    if (!p.live && !testModus()) {
      try { fetch('/api/aanvraag', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: p.slug, naam: p.naam }) }).catch(() => {}); } catch (x) {}
    }
    location.href = '/' + p.slug + '/' + (extra || '');
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // koppelt een <input> aan een <ul> met suggesties. onKies(p) krijgt de gekozen plaats.
  function koppel(o) {
    const inv = o.invoer, ul = o.lijst; let P = [], tel = {}, opties = [], actief = -1, seq = 0;
    const id = ul.id || (ul.id = 'pk' + Math.random().toString(36).slice(2, 7));
    inv.setAttribute('role', 'combobox'); inv.setAttribute('aria-autocomplete', 'list');
    inv.setAttribute('aria-controls', id); inv.setAttribute('aria-expanded', 'false');
    inv.setAttribute('autocomplete', 'off'); inv.removeAttribute('list');
    ul.setAttribute('role', 'listbox'); ul.hidden = true;
    function zet(i) {
      actief = i;
      [...ul.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
      if (i >= 0) { inv.setAttribute('aria-activedescendant', id + '-' + i); ul.children[i].scrollIntoView({ block: 'nearest' }); }
      else inv.removeAttribute('aria-activedescendant');
    }
    function sluit() { ul.hidden = true; ul.innerHTML = ''; opties = []; inv.setAttribute('aria-expanded', 'false'); zet(-1); }
    function toon(l) {
      opties = l; ul.innerHTML = l.map((p, i) => `<li id="${id}-${i}" role="option" aria-selected="false"><b>${esc(label(p, P, tel))}</b><span>${p.n} speelplekken</span></li>`).join('');
      ul.hidden = !l.length; inv.setAttribute('aria-expanded', String(!!l.length)); zet(-1);
    }
    function kies(p) { sluit(); inv.value = label(p, P, tel); if (o.onKies) o.onKies(p); }
    inv.addEventListener('focus', () => { laad().then(x => { P = x; tel = dubbel(P); }); });
    inv.addEventListener('input', async () => {
      const mijn = ++seq; if (o.onInvoer) o.onInvoer();
      if (norm(inv.value).length < 2) { sluit(); return; }
      P = await laad(); tel = dubbel(P); if (mijn !== seq) return;
      toon(matches(P, inv.value, o.max || 8));
    });
    inv.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!opties.length) return; e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1, n = opties.length;
        zet(actief < 0 ? (d > 0 ? 0 : n - 1) : (actief + d + n) % n);
      } else if (e.key === 'Enter' && actief >= 0) { e.preventDefault(); kies(opties[actief]); }
      else if (e.key === 'Escape' && !ul.hidden) { e.preventDefault(); e.stopPropagation(); sluit(); }
    });
    // mousedown in plaats van click: het veld houdt de focus, dus de lijst sluit niet voordat de keuze telt
    ul.addEventListener('mousedown', e => e.preventDefault());
    ul.addEventListener('click', e => { const li = e.target.closest('li[role=option]'); if (li) kies(opties[[...ul.children].indexOf(li)]); });
    inv.addEventListener('blur', () => setTimeout(sluit, 120));
    return { sluit, plaatsen: () => laad() };
  }
  // ---- plaats niet gevonden (25 nov 2026, advies Fable punt 7) ----
  // Woonplaatsen met 1 tot 4 speeltuinen hebben geen eigen kaart; /kleine-plaatsen.json kent ze wel (naam, gemeente, n, lat, lon).
  // Typt iemand zo'n plaats, dan noemen we eerlijk hoeveel er bekend zijn en wijzen we de dichtstbijzijnde kaarten aan.
  function afstand(a, b) { const dx = (a.lon - b.lon) * 67, dy = (a.lat - b.lat) * 111; return Math.sqrt(dx * dx + dy * dy); }
  function buren(P, punt, max) {
    return P.filter(p => p.lat != null && p.lon != null).map(p => [afstand(p, punt), p])
      .sort((a, b) => a[0] - b[0]).slice(0, max || 3).map(x => x[1]);
  }
  function kleinZoek(K, tekst) {
    const t = String(tekst || ''), n = norm(t), gm = /\(([^)]+)\)\s*$/.exec(t);
    const gelijk = K.filter(k => norm(k.naam) === n);
    if (gm) { const x = gelijk.find(k => norm(k.gemeente) === norm(gm[1])); if (x) return x; }
    return gelijk.sort((a, b) => b.n - a.n)[0] || null;
  }
  // zuiver: wat tonen we bij een onbekende naam. null = ook geen kleine plaats bekend
  function nietGevonden(P, K, tekst) {
    const k = kleinZoek(K, tekst); if (!k) return null;
    return { klein: k, buren: buren(P, k, 3) };
  }
  let kleinLaden = null;
  function laadKlein() {
    if (!kleinLaden) kleinLaden = fetch('/kleine-plaatsen.json').then(r => r.ok ? r.json() : []).catch(() => []);
    return kleinLaden;
  }
  // vult el met de uitleg en de links; true als we iets konden zeggen
  async function toonNietGevonden(el, tekst) {
    const [P, K] = await Promise.all([laad(), laadKlein()]);
    const r = nietGevonden(P, K, tekst); if (!r) return false;
    const k = r.klein, tel = dubbel(P);
    el.innerHTML = `<b>${esc(k.naam)}</b> heeft nog geen eigen kaart: in OpenStreetMap staan daar ${k.n} ${k.n === 1 ? 'speeltuin' : 'speeltuinen'}, een kaart maken we vanaf 5. Dichtbij: `
      + r.buren.map((p, i) => `<a href="/${esc(p.slug)}/" data-i="${i}">${esc(label(p, P, tel))}</a> (${p.n})`).join(' · ') + '.';
    el.querySelectorAll('a[data-i]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); open(r.buren[+a.dataset.i]); }));
    return true;
  }
  const api = { norm, matches, label, zoek, laad, open, koppel, buren, kleinZoek, nietGevonden, laadKlein, toonNietGevonden };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.SJPlaats = api;
})(typeof window !== 'undefined' ? window : this);
