// Opmerkingen die over een verdwenen speelplek gaan wijzen naar de weg-melding (25 oktober 2026, Mario).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const kaart = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const mk = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(kaart);
const { lijktWeg } = new Function(mk[1] + '; return {lijktWeg};')();

test('opmerkingen over een verdwenen of gesloten speelplek worden herkend', () => {
  for (const t of ['Is permanent gesloten', 'Bestaat niet meer', 'De speeltuin is weggehaald', 'Gesloopt voor nieuwbouw',
    'Hij is weg', 'staat er niet', 'Alles is verwijderd', 'GESLOTEN']) assert.ok(lijktWeg(t), t);
});

test('gewone tips geven geen verwijzing', () => {
  for (const t of ['Veel schaduw', 'Afgesloten terrein, fijn met kleintjes', 'Dicht bij de school', 'Niet meer zo leuk als vroeger',
    'Wegens werkzaamheden modder', '', null]) {
    assert.ok(!lijktWeg(t), String(t));
  }
});

test('de verwijzing gebruikt de bestaande weg-melding met bevestiging, geen eigen route', () => {
  assert.match(kaart, /id="nwegtip"/);
  assert.match(kaart, /data-wegmeld="\$\{p\.id\}">Deze \$\{wat\} bestaat niet meer<\/button>`;\n\}/);
});
