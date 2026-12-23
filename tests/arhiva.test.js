/**
 * Tests za arhivu godine (apps-script/arhiva.gs)
 * Čiste funkcije se izvršavaju direktno iz .gs fajla; export se simulira lažnim
 * Apps Script servisima (Drive/Sheets/Properties) da se provjeri cijeli tok.
 */
'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'arhiva.gs'), 'utf8');

function ucitaj(extra) {
  const ctx = vm.createContext(Object.assign({ console, Date, Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, isNaN }, extra || {}));
  // const/let iz .gs nisu svojstva konteksta — izvezi ih eksplicitno
  vm.runInContext(SRC + '\n;this.ARHIVA_CFG = ARHIVA_CFG;', ctx);
  return ctx;
}

const A = ucitaj();
const NERADNI = ['01-01', '01-02'];

describe('ARH_datumReda', () => {
  test('Date objekat', () => assert.deepEqual({ ...A.ARH_datumReda(new Date(2026, 11, 31)) }, { g: 2026, m: 11 }));
  test('string dd.mm.yyyy', () => assert.deepEqual({ ...A.ARH_datumReda('05.03.2026') }, { g: 2026, m: 2 }));
  test('string dd/mm/yyyy ne zamjenjuje dan i mjesec', () => assert.deepEqual({ ...A.ARH_datumReda('04/10/2025') }, { g: 2025, m: 9 }));
  test('nevažeće vrijednosti', () => {
    assert.equal(A.ARH_datumReda(''), null);
    assert.equal(A.ARH_datumReda('DATUM'), null);
    assert.equal(A.ARH_datumReda('01.13.2026'), null);
    assert.equal(A.ARH_datumReda(new Date(NaN)), null);
  });
});

describe('ARH_filtrirajGodinu i zbirovi', () => {
  const rows = [
    [new Date(2025, 11, 31), 'X', ...Array(23).fill(0), 10],
    [new Date(2026, 0, 2), 'X', ...Array(23).fill(0), 5],
    ['15.01.2026', 'X', ...Array(23).fill(0), '2,5'],
    ['31.12.2026', 'X', ...Array(23).fill(0), 7.25],
    [new Date(2027, 0, 4), 'X', ...Array(23).fill(0), 99]
  ];
  test('samo redovi tražene godine (odjel kroz dvije godine)', () => {
    assert.equal(A.ARH_filtrirajGodinu(rows, 2026).length, 3);
    assert.equal(A.ARH_filtrirajGodinu(rows, 2025).length, 1);
  });
  test('zbir UKUPNO po mjesecima', () => {
    const z = A.ARH_zbiroviPoMjesecima(A.ARH_filtrirajGodinu(rows, 2026), 25);
    assert.equal(z[0], 7.5);
    assert.equal(z[11], 7.25);
    assert.equal(z.length, 12);
  });
  test('poređenje zbirova', () => {
    const a = [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    assert.equal(A.ARH_uporediZbirove(a, a.slice()).ok, true);
    const b = a.slice(); b[1] = 2.005;
    assert.equal(A.ARH_uporediZbirove(a, b).ok, true, 'tolerancija zaokruživanja');
    b[2] = 4;
    const r = A.ARH_uporediZbirove(a, b);
    assert.equal(r.ok, false);
    assert.equal(r.razlike[0].mjesec, 3);
    assert.equal(r.razlike[0].razlika, -1);
  });
});

describe('radni dan i okidač', () => {
  test('prvi radni dan januara 2027 je ponedjeljak 4.1.', () => {
    const d = A.ARH_prviRadniDanJanuara(2027, NERADNI);
    assert.equal(d.getDate(), 4);
    assert.equal(d.getDay(), 1);
  });
  test('prvi radni dan januara 2026 je ponedjeljak 5.1. (1. i 2. praznik, vikend)', () => {
    assert.equal(A.ARH_prviRadniDanJanuara(2026, NERADNI).getDate(), 5);
  });
  test('prvi radni dan januara 2025 je petak 3.1.', () => {
    assert.equal(A.ARH_prviRadniDanJanuara(2025, NERADNI).getDate(), 3);
  });
  test('okidač ne radi prije prvog radnog dana', () => {
    for (const dan of [1, 2, 3]) {
      assert.equal(A.ARH_trebaAutoExport(new Date(2027, 0, dan, 22), {}, NERADNI, false).pokreni, false, 'dan ' + dan);
    }
  });
  test('okidač pokreće export 2026 na 4.1.2027', () => {
    const r = A.ARH_trebaAutoExport(new Date(2027, 0, 4, 22), {}, NERADNI, false);
    assert.equal(r.pokreni, true);
    assert.equal(r.godina, 2026);
  });
  test('ne ponavlja se kad arhiva postoji, ni dok posao radi', () => {
    assert.equal(A.ARH_trebaAutoExport(new Date(2027, 0, 5, 22), { 2026: { id: 'x' } }, NERADNI, false).pokreni, false);
    assert.equal(A.ARH_trebaAutoExport(new Date(2027, 0, 5, 22), {}, NERADNI, true).pokreni, false);
  });
  test('ako prvi dan propadne, pokušava idući radni dan', () => {
    assert.equal(A.ARH_trebaAutoExport(new Date(2027, 0, 5, 22), {}, NERADNI, false).pokreni, true);
  });
  test('van januara ništa', () => {
    assert.equal(A.ARH_trebaAutoExport(new Date(2027, 1, 1, 22), {}, NERADNI, false).pokreni, false);
    assert.equal(A.ARH_trebaAutoExport(new Date(2026, 11, 31, 22), {}, NERADNI, false).pokreni, false);
  });
  test('naziv foldera "Odjeli 2026"', () => {
    assert.equal(A.ARH_jeFolderOdjelaGodine('Odjeli 2026', 2026), true);
    assert.equal(A.ARH_jeFolderOdjelaGodine('ODJELI  2026', 2026), true);
    assert.equal(A.ARH_jeFolderOdjelaGodine('2026 ODJELI', 2026), true);
    assert.equal(A.ARH_jeFolderOdjelaGodine('Odjeli 2025', 2026), false);
    assert.equal(A.ARH_jeFolderOdjelaGodine('ODJELI', 2026), false);
  });
});

// ---------- Simulacija cijelog exporta lažnim servisima ----------

function lazniSheet(naziv, vals) {
  const s = {
    naziv, vals: vals ? vals.map(r => r.slice()) : [],
    getName: () => s.naziv, setName: n => { s.naziv = n; return s; },
    getLastRow: () => s.vals.length,
    getLastColumn: () => s.vals.reduce((m, r) => Math.max(m, r.length), 0),
    getRange(r, c, nr, nc) {
      if (typeof r === 'string') return { getValue: () => '' };
      nr = nr || 1; nc = nc || 1;
      return {
        getValues: () => s.vals.slice(r - 1, r - 1 + nr).map(row => { const x = row.slice(c - 1, c - 1 + nc); while (x.length < nc) x.push(''); return x; }),
        setValues(v) { v.forEach((row, i) => { s.vals[r - 1 + i] = s.vals[r - 1 + i] || []; row.forEach((x, j) => { s.vals[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        clearContent() { for (let i = 0; i < nr; i++) if (s.vals[r - 1 + i]) for (let j = 0; j < nc; j++) s.vals[r - 1 + i][c - 1 + j] = ''; while (s.vals.length && s.vals[s.vals.length - 1].every(x => x === '')) s.vals.pop(); return this; },
        setValue(x) { this.setValues([[x]]); return this; },
        sort() { const body = s.vals.slice(r - 1, r - 1 + nr).sort((a, b) => +a[0] - +b[0]); s.vals.splice(r - 1, nr, ...body); return this; },
        setNumberFormat() { return this; }, setFontWeight() { return this; }
      };
    },
    getDataRange: () => ({ getValues: () => s.vals.map(r => r.slice()) }),
    setFrozenRows() {}, autoResizeColumns() {},
    protect: () => ({ setDescription() { return this; }, removeEditors() {}, getEditors: () => [], canDomainEdit: () => false })
  };
  return s;
}

function lazniSpreadsheet(id, ime, listovi) {
  const ss = {
    id, ime, listovi: listovi || [],
    getId: () => ss.id, getName: () => ss.ime, rename: n => { ss.ime = n; }, getUrl: () => 'https://x/' + ss.id,
    getSheets: () => ss.listovi,
    getSheetByName: n => ss.listovi.find(s => s.naziv === n) || null,
    deleteSheet: s => { ss.listovi = ss.listovi.filter(x => x !== s); },
    insertSheet(n, idx) { if (ss.getSheetByName(n)) throw new Error('List već postoji: ' + n); const s = lazniSheet(n); if (idx === 0) ss.listovi.unshift(s); else ss.listovi.push(s); return s; }
  };
  return ss;
}

const hdrP = ['DATUM', 'PRIMAČ', 'ODJEL', 'RAD', 'IZV', 'POSL', ...Array(20).fill('S')];
const hdrO = ['DATUM', 'OTPREMAČ', 'KUPAC', 'ODJEL', 'RAD', 'IZV', 'POSL', ...Array(20).fill('S')];
const pRed = (d, kol) => [d, 'P', 'ODJ', 'R', 'I', 'PO', ...Array(19).fill(0), kol];
const oRed = (d, kol) => [d, 'O', 'K', 'ODJ', 'R', 'I', 'PO', ...Array(19).fill(0), kol];

function simulacija({ fajlovi, indeksP, indeksO, registar, bazaListovi }) {
  const props = { ARHIVE_GODINA: JSON.stringify(registar || {}) };
  const baza = lazniSpreadsheet('BAZA', 'BAZA', [
    lazniSheet('INDEKS_PRIMKA', [hdrP, ...indeksP]),
    lazniSheet('INDEKS_OTPREMA', [hdrO, ...indeksO]),
    lazniSheet('DINAMIKA', [['DINAMIKA ' + (new Date().getFullYear() - 1), 'PLAN'], ['Januar', 100]]),
    ...(bazaListovi || [])
  ]);
  const files = {};
  const kreirani = [];
  let triggeri = [];
  const mail = [];
  const mkFile = (id, ime) => { files[id] = { id, ime, getId: () => id, getName: () => files[id].ime, setName(n) { files[id].ime = n; }, moveTo() {}, setTrashed() { files[id].trash = true; }, getParents: () => it([folderBaze]), getOwner: () => ({ getEmail: () => 'owner@x' }) }; return files[id]; };
  const it = arr => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const folder = (id, ime, fileIds, subs) => ({ getId: () => id, getName: () => ime, getFilesByType: () => it(fileIds.map(f => files[f] || mkFile(f, f))), getFolders: () => it(subs || []), getParents: () => it([folderBaze]), getFoldersByName: n => it(n === 'ARHIVA' ? [folderArhive] : []), createFolder: () => folderArhive, createFile: b => mkFile('XLSX', b.ime) });
  const folderArhive = folder('ARH', 'ARHIVA', []);
  const odjeli2026 = folder('O26', 'Odjeli ' + (new Date().getFullYear() - 1), fajlovi.filter(f => f.uStarom).map(f => f.id));
  const radni = folder('RADNI', 'ODJELI', fajlovi.filter(f => !f.uStarom).map(f => f.id), [odjeli2026]);
  const folderBaze = folder('ROOT', 'ŠUMARIJA', [], [radni]);
  folderBaze.getFoldersByName = n => it(n === 'ARHIVA' ? [folderArhive] : []);
  let ssBroj = 0;

  const ctx = ucitaj({
    BAZA_PODATAKA_ID: 'BAZA', ODJELI_FOLDER_ID: 'RADNI', ARHIVA_NERADNI_DANI: NERADNI,
    SORTIMENTI_NAZIVI: Array(20).fill('S'), PRIMKA_COL: { UKUPNO: 25 }, OTPREMA_COL: { UKUPNO: 26 },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { if (Buffer.byteLength(v) > 9216) throw new Error('Argument too large: value'); props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    DriveApp: { getFileById: id => files[id] || mkFile(id, id), getFolderById: id => ({ RADNI: radni }[id]), getRootFolder: () => folderBaze },
    SpreadsheetApp: {
      openById: id => id === 'BAZA' ? baza : kreirani.find(s => s.id === id),
      create: ime => { const ss = lazniSpreadsheet('SS' + (++ssBroj), ime, [lazniSheet('Sheet1')]); kreirani.push(ss); mkFile(ss.id, ime); return ss; },
      flush() {}
    },
    MimeType: { GOOGLE_SHEETS: 'gs' },
    ScriptApp: {
      getProjectTriggers: () => triggeri, deleteTrigger: t => { triggeri = triggeri.filter(x => x !== t); },
      newTrigger: fn => ({ timeBased: () => ({ after: () => ({ create: () => { triggeri.push({ getHandlerFunction: () => fn }); } }) }) }),
      getOAuthToken: () => 't'
    },
    UrlFetchApp: { fetch: () => ({ getBlob: () => ({ setName(n) { this.ime = n; return this; } }) }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    MailApp: { sendEmail: (to, subj, body) => mail.push({ to, subj, body }) },
    Logger: { log() {} },
    invalidateAllCache() {},
    IDX_readOneFileBoth_: id => { const f = fajlovi.find(x => x.id === id); return { primka: f.primka.map(r => r.slice()), otprema: f.otprema.map(r => r.slice()) }; }
  });
  return { ctx, props, baza, kreirani, mail, files, triggeri: () => triggeri };
}

describe('export (simulacija)', () => {
  // Arhivira se uvijek završena godina — testovi rade na prošloj godini od danas
  const Y = new Date().getFullYear() - 1;
  const fajlovi = [
    // odjel kroz dvije godine: ostaje u radnom folderu, ima redove dvije godine
    { id: 'F1', primka: [pRed(new Date(Y, 4, 10), 10), pRed(new Date(Y + 1, 0, 3), 50)], otprema: [oRed(new Date(Y, 11, 31), 4)] },
    // završen odjel preseljen u "Odjeli Y"
    { id: 'F2', uStarom: true, primka: [pRed('02.03.' + Y, 7), pRed(new Date(Y - 1, 5, 1), 99)], otprema: [] }
  ];

  test('arhiva sadrži samo redove tekuće iz oba foldera i slaže se sa INDEKS-om', () => {
    const s = simulacija({
      fajlovi,
      indeksP: [pRed(new Date(Y, 4, 10), 10), pRed(new Date(Y, 2, 2), 7), pRed(new Date(Y - 1, 5, 1), 99)],
      indeksO: [oRed(new Date(Y, 11, 31), 4)]
    });
    const r = s.ctx.ARH_pokreniExport(Y, 'test');
    assert.equal(r.uToku, true);
    assert.equal(s.triggeri().length, 1, 'zakazan nastavak');
    s.ctx.ARH_nastavi();
    const reg = JSON.parse(s.props.ARHIVE_GODINA);
    assert.ok(reg[Y], 'upisano u registar');
    assert.equal(reg[Y].redoviP, 2);
    assert.equal(reg[Y].redoviO, 1);
    assert.equal(reg[Y].sjeca, 17);
    assert.equal(reg[Y].otprema, 4);
    assert.equal(reg[Y].provjeraOk, true);
    assert.equal(reg[Y].xlsxId, 'XLSX');
    const ss = s.kreirani[0];
    assert.equal(ss.ime, 'ARHIVA ' + Y);
    assert.deepEqual(ss.listovi.map(l => l.naziv), ['ARHIVA_INFO', 'INDEKS_PRIMKA', 'INDEKS_OTPREMA', 'DINAMIKA']);
    assert.equal(s.props.ARHIVA_JOB, undefined, 'posao očišćen');
    assert.equal(s.mail.length, 1);
    assert.match(s.mail[0].subj, /✅/);
  });

  test('razlika sa INDEKS-om se prijavljuje (npr. rebuild nakon preseljenja odjela)', () => {
    const s = simulacija({ fajlovi, indeksP: [pRed(new Date(Y, 4, 10), 10)], indeksO: [oRed(new Date(Y, 11, 31), 4)] });
    s.ctx.ARH_pokreniExport(Y, 'test');
    s.ctx.ARH_nastavi();
    const reg = JSON.parse(s.props.ARHIVE_GODINA);
    assert.equal(reg[Y].provjeraOk, false);
    assert.equal(reg[Y].sjeca, 17, 'arhiva ipak ima sve iz fajlova');
    assert.match(s.mail[0].subj, /⚠️/);
    assert.match(s.mail[0].body, /mjesec 3/);
  });

  test('ponovni export zamjenjuje stari i preimenuje ga', () => {
    const s = simulacija({ fajlovi, indeksP: [], indeksO: [], registar: { [Y]: { id: 'STARI' } } });
    s.ctx.ARH_pokreniExport(Y, 'admin');
    s.ctx.ARH_nastavi();
    assert.match(s.files.STARI.ime, /zamijenjeno/);
    assert.notEqual(JSON.parse(s.props.ARHIVE_GODINA)[Y].id, 'STARI');
  });

  test('tekuća i buduća godina se ne mogu arhivirati', () => {
    const s = simulacija({ fajlovi, indeksP: [], indeksO: [] });
    const g = new Date().getFullYear();
    assert.throws(() => s.ctx.ARH_pokreniExport(g, 'x'), /završena godina/);
  });
});

describe('mod arhive — zahtjevi', () => {
  const props = { ARHIVE_GODINA: JSON.stringify({ 2025: { id: 'ARH25' } }) };
  const C = ucitaj({ PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null }) } });
  test('bez parametra arhiva: živa baza', () => {
    assert.equal(C.ARH_pripremiZahtjev('dashboard', undefined), null);
    assert.equal(C.ARH_kesPrefiks(), '');
  });
  test('čitanje arhivirane godine je dozvoljeno i keš dobija prefiks', () => {
    assert.equal(C.ARH_pripremiZahtjev('dashboard', '2025'), null);
    assert.equal(C.ARH_kesPrefiks(), 'arh2025_');
  });
  test('upis u arhivu se odbija', () => {
    assert.match(C.ARH_pripremiZahtjev('add-sjeca', '2025'), /samo pregled/);
    assert.match(C.ARH_pripremiZahtjev('sync-index', '2025'), /samo pregled/);
    assert.equal(C.ARH_kesPrefiks(), '', 'odbijen zahtjev ne ostavlja mod arhive');
  });
  test('nepostojeća arhiva', () => {
    assert.match(C.ARH_pripremiZahtjev('dashboard', '2019'), /ne postoji/);
  });
});

describe('API arhiva-export', () => {
  test('pokretanje exporta vraća sažetak posla (bez greške "length")', () => {
    const Y = new Date().getFullYear() - 1;
    const s = simulacija({ fajlovi: [{ id: 'F1', primka: [pRed(new Date(Y, 1, 1), 3)], otprema: [] }], indeksP: [], indeksO: [] });
    let odg = null;
    s.ctx.verifyUser = () => ({ tip: 'admin' });
    s.ctx.createJsonResponse = (d, ok) => { odg = { d, ok }; return odg; };
    s.ctx.handleArhivaExport(String(Y), 'admin', 'x');
    assert.equal(odg.ok, true, JSON.stringify(odg.d));
    assert.equal(odg.d.job.godina, Y);
    assert.equal(odg.d.job.ukupno, 1);
    // drugi klik dok posao radi: isti odgovor, bez novog fajla
    s.ctx.handleArhivaExport(String(Y), 'admin', 'x');
    assert.equal(odg.ok, true, JSON.stringify(odg.d));
    assert.equal(s.kreirani.length, 1);
  });
});

describe('stanje zaliha na dan 31.12.', () => {
  const vals = () => [
    ['ODJEL', 'ODJEL 5', 'OPIS', ...Array(20).fill('S')],
    ['RADILIŠTE', 'R', 'PROJEKAT', ...Array(20).fill(100)],
    ['IZVOĐAČ', 'I', 'SJEČA', ...Array(20).fill(50)],
    ['POSLOVOĐA', 'P', 'OTPREMA', ...Array(20).fill(30)],
    ['ZADNJA OTPREMA', '', 'ZALIHA', ...Array(20).fill(20)],
    [],
    ['ODJEL', 'ODJEL 6', 'OPIS', ...Array(20).fill('S')],
    ['RADILIŠTE', 'R', 'PROJEKAT', ...Array(20).fill(10)],
    ['IZVOĐAČ', 'I', 'SJEČA', ...Array(20).fill(5)],
    ['POSLOVOĐA', 'P', 'OTPREMA', ...Array(20).fill(3)],
    ['ZADNJA OTPREMA', '', 'ZALIHA', ...Array(20).fill(2)]
  ];
  test('oduzima samo unose iz nove godine i drži zalihu = sječa − otprema', () => {
    const Y = 2026;
    const ks = {}, ko = {};
    const pr = new Array(26).fill(0); pr[0] = new Date(Y + 1, 0, 2); pr[2] = 'Odjel 5'; pr[6] = 4; pr[25] = 4;
    const pr2 = pr.slice(); pr2[0] = new Date(Y, 11, 31); pr2[6] = 99;
    A.ARH_kasnijeDodaj(ks, [pr, pr2], 2, 6, Y);
    const ot = new Array(27).fill(0); ot[0] = new Date(Y + 1, 0, 3); ot[3] = 'ODJEL 5'; ot[7] = 1;
    A.ARH_kasnijeDodaj(ko, [ot], 3, 7, Y);
    const v = vals();
    assert.equal(A.ARH_korigujStanje(v, ks, ko), 1);
    assert.equal(v[2][3], 46, 'sječa 50 − 4');
    assert.equal(v[3][3], 29, 'otprema 30 − 1');
    assert.equal(v[4][3], 17, 'zaliha 20 − 4 + 1');
    assert.equal(v[2][4], 50, 'ostali sortimenti netaknuti');
    assert.equal(v[1][3], 100, 'projekat netaknut');
    assert.equal(v[8][3], 5, 'odjel 6 netaknut');
  });
  test('bez unosa iz nove godine ništa se ne mijenja', () => {
    const v = vals();
    assert.equal(A.ARH_korigujStanje(v, {}, {}), 0);
    assert.equal(v[4][3], 20);
  });
});

describe('export — otpornost', () => {
  const Y = new Date().getFullYear() - 1;
  const od = i => 'RISOVAC KRUPA ' + i;
  const v20 = k => { const a = Array(20).fill(12.34); a[19] = k; return a; };
  const veliki = n => Array.from({ length: n }, (_, i) => ({
    id: String(i).padStart(44, 'a'),
    primka: [[new Date(Y, 5, 1), 'P', od(i), 'R', 'I', 'PO', ...v20(10)], [new Date(Y + 1, 0, 2), 'P', od(i), 'R', 'I', 'PO', ...v20(3)]],
    otprema: [[new Date(Y + 1, 0, 2), 'O', 'K', od(i), 'R', 'I', 'PO', ...v20(1)]]
  }));
  const stanje = n => lazniSheet('STANJE_ZALIHA', Array.from({ length: n }, (_, i) => [
    ['ODJEL', od(i), 'OPIS', ...Array(20).fill('S')], ['', '', 'PROJEKAT', ...Array(20).fill(100)],
    ['', '', 'SJEČA', ...Array(20).fill(50)], ['', '', 'OTPREMA', ...Array(20).fill(30)], ['', '', 'ZALIHA', ...Array(20).fill(20)], ['', '', '', ...Array(20).fill('')]
  ]).flat());

  test('200 odjela sa unosima iz nove godine staje u limit od 9 KB i stanje je na 31.12.', () => {
    const s = simulacija({ fajlovi: veliki(200), indeksP: [], indeksO: [], bazaListovi: [stanje(200)] });
    s.ctx.ARH_pokreniExport(Y, 'test');
    s.ctx.ARH_nastavi();
    const reg = JSON.parse(s.props.ARHIVE_GODINA)[Y];
    assert.equal(reg.redoviP, 200);
    const ss = s.kreirani[0];
    const st = ss.getSheetByName('STANJE_ZALIHA').vals;
    assert.deepEqual([st[2][22], st[3][22], st[4][22]], [47, 29, 18]);
    assert.ok(!ss.listovi.some(l => l.naziv.startsWith('_')), 'radni listovi obrisani');
  });

  test('prekid usred fajla ne pravi duple redove', () => {
    const s = simulacija({ fajlovi: veliki(3), indeksP: [], indeksO: [], bazaListovi: [stanje(3)] });
    s.ctx.ARH_pokreniExport(Y, 'test');
    const orig = s.ctx.ARH_sacuvajJob_; let n = 0;
    s.ctx.ARH_sacuvajJob_ = j => { if (j && ++n === 2) throw new Error('prekid'); orig(j); };
    s.ctx.ARH_nastavi();
    assert.equal(s.triggeri().length, 1, 'zakazan nastavak');
    s.ctx.ARH_nastavi();
    assert.equal(s.kreirani[0].getSheetByName('INDEKS_PRIMKA').getLastRow(), 4);
    assert.equal(s.kreirani[0].getSheetByName('STANJE_ZALIHA').vals[2][22], 47);
  });

  test('prekid pri završetku: ponovni pokušaj uspijeva i ne korigira stanje dvaput', () => {
    const s = simulacija({ fajlovi: veliki(2), indeksP: [], indeksO: [], bazaListovi: [stanje(2)] });
    s.ctx.ARH_pokreniExport(Y, 'test');
    const ss = s.kreirani[0]; const ren = ss.rename; let puklo = false;
    ss.rename = n => { if (!puklo) { puklo = true; throw new Error('Service unavailable'); } ren(n); };
    s.ctx.ARH_nastavi();
    assert.equal(JSON.parse(s.props.ARHIVE_GODINA)[Y], undefined);
    s.ctx.ARH_nastavi();
    assert.ok(JSON.parse(s.props.ARHIVE_GODINA)[Y]);
    assert.equal(ss.getSheetByName('STANJE_ZALIHA').vals[2][22], 47);
  });

  test('zaglavljen posao iz stare verzije ne blokira novi export', () => {
    const s = simulacija({ fajlovi: veliki(1), indeksP: [], indeksO: [] });
    s.props.ARHIVA_JOB = JSON.stringify({ godina: Y, ssId: 'STARI', fajlovi: ['a'], idx: 0, greske: [], zadnjiNapredak: Date.now() });
    s.ctx.ARH_pokreniExport(Y, 'test');
    assert.equal(JSON.parse(s.props.ARHIVA_JOB).v, 2);
    assert.equal(s.files.STARI.trash, true);
  });
});

describe('plan (dinamika) po godini', () => {
  const izbor = (...a) => ({ ...A.ARH_izborDinamike(...a) });
  test('poseban list godine ima prednost', () => assert.deepEqual(izbor(true, [['DINAMIKA 2027']], 2026, new Date(2027, 0, 4)), { list: 'DINAMIKA 2026', sigurno: true }));
  test('naslov sa godinom odlučuje', () => {
    assert.equal(izbor(false, [['DINAMIKA 2026']], 2026, new Date(2027, 0, 4)).list, 'DINAMIKA');
    assert.equal(izbor(false, [['DINAMIKA 2026']], 2025, new Date(2026, 11, 23)).list, null);
  });
  test('bez godine u naslovu: samo januar naredne godine, uz upozorenje', () => {
    assert.deepEqual(izbor(false, [['DINAMIKA']], 2026, new Date(2027, 0, 4)), { list: 'DINAMIKA', sigurno: false });
    assert.equal(izbor(false, [['DINAMIKA']], 2025, new Date(2026, 11, 23)).list, null);
  });
});
