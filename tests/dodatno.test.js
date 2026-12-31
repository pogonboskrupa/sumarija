'use strict';
// Dodatno: šifra i Gemini na serveru (apps-script/dodatno.gs), račun i imena (js/dodatno.js)
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
require('../js/dodatno.js');
const C = globalThis.DodatnoCalc;

const FILTER = { razumijem: true, napomena: '', vrsta: 'PRIJEM', od: '2026-08-09', do: '2026-10-08', primaci: ['Ivo Ivić'], otpremaci: [], kupci: [], odjeli: [], radilista: [], izvodjaci: [], poslovodje: [], sortimenti: [], redovi: 'RADNIK', kolone: 'SORTIMENT' };

function server(props, odgovori = []) {
  const P = { DODATNO_SIFRA: '4321', GEMINI_KLJUC: 'tajna', ...props }, pozivi = [];
  let sad = 1e12;
  const kor = { v: [['u', 'p', 'i', 't'], ['tehn', 'x', 'Tehnolog za gazdovanje šumama', 'admin'], ['adm', 'x', 'Drugi', 'admin']] };
  const G = vm.createContext({
    console, Logger: { log() {} }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, Session: { getScriptTimeZone: () => 'x' },
    Utilities: { formatDate: () => '2026-12-31' },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({ getDataRange: () => ({ getValues: () => kor.v }) }) }) },
    ContentService: { MimeType: {}, createTextOutput: t => ({ getContent: () => t, setMimeType() { return this; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => P[k] ?? null, setProperty: (k, v) => { P[k] = v; }, deleteProperty: k => { delete P[k]; } }) },
    UrlFetchApp: { fetch: (url, o) => { pozivi.push({ url, o }); const [kod, t] = odgovori.shift(); return { getResponseCode: () => kod, getContentText: () => (typeof t === 'string' ? t : JSON.stringify(t)) }; } },
  });
  G.__sad = () => sad;
  vm.runInContext('Date.now = () => __sad();', G);
  const dir = path.join(__dirname, '..', 'apps-script');
  vm.runInContext(fs.readdirSync(dir).filter(f => f.endsWith('.gs')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n'), G);
  const zovi = (p, b, url = {}) => JSON.parse(G.doPost({ parameter: { path: p, ...url }, postData: { contents: JSON.stringify({ username: 'tehn', password: 'x', sifra: '4321', ...b }) } }).getContent());
  return { P, pozivi, zovi, pomjeri: min => { sad += min * 60000; } };
}
const ok = f => [200, { candidates: [{ content: { parts: [{ text: 'razmišljanje', thought: true }, { text: JSON.stringify(f) }] } }] }];

describe('server', () => {
  test('otvara samo Tehnolog sa ispravnom šifrom', () => {
    const s = server();
    assert.deepEqual(s.zovi('dodatno-otkljucaj'), { success: true, ai: true });
    assert.match(s.zovi('dodatno-otkljucaj', { username: 'adm' }).error, /Nemate pristup/);
    assert.equal(s.zovi('dodatno-otkljucaj', { password: 'y' }).error, 'Unauthorized');
    assert.match(server({ DODATNO_SIFRA: null }).zovi('dodatno-otkljucaj', { sifra: '' }).error, /nije postavljena/);
    assert.equal(server({ GEMINI_KLJUC: null }).zovi('dodatno-otkljucaj').ai, false);
  });
  test('pet pogrešnih šifri zaključava na 15 minuta, i za pitanja', () => {
    const s = server();
    for (let i = 0; i < 5; i++) assert.equal(s.zovi(i % 2 ? 'dodatno-pitanje' : 'dodatno-otkljucaj', { sifra: '1', pitanje: 'a' }).error, 'Pogrešna šifra');
    assert.match(s.zovi('dodatno-otkljucaj').error, /15 min/);
    s.pomjeri(16);
    assert.equal(s.zovi('dodatno-otkljucaj', { sifra: '1' }).error, 'Pogrešna šifra');
    assert.equal(s.zovi('dodatno-otkljucaj').success, true);
    assert.equal(s.pozivi.length, 0);
  });
  test('Geminiju ide samo pitanje, a ključ u zaglavlju', () => {
    const s = server({}, [ok(FILTER)]);
    assert.deepEqual(s.zovi('dodatno-pitanje', { pitanje: 'količine primača Ive', danas: '2026-12-31' }).filter, FILTER);
    const { url, o } = s.pozivi[0];
    assert.doesNotMatch(url, /tajna/);
    assert.equal(o.headers['x-goog-api-key'], 'tajna');
    const b = JSON.parse(o.payload);
    assert.deepEqual(b.contents, [{ role: 'user', parts: [{ text: 'količine primača Ive' }] }]);
    assert.match(b.systemInstruction.parts[0].text, /2026-12-31/);
    assert.doesNotMatch(o.payload, /4321|"x"|tehn"/);
  });
  test('ugašen ili preopterećen model prelazi na rezervni; greške su razumljive', () => {
    const s = server({}, [[404, '{}'], ok(FILTER)]);
    assert.equal(s.zovi('dodatno-pitanje', { pitanje: 'a' }).success, true);
    assert.match(s.pozivi[1].url, /gemini-flash-latest/);
    const g = o => server({}, o).zovi('dodatno-pitanje', { pitanje: 'a' }).error;
    assert.match(g([[400, '{"reason":"API_KEY_INVALID"}']]), /ključ nije ispravan/);
    assert.match(g([[429, ''], [429, '']]), /limit/);
    assert.match(g([[503, ''], [503, '']]), /ne odgovara/);
    assert.match(g([[200, { candidates: [] }]]), /drugačije/);
  });
});

describe('račun', () => {
  const r = (datum, primac, sortiment, kolicina, odjel = 'A 1') => ({ datum, primac, sortiment, kolicina, odjel });
  const P = C.pripremi([
    r('08.08.2026', 'Ivo Ivić', 'I Č', 100), r('08.08.2026', 'Ivo Ivić', 'Σ ČETINARI', 100),
    r('09.08.2026', 'Ivo Ivić', 'I Č', 10), r('09.08.2026', 'Ivo Ivić', 'TRUPCI Č', 10), r('09.08.2026', 'Ivo Ivić', 'CEL.DUGA', 5), r('09.08.2026', 'Ivo Ivić', 'Σ ČETINARI', 15), r('09.08.2026', 'Ivo Ivić', 'I L', 2), r('09.08.2026', 'Ivo Ivić', 'LIŠĆARI', 6),
    r('08.10.2026', 'IVO IVIĆ ', 'I Č', 1), r('09.10.2026', 'Ivo Ivić', 'I Č', 1000), r('01.09.2026', 'Mujo Mujić', 'I Č', 7),
  ], 'PRIJEM');
  const f = d => ({ ...C.osnovni('2026-12-31'), od: '2026-08-09', do: '2026-10-08', ...d });
  test('period je uključiv, međuzbirovi se ne broje dvaput, zbir bez sortimenta je nerazvrstan', () => {
    const t = C.tabela(C.filtriraj(P, f({ primaci: ['Ivo Ivić'] }), 'PRIJEM'), 'RADNIK', 'SORTIMENT');
    assert.equal(t.redovi.length, 1);
    assert.deepEqual(t.uk, { 'I Č': 11, 'CEL.DUGA': 5, 'I L': 2, 'NERAZVRSTANO L': 4 });
    assert.equal(t.ukupno, 22);
  });
  test('sortiment grupa i raspored po mjesecima', () => {
    const t = C.tabela(C.filtriraj(P, f({ sortimenti: ['TRUPCI Č'] }), 'PRIJEM'), 'MJESEC', 'RADNIK');
    assert.deepEqual(t.redovi.map(x => [x.k, x.uk]), [['2026-08', 10], ['2026-09', 7], ['2026-10', 1]]);
  });
  test('imena u padežu, bez pogađanja kad ih je više', () => {
    const l = ['Ivić Ivo', 'Mujić Mujo', 'Mujić Suad', 'RISOVAC KRUPA 66', 'GRMEČ JASENICA 61'];
    assert.deepEqual(C.nadji('Ivo Ivić', l), ['Ivić Ivo']);
    assert.deepEqual(C.nadji('Muje Mujića', l), ['Mujić Mujo']);
    assert.deepEqual(C.nadji('mujic', l), ['Mujić Mujo', 'Mujić Suad']);
    assert.deepEqual(C.nadji('66', l), ['RISOVAC KRUPA 66']);
    assert.deepEqual(C.nadji('Risovac 6', l), []);
    assert.deepEqual(C.nadji('Petar', l), []);
  });
  test('odgovor AI se provjerava prije upotrebe', () => {
    const im = { primaci: ['Ivić Ivo'], otpremaci: [], kupci: ['ASIM'], odjeli: [], radilista: [], izvodjaci: [], poslovodje: [] };
    const a = C.izPitanja({ ...FILTER, od: '2026-10-08', do: '2026-08-09', redovi: 'X', kolone: 'RADNIK', sortimenti: ['I Č', 'IZMIŠLJEN'] }, im, '2026-12-31');
    assert.deepEqual([a.f.od, a.f.do, a.f.primaci, a.f.sortimenti, a.f.redovi, a.f.kolone], ['2026-08-09', '2026-10-08', ['Ivić Ivo'], ['I Č'], 'RADNIK', 'SORTIMENT']);
    assert.equal(C.izPitanja({ ...FILTER, primaci: [], kupci: ['Asima'] }, im, '2026-12-31').f.vrsta, 'OTPREMA');
    assert.deepEqual(C.izPitanja({ ...FILTER, primaci: ['Petar'] }, im, '2026-12-31').nejasno, [{ k: 'primaci', upit: 'Petar', kandidati: [] }]);
    assert.throws(() => C.izPitanja({ ...FILTER, od: '2026-02-31' }, im, '2026-12-31'), /Period/);
  });
});
