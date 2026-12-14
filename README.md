# Speeltuinjacht

De broncode van [speeltuinjacht.nl](https://speeltuinjacht.nl): een verzamelspel voor kinderen.
Op de kaart staan de speeltuinen in je woonplaats. Bezoek je er een, dan vink je hem af en
spaar je punten. Ouders kunnen een foto, een oordeel of een leeftijdstip achterlaten, en
melden wat kapot is of op de kaart ontbreekt.

Gratis, zonder account en zonder tracking. De site is een statische bouw op Cloudflare Pages,
met een paar Functions voor de API en een Worker voor geplande taken.

## Hoe het in elkaar zit

| Onderdeel | Wat |
|---|---|
| `gen_site.py` | Bouwt de hele site naar `site/` (of naar `SITE_DIR`) uit de templates en de data |
| `*_template.html`, `template.html` | Pagina's: kaart, plaatsoverzicht, privacy, nieuws, gemeenten |
| `*_data.json`, `nl/` | Speelplekken per plaats en de landelijke set uit OpenStreetMap |
| `ids/` | Vaste nummers per speelplek, zodat afvinken blijft kloppen als OSM verandert |
| `gewijzigd.json` | Per pagina wanneer de inhoud voor het laatst veranderde, voor de datums in de sitemaps; de bouw maakt en onderhoudt het |
| `functions/` | Cloudflare Pages Functions: API, korte links, deelplaatjes |
| `cron/` | Cloudflare Worker voor het weekoverzicht en pushmeldingen |
| `deploy.py` | Zet een bouw op Cloudflare Pages en controleert of hij echt staat |
| `tests/` | Tests met de ingebouwde testrunner van Node |

## Zelf bouwen

Nodig: Python 3 en Node 20 of nieuwer.

    python3 gen_site.py          # bouwt naar site/
    node --test tests/*.test.js  # tests

Om te deployen kopieer je `wrangler.toml.voorbeeld` naar `wrangler.toml` en vul je je eigen
KV-namespace, account-id en mailadres in.

### Landelijke data verversen

De landelijke set komt uit het OpenStreetMap-uittreksel van Nederland van Geofabrik
(ongeveer 1,7 GB, niet in deze repo):

    export NL_BRON=~/osm
    curl -L -o $NL_BRON/netherlands-latest.osm.pbf https://download.geofabrik.de/europe/netherlands-latest.osm.pbf
    python3 nl/fetch_pdok.py && python3 nl/build_nl.py && python3 nl/build_extra.py && python3 nl/extra_woonplaats.py && python3 nl/build_waterpret.py

## Licentie

De code valt onder de [GNU Affero General Public License v3.0](LICENSE). Je mag hem gebruiken,
aanpassen en verder verspreiden. Draai je een aangepaste versie als website, dan moet je de
broncode van die versie ook beschikbaar maken.

De naam Speeltuinjacht, het logo en de iconen in `logo/` en `iconen/` vallen daar niet onder.
Speeltuinjacht is een handelsnaam. Bouw je een eigen versie, geef die dan een eigen naam en uiterlijk.

## Bronnen en licenties van anderen

- Kaartdata: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bijdragers, onder de
  Open Database License (ODbL). De afgeleide data in deze repo valt ook onder de ODbL.
- Grenzen van gemeenten en woonplaatsen: CBS en Kadaster (PDOK), CC BY 4.0.
- [Leaflet](https://leafletjs.com) (BSD 2-clause) en
  [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT), in `lib/`.
- Emoji: [Twemoji](https://github.com/jdecked/twemoji), CC BY 4.0, in `iconen/tw/`.
- Lettertypes Fredoka en Nunito: SIL Open Font License 1.1, in `lib/fonts/`.

## Contact

hallo@speeltuinjacht.nl
