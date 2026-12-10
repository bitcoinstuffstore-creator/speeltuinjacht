// Basketbal- en voetbalplekken uit de open data van de gemeente Amsterdam (9 dec 2026, nl/fetch_amsterdam_sport.py).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const pad = path.join(__dirname, '..', 'nl', 'extra_gemeente.json');
const data = JSON.parse(fs.readFileSync(pad, 'utf8'));
const osm = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'nl', 'nl_extra.json'), 'utf8'));
const m = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 67000);

test('alleen basketbal en trapveldjes, met bron en woonplaats', () => {
  assert.ok(data.length > 0);
  for (const x of data) {
    assert.ok(['bb', 'tv'].includes(x.t), x.t);
    assert.equal(x.bron, 'ams');
    assert.ok(['Amsterdam', 'Weesp'].includes(x.wp), x.wp);
  }
});

test('geen dubbelen met een plek uit OpenStreetMap van dezelfde soort', () => {
  for (const x of data) {
    const dicht = osm.find((y) => y.t === x.t && m(x, y) < 60);
    assert.ok(!dicht, `${x.lat},${x.lon} ligt al in OSM`);
  }
});

test('de bouw noemt de gemeente als bron (CC BY 4.0)', () => {
  const gen = fs.readFileSync(path.join(__dirname, '..', 'gen_site.py'), 'utf8');
  assert.match(gen, /EXTRABRON=.*Gemeente Amsterdam.*CC BY 4\.0/);
  const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
  assert.match(kaart, /OpenStreetMap<\/a>'\+\(SJ\.bron\|\|''\)/);
});
