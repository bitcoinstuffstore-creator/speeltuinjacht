// Ondergrond van de landkaarten op de startpagina en /kaart/ (23 dec 2026): zelfde tegels, bronvermelding en zoomknoppen als in het spel
// (template_v2.html heeft een eigen laag, omdat die de tegels ook voor de deelkaart gebruikt). gen_site.py zet dit op de plek van KAARTBASIS.
// De zoomknoppen staan hier linksboven, boven zee: rechtsboven vielen op een telefoon de aantallen van Groningen eronder.
// De kleur staat bij KAARTEN in huisstijl.html; tests/basis.test.js bewaakt dat de drie kaarten gelijk blijven.
function kaartBasis(kaart){
  const icoon=d=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  kaart.attributionControl.setPrefix(false);
  L.control.zoom({position:'topleft',zoomInText:icoon('M12 5v14M5 12h14'),zoomOutText:icoon('M5 12h14'),zoomInTitle:'Inzoomen',zoomOutTitle:'Uitzoomen'}).addTo(kaart);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers (<a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>)'}).addTo(kaart);
}
