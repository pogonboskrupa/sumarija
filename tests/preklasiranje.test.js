'use strict';
// Preklasiranje: prava i provjere na serveru (apps-script/api-handlers.gs) i uticaj na js/analiza.js
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
require('../js/analiza.js');

const SORT = ['F/L Č', 'I Č', 'II Č', 'III Č', 'RD', 'TRUPCI Č', 'CEL.DUGA', 'CEL.CIJEPANA', 'ŠKART', 'Σ ČETINARI', 'F/L L', 'I L', 'II L', 'III L', 'TRUPCI L', 'OGR.DUGI', 'OGR.CIJEPANI', 'GULE', 'LIŠĆARI', 'UKUPNO Č+L'];
const red = o => SORT.map(s => o[s] || 0);

function server() {
  const list = v => ({
    v, getLastRow: () => v.length,
    getDataRange: () => ({ getValues: () => v.map(r => r.slice()) }),
    getRange: () => ({ setBackground() {}, setFontColor() {}, setFontWeight() {} }),
    appendRow: r => v.push(r), deleteRow: i => v.splice(i - 1, 1),
  });
  const blok = (odjel, posl, z) => [['ODJEL', odjel, 'OPIS'], ['RADILIŠTE', 'R', 'PROJEKAT', ...red({})], ['IZVOĐAČ', 'I', 'SJEČA', ...red({})], ['POSLOVOĐA', posl, 'OTPREMA', ...red({})], ['ZADNJA OTPREMA', '', 'ZALIHA', ...red(z)], ['']];
  const baza = { STANJE_ZALIHA: list([...blok('A 1', 'Porić Jasmin', { 'II Č': 40, 'II L': 5 }), ...blok('B 2', 'Drugi Neko', { 'I L': 30 })]) };
  const kor = { Korisnici: list([['u', 'p', 'i', 't'], ['adm', 'x', 'Šef', 'admin'], ['posl', 'x', 'Jasmin Porić', 'poslovođa'], ['prim', 'x', 'Ivo', 'primac']]) };
  const ss = o => ({ getSheetByName: n => o[n] || null, insertSheet: n => (o[n] = list([])) });
  const G = vm.createContext({
    console, Logger: { log() {} }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { openById: id => ss(id === '1rpl0RiqsE6lrU9uDMTjf127By7b951rP3a5Chis9qwg' ? kor : baza) },
    ContentService: { MimeType: {}, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {}, removeAll() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
  });
  const dir = path.join(__dirname, '..', 'apps-script');
  vm.runInContext(fs.readdirSync(dir).filter(f => f.endsWith('.gs')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n'), G);
  const zovi = (p, u, q) => JSON.parse(G.doGet({ parameter: { path: p, username: u, password: 'x', ...q } }).getContent());
  return { baza, zovi, dodaj: (u, q) => zovi('add-preklasiranje', u, { odjel: 'A 1', iz: 'II Č', u: 'III Č', kolicina: '15', ...q }) };
}

describe('preklasiranje na serveru', () => {
  test('poslovođa radi na svom odjelu, ali ne na tuđem; primač ne može', () => {
    const s = server();
    assert.equal(s.dodaj('posl').success, true);
    assert.match(s.dodaj('posl', { odjel: 'B 2', iz: 'I L', u: 'II L', kolicina: 1 }).error, /nije vaš odjel/);
    assert.match(s.dodaj('prim').error, /samo admin i poslovođa/);
    assert.equal(s.dodaj('adm', { odjel: 'B 2', iz: 'I L', u: 'II L', kolicina: 1 }).success, true);
    assert.equal(s.zovi('get-preklasiranja', 'posl').preklasiranja[0].korisnik, 'Jasmin Porić');
  });
  test('ne može više nego što ima na stanju, uz već urađena preklasiranja', () => {
    const s = server();
    assert.equal(s.dodaj('posl', { kolicina: 30 }).success, true);
    assert.match(s.dodaj('posl', { kolicina: 10.01 }).error, /Na stanju je 10\.00/);
    assert.equal(s.dodaj('posl', { kolicina: 10 }).success, true);
    assert.equal(s.dodaj('posl', { iz: 'III Č', u: 'I Č', kolicina: 40 }).success, true, 'preklasirano se može dalje preklasirati');
  });
  test('neispravan unos se odbija', () => {
    const s = server();
    assert.match(s.dodaj('adm', { u: 'II L' }).error, /iste vrste/);
    assert.match(s.dodaj('adm', { u: 'II Č' }).error, /različita/);
    assert.match(s.dodaj('adm', { iz: 'TRUPCI Č' }).error, /Nepoznat sortiment/);
    for (const kolicina of ['0', '-5', 'abc', '']) assert.match(s.dodaj('adm', { kolicina }).error, /veća od nule/);
    assert.match(s.dodaj('posl', { tip: 'RAZLIKA_MJERENJA' }).error, /samo admin/);
    assert.equal(s.baza.PREKLASIRANJE, undefined);
    s.dodaj('adm', { napomena: '=IMPORTXML("x")' });
    assert.equal(s.baza.PREKLASIRANJE.v[1][5], 'IMPORTXML("x")');
  });
  test('brisanje: samo svoj unos, admin sve, i samo ako je red isti kao na ekranu', () => {
    const s = server();
    s.dodaj('adm', { kolicina: 5 });
    s.dodaj('posl', { kolicina: 7 });
    const [a, p] = s.zovi('get-preklasiranja', 'posl').preklasiranja;
    const br = (u, x, d) => s.zovi('delete-preklasiranje', u, { rowIndex: x.rowIndex, odjel: x.odjel, iz: x.iz, u: x.u, kolicina: x.kolicina, ...d });
    assert.match(br('posl', a).error, /samo svoj/);
    assert.match(br('adm', a, { kolicina: 6 }).error, /promijenila/);
    assert.equal(br('adm', a).success, true);
    assert.match(br('posl', p).error, /ne postoji/, 'red se pomjerio poslije brisanja');
    assert.equal(br('posl', s.zovi('get-preklasiranja', 'posl').preklasiranja[0]).success, true);
    assert.equal(s.baza.PREKLASIRANJE.v.length, 1);
  });
});

test('analiza: preklasirana roba mijenja sortiment, datum sječe i ukupno ostaju', () => {
  const r = (datum, sortiment, kolicina) => ({ odjel: 'A 1', datum, sortiment, kolicina });
  const x = globalThis.AnalizaCalc.neotpremljeno([r('01.10.2026', 'II Č', 20), r('10.12.2026', 'II Č', 10), r('28.12.2026', 'II Č', 9)], [], new Date(2026, 11, 30),
    [{ odjel: 'A 1', iz: 'II Č', u: 'III Č', kolicina: 12, datum: '15.12.2026', tip: 'PREKLASIRANJE' }]).lista[0].c;
  assert.equal(x.ostalo, 39);
  assert.deepEqual(x.partije.filter(p => p.s === 'III Č').map(p => [p.k, new Date(p.t).getDate()]), [[2, 1], [10, 10]]);
});
