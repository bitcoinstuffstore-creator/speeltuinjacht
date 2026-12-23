# Browsertests (bouwbrief UI 8 okt 2026)

Geen onderdeel van `node --test tests/*.test.js`: deze scripts sturen een echte Chrome aan via Playwright.
Eenmalig: `npm i playwright-core@1.48.2` in een map buiten Drive, en die map in `NODE_PATH` zetten.

    NODE_PATH=<map>/node_modules node tests/browser/shots.cjs <basis-url> <uitmap> [filterknop] [verzamelknop]
    NODE_PATH=<map>/node_modules node tests/browser/route.cjs <basis-url>     # kernroute met toetsenbord, oordeel, ongedaan maken
    NODE_PATH=<map>/node_modules node tests/browser/fam.cjs <basis-url>       # gezinscode maken, tikfout, koppelen
    NODE_PATH=<map>/node_modules node tests/browser/cls.cjs <url> <breedte>   # welke elementen verspringen
    NODE_PATH=<map>/node_modules node tests/browser/consistentie.cjs <gebouwde map of basis-url>   # kaarten gelijk, niets te breed, gezichtjes, laag scherm, grote letters, niets bedekt (23 dec 2026, half minuut); schrijft niets
    NODE_PATH=<map>/node_modules node tests/browser/aeo.cjs <basis-url> [uitmap]   # AEO (14 dec 2026): speeltuinlijst met en zonder script; schrijft niets

Alleen tegen proto of een lokale bouw draaien: route en fam schrijven een oordeel en een gezinscode.
Proto heeft sinds 8 okt 2026 een eigen database (SJDATA_PROTO). Ruim daarna je eigen sleutels op.
