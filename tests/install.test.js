// Op je beginscherm zetten (25 nov 2026, advies Fable punt 9): installKan uit het TESTBAAR-blok
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'template_v2.html'), 'utf8');
const m = /\/\*TESTBAAR\*\/([\s\S]*?)\/\*\/TESTBAAR\*\//.exec(html);
const { installKan } = new Function(m[1] + '; return {installKan};')();

const basis = { standalone: false, gevraagd: false, eerst: '2026-11-20', vandaag: '2026-11-25', afgevinkt: true, prompt: true, ios: false };

test('latere dag, afgevinkt, Android met installatieknop: vragen', () => {
  assert.equal(installKan(basis), 'android');
  assert.equal(installKan({ ...basis, prompt: false, ios: true }), 'ios');
});

test('niet vragen: eerste dag, niets afgevinkt, al gevraagd, al geinstalleerd of geen manier', () => {
  assert.equal(installKan({ ...basis, eerst: '2026-11-25' }), null);
  assert.equal(installKan({ ...basis, eerst: null }), null);
  assert.equal(installKan({ ...basis, afgevinkt: false }), null);
  assert.equal(installKan({ ...basis, gevraagd: true }), null);
  assert.equal(installKan({ ...basis, standalone: true }), null);
  assert.equal(installKan({ ...basis, prompt: false, ios: false }), null);
});
