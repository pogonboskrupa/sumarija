// ========================================
// 📦 ARHIVA GODINE — automatski export podataka godine na jedno mjesto
// ========================================
// Dizajn: docs/superpowers/specs/2026-11-19-arhiva-godine-design.md
//
// Ukratko:
// - Prvog radnog dana u januaru u 22:00 (dnevni trigger ARH_autoProvjera) pravi se
//   fajl "ARHIVA <GODINA>" u folderu ARHIVA pored BAZA PODATAKA, + .xlsx kopija.
// - Izvor su FAJLOVI ODJELA iz radnog foldera i foldera "Odjeli <GODINA>" (samo redovi
//   te godine) — zato preseljenje odjela ili rebuild INDEKS-a ne može izgubiti podatke.
// - Listovi arhive se zovu isto kao u bazi (INDEKS_PRIMKA, INDEKS_OTPREMA, DINAMIKA,
//   STANJE_ZALIHA) pa postojeći handleri kasnije mogu čitati arhivu bez posebnog koda.
// - INDEKS je kontrola: zbirovi po mjesecima se porede, razlika se upisuje u ARHIVA_INFO.
// - Rad u koracima (limit 6 min): stanje posla je u Script Property ARHIVA_JOB, nastavak
//   preko jednokratnog triggera ARH_nastavi.
//
// Jednokratno podešavanje (iz Apps Script editora): pokreni setupArhivaTrigger().
// Probni export prošle godine (npr. 2025): pokreni ARHIVA_PROBNI_EXPORT().

const ARHIVA_CFG = {
  REGISTAR_PROP: 'ARHIVE_GODINA',
  JOB_PROP: 'ARHIVA_JOB',
  FOLDER_NAZIV: 'ARHIVA',
  SAT_OKIDACA: 22,
  BUDZET_MS: 4.5 * 60 * 1000,      // ostavi rezervu do limita od 6 min
  JOB_ZASTARIO_MS: 3 * 60 * 60 * 1000, // posao bez napretka 3 h = zaglavio
  TOLERANCIJA: 0.01,               // m³, razlika zbog zaokruživanja
  LISTOVI_KOPIJA: ['STANJE_ZALIHA', 'INFO', 'PREKLASIRANJE'], // DINAMIKA ide posebno (plan po godini)
  LIST_RAD: '_RAD',                // privremeno: fajlovi odjela za obradu
  LIST_KASNIJE: '_KASNIJE',        // privremeno: zbirovi unosa iz nove godine po odjelu
  MAX_GRESAKA: 20,                 // Script Property prima najviše 9 KB
  UKUPNO_PRIMKA: 25,               // PRIMKA_COL.UKUPNO
  UKUPNO_OTPREMA: 26               // OTPREMA_COL.UKUPNO
};

// ---------- Čiste funkcije (bez Apps Script servisa — testiraju se u Nodeu) ----------

/** Godina i mjesec (0–11) iz vrijednosti datuma u ćeliji: Date ili "dd.mm.yyyy" / "dd/mm/yyyy". */
function ARH_datumReda(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : { g: v.getFullYear(), m: v.getMonth() };
  if (typeof v === 'string') {
    const t = v.trim().match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})\.?$/);
    if (t) {
      const m = parseInt(t[2], 10) - 1;
      return m >= 0 && m <= 11 ? { g: parseInt(t[3], 10), m: m } : null;
    }
  }
  return null;
}

function ARH_filtrirajGodinu(rows, godina) {
  return rows.filter(function (r) { const d = ARH_datumReda(r[0]); return !!d && d.g === godina; });
}

function ARH_broj(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const n = parseFloat(String(v || '').replace(',', '.'));
  return isFinite(n) ? n : 0;
}

/** Zbir kolone UKUPNO po mjesecima (niz od 12). */
function ARH_zbiroviPoMjesecima(rows, ukupnoIdx) {
  const z = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  rows.forEach(function (r) {
    const d = ARH_datumReda(r[0]);
    if (d) z[d.m] += ARH_broj(r[ukupnoIdx]);
  });
  return z.map(function (x) { return Math.round(x * 100) / 100; });
}

/** Poređenje zbirova arhive i baze po mjesecima. */
function ARH_uporediZbirove(arhiva, baza, tol) {
  const t = tol == null ? ARHIVA_CFG.TOLERANCIJA : tol;
  const razlike = [];
  for (let m = 0; m < 12; m++) {
    const r = Math.round((arhiva[m] - baza[m]) * 100) / 100;
    if (Math.abs(r) > t) razlike.push({ mjesec: m + 1, arhiva: arhiva[m], baza: baza[m], razlika: r });
  }
  return { ok: razlike.length === 0, razlike: razlike };
}

/** Sortimenti (20 brojeva) redova NAKON 31.12. godine — za korekciju stanja na dan 31.12. */
function ARH_kasnijeDodaj(mapa, redovi, odjelIdx, sortStart, godina) {
  redovi.forEach(function (r) {
    const d = ARH_datumReda(r[0]);
    if (!d || d.g <= godina) return;
    const naziv = String(r[odjelIdx] || '').trim().toUpperCase();
    if (!naziv) return;
    const v = mapa[naziv] || (mapa[naziv] = new Array(20).fill(0));
    for (let i = 0; i < 20; i++) v[i] += ARH_broj(r[sortStart + i]);
  });
}

/**
 * Stanje zaliha na dan 31.12.: iz snimka (dan exporta) oduzima sječu/otpremu iz nove godine.
 * vals = vrijednosti lista STANJE_ZALIHA; blokovi od 5 redova (A=ODJEL, C=OPIS/PROJEKAT/SJEČA/OTPREMA/ZALIHA).
 * Vraća broj korigovanih odjela; mijenja vals.
 */
function ARH_korigujStanje(vals, kasnijeS, kasnijeO) {
  let n = 0;
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toUpperCase() !== 'ODJEL') continue;
    const naziv = String(vals[i][1] || '').trim().toUpperCase();
    const s = kasnijeS[naziv], o = kasnijeO[naziv];
    if (!s && !o) continue;
    let rs = -1, ro = -1, rz = -1;
    for (let j = i + 1; j <= i + 6 && j < vals.length; j++) {
      const lab = String(vals[j][2] || '').trim().toUpperCase();
      if (lab === 'SJEČA') rs = j; else if (lab === 'OTPREMA') ro = j; else if (lab === 'ZALIHA') rz = j;
    }
    for (let k = 0; k < 20; k++) {
      const c = 3 + k;
      if (rs >= 0 && s) vals[rs][c] = Math.round((ARH_broj(vals[rs][c]) - s[k]) * 100) / 100;
      if (ro >= 0 && o) vals[ro][c] = Math.round((ARH_broj(vals[ro][c]) - o[k]) * 100) / 100;
      if (rz >= 0) vals[rz][c] = Math.round((ARH_broj(vals[rz][c]) - (s ? s[k] : 0) + (o ? o[k] : 0)) * 100) / 100;
    }
    n++;
  }
  return n;
}

/**
 * Koji list nosi plan (dinamiku) za godinu. List DINAMIKA nema kolonu godine, pa vrijedi:
 * 1) "DINAMIKA <GODINA>" ako postoji; 2) DINAMIKA ako joj naslov (prva 2 reda) sadrži tu godinu;
 * 3) DINAMIKA bez godine u naslovu samo u januaru naredne godine (nesigurno — upisuje se napomena).
 * Inače nema plana: bolje prazno nego plan pogrešne godine.
 */
function ARH_izborDinamike(imaListGodine, naslovniRedovi, godina, sada) {
  if (imaListGodine) return { list: 'DINAMIKA ' + godina, sigurno: true };
  if (!naslovniRedovi) return { list: null, sigurno: true };
  const godine = (naslovniRedovi.map(function (r) { return r.join(' '); }).join(' ').match(/\b20\d\d\b/g) || []).map(Number);
  if (godine.length) return { list: godine.indexOf(godina) !== -1 ? 'DINAMIKA' : null, sigurno: true };
  const januarNaredne = sada.getFullYear() === godina + 1 && sada.getMonth() === 0;
  return { list: januarNaredne ? 'DINAMIKA' : null, sigurno: !januarNaredne };
}

/** Dodaje grešku u posao bez ponavljanja i bez prekoračenja limita zapisa. */
function ARH_dodajGresku(job, poruka) {
  if (job.greske.indexOf(poruka) !== -1) return;
  job.brojGresaka = (job.brojGresaka || 0) + 1;
  if (job.greske.length < ARHIVA_CFG.MAX_GRESAKA) job.greske.push(poruka);
}

/** neradni: lista "MM-DD" (npr. ['01-01','01-02']). */
function ARH_jeRadniDan(d, neradni) {
  const dan = d.getDay();
  if (dan === 0 || dan === 6) return false;
  const k = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return (neradni || []).indexOf(k) === -1;
}

function ARH_prviRadniDanJanuara(godina, neradni) {
  const d = new Date(godina, 0, 1);
  while (!ARH_jeRadniDan(d, neradni)) d.setDate(d.getDate() + 1);
  return d;
}

/**
 * Da li dnevni okidač treba pokrenuti automatski export prošle godine.
 * Radi samo u januaru, na radni dan, ako prošla godina nije arhivirana i ne radi drugi posao.
 * Ako prvi radni dan propadne (greška), pokušava se idući radni dan.
 */
function ARH_trebaAutoExport(sada, registar, neradni, jobRadi) {
  const godina = sada.getFullYear() - 1;
  if (sada.getMonth() !== 0) return { pokreni: false, godina: godina, razlog: 'nije januar' };
  if (!ARH_jeRadniDan(sada, neradni)) return { pokreni: false, godina: godina, razlog: 'nije radni dan' };
  if (registar && registar[String(godina)]) return { pokreni: false, godina: godina, razlog: 'već arhivirano' };
  if (jobRadi) return { pokreni: false, godina: godina, razlog: 'export već radi' };
  return { pokreni: true, godina: godina, razlog: 'prvi radni dan bez arhive' };
}

/** Prepoznaje folder "Odjeli 2026" / "ODJELI 2026" / "2026 ODJELI". */
function ARH_jeFolderOdjelaGodine(naziv, godina) {
  const n = String(naziv || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return n === 'odjeli ' + godina || n === godina + ' odjeli';
}

// ---------- Registar arhiva ----------

function ARH_registar() {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty(ARHIVA_CFG.REGISTAR_PROP) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function ARH_sacuvajRegistar_(r) {
  PropertiesService.getScriptProperties().setProperty(ARHIVA_CFG.REGISTAR_PROP, JSON.stringify(r));
}

/** ID arhive za godinu ili null. Kasnije koristi getBazaSpreadsheet(year). */
function getArhivaId(godina) {
  const e = ARH_registar()[String(godina)];
  if (!e) return null;
  return typeof e === 'string' ? e : (e.id || null);
}

// ---------- Posao (job) ----------

function ARH_ucitajJob_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(ARHIVA_CFG.JOB_PROP) || 'null'); }
  catch (e) { return null; }
}

function ARH_sacuvajJob_(job) {
  const p = PropertiesService.getScriptProperties();
  if (job) p.setProperty(ARHIVA_CFG.JOB_PROP, JSON.stringify(job));
  else p.deleteProperty(ARHIVA_CFG.JOB_PROP);
}

function ARH_jobRadi_(job) {
  // v2: posao iz starije verzije (zaglavljen na limitu od 9 KB) se ne nastavlja
  return !!job && job.v === 2 && (Date.now() - (job.zadnjiNapredak || job.start || 0)) < ARHIVA_CFG.JOB_ZASTARIO_MS;
}

function ARH_folderArhive_() {
  const parents = DriveApp.getFileById(BAZA_PODATAKA_ID).getParents();
  const parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  const it = parent.getFoldersByName(ARHIVA_CFG.FOLDER_NAZIV);
  return it.hasNext() ? it.next() : parent.createFolder(ARHIVA_CFG.FOLDER_NAZIV);
}

/** Fajlovi odjela: radni folder + "Odjeli <godina>" (kao podfolder radnog ili pored njega). */
function ARH_fajloviOdjela_(godina) {
  const radni = DriveApp.getFolderById(ODJELI_FOLDER_ID);
  const folderi = [{ f: radni, naziv: radni.getName() }];
  const kandidati = [radni];
  const rp = radni.getParents();
  while (rp.hasNext()) kandidati.push(rp.next());
  kandidati.forEach(function (k) {
    const sub = k.getFolders();
    while (sub.hasNext()) {
      const s = sub.next();
      if (ARH_jeFolderOdjelaGodine(s.getName(), godina) && !folderi.some(function (x) { return x.f.getId() === s.getId(); })) {
        folderi.push({ f: s, naziv: s.getName() });
      }
    }
  });
  const vidjeni = {};
  const fajlovi = [];
  folderi.forEach(function (x) {
    const it = x.f.getFilesByType(MimeType.GOOGLE_SHEETS);
    while (it.hasNext()) {
      const file = it.next();
      if (vidjeni[file.getId()]) continue;
      vidjeni[file.getId()] = true;
      fajlovi.push(file.getId());
    }
  });
  return { fajlovi: fajlovi, folderi: folderi.map(function (x) { return x.naziv; }) };
}

function ARH_zaglavlje_(baza, naziv, rezervni) {
  const sh = baza.getSheetByName(naziv);
  if (sh && sh.getLastColumn() > 0) return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  return rezervni;
}

/**
 * Pokreće export godine. Vraća stanje posla. Ne čeka kraj: obrada ide u triggeru ARH_nastavi.
 * pokrenuo: korisničko ime ili 'auto'.
 */
function ARH_pokreniExport(godina, pokrenuo) {
  godina = parseInt(godina, 10);
  const tekuca = new Date().getFullYear();
  if (!godina || godina >= tekuca) throw new Error('Može se arhivirati samo završena godina (prije ' + tekuca + ').');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Drugi proces radi, pokušaj ponovo za minut.');
  try {
    const stari = ARH_ucitajJob_();
    if (ARH_jobRadi_(stari)) return { uToku: true, job: stari };
    if (stari && stari.ssId) {
      try { DriveApp.getFileById(stari.ssId).setTrashed(true); } catch (e) { /* zaglavljeni pokušaj */ }
    }

    const izvori = ARH_fajloviOdjela_(godina);
    const baza = SpreadsheetApp.openById(BAZA_PODATAKA_ID);
    const ss = SpreadsheetApp.create('ARHIVA ' + godina + ' (u izradi)');
    const file = DriveApp.getFileById(ss.getId());
    file.moveTo(ARH_folderArhive_());

    const shP = ss.getSheets()[0];
    shP.setName('INDEKS_PRIMKA');
    const hP = ARH_zaglavlje_(baza, 'INDEKS_PRIMKA', ['DATUM', 'PRIMAČ', 'ODJEL', 'RADILIŠTE', 'IZVOĐAČ', 'POSLOVOĐA'].concat(SORTIMENTI_NAZIVI));
    shP.getRange(1, 1, 1, hP.length).setValues([hP]);
    const shO = ss.insertSheet('INDEKS_OTPREMA');
    const hO = ARH_zaglavlje_(baza, 'INDEKS_OTPREMA', ['DATUM', 'OTPREMAČ', 'KUPAC', 'ODJEL', 'RADILIŠTE', 'IZVOĐAČ', 'POSLOVOĐA'].concat(SORTIMENTI_NAZIVI));
    shO.getRange(1, 1, 1, hO.length).setValues([hO]);

    // Lista fajlova i međuzbirovi žive u samom fajlu arhive, ne u Script Property (limit 9 KB)
    const rad = ss.insertSheet(ARHIVA_CFG.LIST_RAD);
    if (izvori.fajlovi.length) {
      rad.getRange(1, 1, izvori.fajlovi.length, 1).setValues(izvori.fajlovi.map(function (id) { return [id]; }));
    }
    ss.insertSheet(ARHIVA_CFG.LIST_KASNIJE);
    SpreadsheetApp.flush();

    const job = {
      v: 2, godina: godina, ssId: ss.getId(), ukupno: izvori.fajlovi.length, folderi: izvori.folderi,
      idx: 0, redoviP: 0, redoviO: 0, redoviK: 0, odjeli: 0, greske: [], brojGresaka: 0,
      pokrenuo: pokrenuo || 'nepoznato', start: Date.now(), zadnjiNapredak: Date.now()
    };
    ARH_sacuvajJob_(job);
    ARH_zakaziNastavak_();
    return { uToku: true, job: job };
  } finally {
    lock.releaseLock();
  }
}

function ARH_zakaziNastavak_() {
  ARH_obrisiTriggere_('ARH_nastavi');
  ScriptApp.newTrigger('ARH_nastavi').timeBased().after(30 * 1000).create();
}

function ARH_obrisiTriggere_(fn) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t);
  });
}

function ARH_dodajRedove_(sheet, rows, sirina) {
  if (!rows.length) return;
  const norm = rows.map(function (r) {
    if (r.length > sirina) return r.slice(0, sirina);
    if (r.length < sirina) return r.concat(new Array(sirina - r.length).fill(''));
    return r;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, norm.length, sirina).setValues(norm);
}

/** Briše redove upisane poslije zadnjeg sačuvanog napretka (prekid usred fajla) — bez duplikata. */
function ARH_odsijeci_(sheet, zadnjiRed) {
  const n = sheet.getLastRow();
  if (n > zadnjiRed) sheet.getRange(zadnjiRed + 1, 1, n - zadnjiRed, sheet.getLastColumn()).clearContent();
}

/** Redovi za list _KASNIJE: [tip, odjel, 20 sortimenata]. */
function ARH_kasnijeURedove(tip, mapa) {
  return Object.keys(mapa).map(function (naziv) {
    return [tip, naziv].concat(mapa[naziv].map(function (x) { return Math.round(x * 100) / 100; }));
  });
}

function ARH_kasnijeIzRedova(redovi, tip) {
  const mapa = {};
  redovi.forEach(function (r) {
    if (r[0] !== tip) return;
    const v = mapa[r[1]] || (mapa[r[1]] = new Array(20).fill(0));
    for (let i = 0; i < 20; i++) v[i] += ARH_broj(r[2 + i]);
  });
  return mapa;
}

/** Trigger: obrađuje fajlove odjela dok ima vremena, pa zakaže nastavak ili završi. */
function ARH_nastavi() {
  const pocetak = Date.now();
  ARH_obrisiTriggere_('ARH_nastavi');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { ARH_zakaziNastavak_(); return; }
  let job;
  try {
    job = ARH_ucitajJob_();
    if (!job || job.v !== 2) return;
    const ss = SpreadsheetApp.openById(job.ssId);
    const shP = ss.getSheetByName('INDEKS_PRIMKA');
    const shO = ss.getSheetByName('INDEKS_OTPREMA');
    const shK = ss.getSheetByName(ARHIVA_CFG.LIST_KASNIJE);
    const wP = shP.getLastColumn(), wO = shO.getLastColumn();
    const fajlovi = job.idx < job.ukupno
      ? ss.getSheetByName(ARHIVA_CFG.LIST_RAD).getRange(1, 1, job.ukupno, 1).getValues().map(function (r) { return String(r[0]); })
      : [];
    if (job.idx < job.ukupno) {
      ARH_odsijeci_(shP, job.redoviP + 1);
      ARH_odsijeci_(shO, job.redoviO + 1);
      ARH_odsijeci_(shK, job.redoviK);
    }

    while (job.idx < job.ukupno) {
      if (Date.now() - pocetak > ARHIVA_CFG.BUDZET_MS) {
        ARH_sacuvajJob_(job);
        ARH_zakaziNastavak_();
        return;
      }
      const id = fajlovi[job.idx];
      let res = null;
      try {
        res = IDX_readOneFileBoth_(id);
      } catch (e) {
        ARH_dodajGresku(job, id + ': ' + String(e).slice(0, 150));
      }
      if (res) {
        const ks = {}, ko = {};
        ARH_kasnijeDodaj(ks, res.primka, 2, 6, job.godina);
        ARH_kasnijeDodaj(ko, res.otprema, 3, 7, job.godina);
        const k = ARH_kasnijeURedove('S', ks).concat(ARH_kasnijeURedove('O', ko));
        const p = ARH_filtrirajGodinu(res.primka, job.godina);
        const o = ARH_filtrirajGodinu(res.otprema, job.godina);
        ARH_dodajRedove_(shP, p, wP);
        ARH_dodajRedove_(shO, o, wO);
        ARH_dodajRedove_(shK, k, 22);
        SpreadsheetApp.flush();
        job.redoviK += k.length;
        job.redoviP += p.length;
        job.redoviO += o.length;
        if (p.length || o.length) job.odjeli++;
      }
      job.idx++;
      job.zadnjiNapredak = Date.now();
      ARH_sacuvajJob_(job);
    }
    ARH_zavrsi_(job, ss);
  } catch (e) {
    Logger.log('ARHIVA greška: ' + e);
    if (job) { ARH_dodajGresku(job, 'Prekid: ' + String(e).slice(0, 200)); ARH_sacuvajJob_(job); }
    // Pokušaj ponovo, ali ne vječno: posao bez napretka 3 h se napušta (auto okidač ga
    // idući radni dan pokreće ispočetka, a ručni export čisti nedovršeni fajl).
    if (job && ARH_jobRadi_(job)) ARH_zakaziNastavak_();
  } finally {
    lock.releaseLock();
  }
}

/** Nov prazan list; postojeći istog imena (prekinut raniji pokušaj) se zamjenjuje. */
function ARH_noviList_(ss, naziv, pozicija) {
  const stari = ss.getSheetByName(naziv);
  if (stari) ss.deleteSheet(stari);
  return pozicija == null ? ss.insertSheet(naziv) : ss.insertSheet(naziv, pozicija);
}

function ARH_kopirajListVrijednosti_(izvor, cilj, naziv, noviNaziv) {
  const sh = izvor.getSheetByName(naziv);
  if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return false;
  const vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  const t = ARH_noviList_(cilj, noviNaziv || naziv);
  t.getRange(1, 1, vals.length, vals[0].length).setValues(vals);
  return true;
}

function ARH_zbiroviLista_(sheet, godina, ukupnoIdx) {
  if (!sheet || sheet.getLastRow() < 2) return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  return ARH_zbiroviPoMjesecima(ARH_filtrirajGodinu(rows, godina), ukupnoIdx);
}

function ARH_zavrsi_(job, ss) {
  const g = job.godina;
  const baza = SpreadsheetApp.openById(BAZA_PODATAKA_ID);
  const shP = ss.getSheetByName('INDEKS_PRIMKA');
  const shO = ss.getSheetByName('INDEKS_OTPREMA');
  [shP, shO].forEach(function (sh) {
    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).sort({ column: 1, ascending: true });
      sh.getRange(2, 1, sh.getLastRow() - 1, 1).setNumberFormat('dd.mm.yyyy');
    }
    sh.setFrozenRows(1);
  });

  // Ponovljen pokušaj poslije brisanja radnih listova: već korigovano stanje se ne kopira ponovo
  const kopirani = ARHIVA_CFG.LISTOVI_KOPIJA.filter(function (n) {
    if (job.stanjeGotovo && ss.getSheetByName(n)) return true;
    return ARH_kopirajListVrijednosti_(baza, ss, n);
  });

  const shD = baza.getSheetByName('DINAMIKA');
  const naslov = shD && shD.getLastRow() > 0
    ? shD.getRange(1, 1, Math.min(2, shD.getLastRow()), shD.getLastColumn()).getValues() : null;
  const din = ARH_izborDinamike(!!baza.getSheetByName('DINAMIKA ' + g), naslov, g, new Date());
  const imaPlan = !!din.list && ARH_kopirajListVrijednosti_(baza, ss, din.list, 'DINAMIKA');
  if (imaPlan) kopirani.push('DINAMIKA');
  const planTxt = !imaPlan ? 'NEMA — dodajte u bazu list "DINAMIKA ' + g + '" i ponovite export'
    : 'iz lista ' + din.list + (din.sigurno ? '' : ' — PROVJERITE da je to plan za ' + g);

  // Stanje zaliha je snimak na dan exporta; vraćamo ga na 31.12. (oduzimamo unose iz nove godine)
  let korigovano = job.korigovano || 0;
  if (!job.stanjeGotovo && kopirani.indexOf('STANJE_ZALIHA') !== -1) {
    const shS = ss.getSheetByName('STANJE_ZALIHA');
    if (shS && shS.getLastRow() > 0) {
      const sv = shS.getRange(1, 1, shS.getLastRow(), shS.getLastColumn()).getValues();
      const shK = ss.getSheetByName(ARHIVA_CFG.LIST_KASNIJE);
      const kr = shK && job.redoviK ? shK.getRange(1, 1, job.redoviK, 22).getValues() : [];
      korigovano = ARH_korigujStanje(sv, ARH_kasnijeIzRedova(kr, 'S'), ARH_kasnijeIzRedova(kr, 'O'));
      if (korigovano) shS.getRange(1, 1, sv.length, sv[0].length).setValues(sv);
    }
  }

  // Kontrola: zbirovi arhive (iz fajlova odjela) naspram INDEKS-a u bazi
  const zP = ARH_zbiroviLista_(shP, g, ARHIVA_CFG.UKUPNO_PRIMKA);
  const zO = ARH_zbiroviLista_(shO, g, ARHIVA_CFG.UKUPNO_OTPREMA);
  const bP = ARH_zbiroviLista_(baza.getSheetByName('INDEKS_PRIMKA'), g, PRIMKA_COL.UKUPNO);
  const bO = ARH_zbiroviLista_(baza.getSheetByName('INDEKS_OTPREMA'), g, OTPREMA_COL.UKUPNO);
  const pP = ARH_uporediZbirove(zP, bP);
  const pO = ARH_uporediZbirove(zO, bO);
  const ok = pP.ok && pO.ok && job.greske.length === 0;
  const suma = function (a) { return Math.round(a.reduce(function (s, x) { return s + x; }, 0) * 100) / 100; };
  const sada = new Date();
  const datumTxt = Utilities.formatDate(sada, 'Europe/Sarajevo', 'dd.MM.yyyy HH:mm');

  const info = ARH_noviList_(ss, 'ARHIVA_INFO', 0);
  const red = [
    ['ARHIVA GODINE', g],
    ['Napravljeno', datumTxt],
    ['Pokrenuo', job.pokrenuo],
    ['Izvor', 'Fajlovi odjela: ' + job.folderi.join(', ')],
    ['Fajlova pregledano', job.ukupno],
    ['Odjela sa podacima ' + g, job.odjeli],
    ['Redova sječe (primka)', job.redoviP],
    ['Redova otpreme', job.redoviO],
    ['Ukupno sječa m³', suma(zP)],
    ['Ukupno otprema m³', suma(zO)],
    ['Kopirani listovi', kopirani.join(', ') || '—'],
    ['Plan (dinamika)', planTxt],
    ['Stanje zaliha na dan 31.12.' + g, korigovano ? 'korigovano za ' + korigovano + ' odjela (oduzeti unosi iz nove godine)' : 'snimak na dan exporta (nema unosa iz nove godine)'],
    ['Provjera sa INDEKS-om', ok ? 'OK — zbirovi se slažu' : 'UPOZORENJE — vidi ispod'],
    ['', ''],
    ['Mjesec', 'Sječa arhiva', 'Sječa INDEKS', 'Otprema arhiva', 'Otprema INDEKS']
  ];
  info.getRange(1, 1, red.length - 1, 2).setValues(red.slice(0, -1));
  info.getRange(red.length, 1, 1, 5).setValues([red[red.length - 1]]);
  const mj = [];
  for (let m = 0; m < 12; m++) mj.push([m + 1, zP[m], bP[m], zO[m], bO[m]]);
  info.getRange(red.length + 1, 1, 12, 5).setValues(mj);
  if (job.greske.length) {
    const r0 = red.length + 14;
    info.getRange(r0, 1).setValue('Greške pri čitanju fajlova');
    info.getRange(r0 + 1, 1, job.greske.length, 1).setValues(job.greske.map(function (x) { return [x]; }));
  }
  info.getRange(1, 1, red.length, 1).setFontWeight('bold');
  info.autoResizeColumns(1, 5);

  // Zaštita: u arhivi uređuje samo vlasnik
  ss.getSheets().forEach(function (sh) {
    try {
      if (sh.getName().charAt(0) === '_') return; // radni listovi se brišu na kraju
      const p = sh.protect().setDescription('Arhiva ' + g + ' — samo za čitanje');
      p.removeEditors(p.getEditors());
      if (p.canDomainEdit()) p.setDomainEdit(false);
    } catch (e) { Logger.log('Zaštita lista ' + sh.getName() + ': ' + e); }
  });

  const registar = ARH_registar();
  const folder = ARH_folderArhive_();
  const stariUnos = registar[String(g)];
  const datumKratko = Utilities.formatDate(sada, 'Europe/Sarajevo', 'dd.MM.yyyy');
  if (stariUnos) {
    const staro = typeof stariUnos === 'string' ? { id: stariUnos } : stariUnos;
    [staro.id, staro.xlsxId].forEach(function (id) {
      if (!id) return;
      try {
        const f = DriveApp.getFileById(id);
        if (f.getName().indexOf('zamijenjeno') !== -1) return;
        f.setName(f.getName().replace(/(\.xlsx)?$/, ' (zamijenjeno ' + datumKratko + ')$1'));
      } catch (e) { /* stari fajl obrisan ručno */ }
    });
  }
  SpreadsheetApp.flush();
  job.stanjeGotovo = true;
  job.korigovano = korigovano;
  ARH_sacuvajJob_(job);
  [ARHIVA_CFG.LIST_RAD, ARHIVA_CFG.LIST_KASNIJE].forEach(function (n) {
    const r = ss.getSheetByName(n);
    if (r) ss.deleteSheet(r);
  });
  ss.rename('ARHIVA ' + g);
  SpreadsheetApp.flush();

  let xlsxId = null;
  try {
    const url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx';
    const blob = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } })
      .getBlob().setName('ARHIVA ' + g + '.xlsx');
    xlsxId = folder.createFile(blob).getId();
  } catch (e) {
    ARH_dodajGresku(job, 'xlsx kopija nije napravljena: ' + String(e).slice(0, 150));
  }

  registar[String(g)] = {
    id: ss.getId(), xlsxId: xlsxId, datum: datumTxt, pokrenuo: job.pokrenuo,
    redoviP: job.redoviP, redoviO: job.redoviO, sjeca: suma(zP), otprema: suma(zO),
    provjeraOk: ok, razlike: pP.razlike.length + pO.razlike.length, greske: job.brojGresaka, plan: imaPlan
  };
  ARH_sacuvajRegistar_(registar);
  ARH_sacuvajJob_(null);
  try { invalidateAllCache(); } catch (e) { /* keš nije kritičan */ }

  ARH_posaljiIzvjestaj_(g, registar[String(g)], pP, pO, job.greske, ss.getUrl());
}

function ARH_posaljiIzvjestaj_(g, unos, pP, pO, greske, url) {
  try {
    const email = PropertiesService.getScriptProperties().getProperty('ARHIVA_EMAIL') ||
      DriveApp.getFileById(BAZA_PODATAKA_ID).getOwner().getEmail();
    if (!email) return;
    const linije = [
      'Arhiva ' + g + ' je napravljena ' + unos.datum + ' (pokrenuo: ' + unos.pokrenuo + ').',
      'Sječa: ' + unos.sjeca + ' m³ (' + unos.redoviP + ' redova), otprema: ' + unos.otprema + ' m³ (' + unos.redoviO + ' redova).',
      unos.provjeraOk ? 'Provjera sa INDEKS-om: OK.' : 'UPOZORENJE: zbirovi se ne slažu sa INDEKS-om ili je bilo grešaka — vidi list ARHIVA_INFO.'
    ];
    pP.razlike.concat(pO.razlike).forEach(function (r) {
      linije.push('  mjesec ' + r.mjesec + ': arhiva ' + r.arhiva + ', INDEKS ' + r.baza + ' (razlika ' + r.razlika + ')');
    });
    greske.forEach(function (x) { linije.push('  greška: ' + x); });
    linije.push('', url);
    MailApp.sendEmail(email, (unos.provjeraOk ? '✅' : '⚠️') + ' Arhiva ' + g + ' — Šumarija', linije.join('\n'));
  } catch (e) {
    Logger.log('ARHIVA email nije poslan: ' + e);
  }
}

function ARH_jobSazetak_(job) {
  if (!job) return null;
  return {
    godina: job.godina, obradjeno: job.idx, ukupno: job.ukupno || 0,
    redoviP: job.redoviP, redoviO: job.redoviO, greske: job.greske.length,
    pokrenuo: job.pokrenuo, start: job.start
  };
}

// ---------- Okidači ----------

/**
 * U decembru jednom sačuva plan tekuće godine u list "DINAMIKA <GODINA>", da ga unos plana za
 * narednu godinu ne prepiše prije exporta arhive. Postojeći list se nikad ne mijenja.
 */
function ARH_sacuvajDinamiku_() {
  const sada = new Date();
  if (sada.getMonth() !== 11) return false;
  const g = sada.getFullYear();
  const baza = SpreadsheetApp.openById(BAZA_PODATAKA_ID);
  const shD = baza.getSheetByName('DINAMIKA');
  if (!shD || shD.getLastRow() < 1 || baza.getSheetByName('DINAMIKA ' + g)) return false;
  const naslov = shD.getRange(1, 1, Math.min(2, shD.getLastRow()), shD.getLastColumn()).getValues();
  const godine = naslov.map(function (r) { return r.join(' '); }).join(' ').match(/\b20\d\d\b/g);
  if (godine && godine.indexOf(String(g)) === -1) return false; // već upisan plan druge godine
  return ARH_kopirajListVrijednosti_(baza, baza, 'DINAMIKA', 'DINAMIKA ' + g);
}

/** Dnevni trigger u 22:00 — automatski export prošle godine prvog radnog dana u januaru. */
function ARH_autoProvjera() {
  try { ARH_sacuvajDinamiku_(); } catch (e) { Logger.log('DINAMIKA snimak: ' + e); }
  const job = ARH_ucitajJob_();
  const odluka = ARH_trebaAutoExport(new Date(), ARH_registar(), ARHIVA_NERADNI_DANI, ARH_jobRadi_(job));
  Logger.log('ARHIVA auto: ' + JSON.stringify(odluka));
  if (odluka.pokreni) ARH_pokreniExport(odluka.godina, 'auto');
}

/** Jednokratno pokrenuti iz Apps Script editora. */
function setupArhivaTrigger() {
  ARH_obrisiTriggere_('ARH_autoProvjera');
  ScriptApp.newTrigger('ARH_autoProvjera').timeBased().atHour(ARHIVA_CFG.SAT_OKIDACA).everyDays(1)
    .inTimezone('Europe/Sarajevo').create();
  ARH_sacuvajDinamiku_();
  const g = new Date().getFullYear();
  Logger.log('Arhiva: dnevni okidač u ' + ARHIVA_CFG.SAT_OKIDACA + ':00. Export ' + g + ' će se pokrenuti ' +
    Utilities.formatDate(ARH_prviRadniDanJanuara(g + 1, ARHIVA_NERADNI_DANI), 'Europe/Sarajevo', 'dd.MM.yyyy'));
}

/** Probni export prošle godine (iz editora), npr. 2025 dok je tekuća 2026. */
function ARHIVA_PROBNI_EXPORT() {
  const r = ARH_pokreniExport(new Date().getFullYear() - 1, 'editor (probno)');
  Logger.log(JSON.stringify(r));
}

// ---------- API ----------

function handleArhivaGodine(username, password) {
  const user = verifyUser(username, password);
  if (!user) return createJsonResponse({ error: 'Invalid credentials' }, false);
  const r = ARH_registar();
  const lista = Object.keys(r).sort().reverse().map(function (g) {
    const e = typeof r[g] === 'string' ? { id: r[g] } : r[g];
    return {
      godina: parseInt(g, 10), datum: e.datum || '', pokrenuo: e.pokrenuo || '',
      redoviP: e.redoviP || 0, redoviO: e.redoviO || 0, sjeca: e.sjeca || 0, otprema: e.otprema || 0,
      provjeraOk: e.provjeraOk !== false
    };
  });
  return createJsonResponse({ success: true, arhive: lista, tekuca: new Date().getFullYear() }, true);
}

function ARH_jeAdmin_(username, password) {
  const user = verifyUser(username, password);
  return !!user && String(user.tip || '').toLowerCase() === 'admin';
}

function handleArhivaExport(year, username, password) {
  if (!ARH_jeAdmin_(username, password)) return createJsonResponse({ error: 'Samo admin može pokrenuti arhiviranje' }, false);
  try {
    const r = ARH_pokreniExport(year, username);
    return createJsonResponse({ success: true, uToku: r.uToku, job: ARH_jobSazetak_(r.job) }, true);
  } catch (e) {
    return createJsonResponse({ error: String(e.message || e) }, false);
  }
}

function handleArhivaStatus(username, password) {
  if (!ARH_jeAdmin_(username, password)) return createJsonResponse({ error: 'Samo admin' }, false);
  const job = ARH_ucitajJob_();
  return createJsonResponse({
    success: true, job: ARH_jobSazetak_(job), radi: ARH_jobRadi_(job), registar: ARH_registar(),
    autoExport: Utilities.formatDate(ARH_prviRadniDanJanuara(new Date().getFullYear() + 1, ARHIVA_NERADNI_DANI), 'Europe/Sarajevo', 'dd.MM.yyyy') + ' u ' + ARHIVA_CFG.SAT_OKIDACA + ':00'
  }, true);
}

// ---------- Čitanje arhive (faza 2) ----------
// Aplikacija u "modu arhive" šalje parametar arhiva=<GODINA> uz svaki zahtjev.
// doGet tada postavi ARH_ZAHTJEV_GODINA, a svi handleri dobiju arhivu preko
// getBazaSpreadsheet() (listovi u arhivi se zovu isto kao u bazi). Dozvoljeni su
// samo putevi koji čitaju — unosi, odobravanja i sinhronizacija se odbijaju.

let ARH_ZAHTJEV_GODINA = null;

const ARH_PUTANJE_ARHIVE = [
  'login', 'stats', 'dashboard', 'sortimenti', 'primaci', 'otpremaci', 'kupci', 'odjeli',
  'primac-detail', 'otpremac-detail', 'primac-odjeli', 'otpremac-odjeli', 'odjeli-all',
  'primac-detail-admin', 'primac-odjeli-admin', 'get-odjeli-list', 'mjesecni-sortimenti',
  'primaci-daily', 'otpremaci-daily', 'daily-chart', 'primaci-by-radiliste',
  'otpremaci-by-radiliste', 'primaci-by-izvodjac', 'primaci-sortimenti-by-primac',
  'otpremaci-sortimenti-by-otpremac', 'primke', 'otpreme', 'get_dinamika', 'stanje-zaliha',
  'poslovodja-aktivnost', 'poslovodja-radilista', 'get-preklasiranja', 'arhiva-godine', 'arhiva-status'
];

/** Vraća null ako je zahtjev u redu (i postavlja godinu arhive), inače poruku greške. */
function ARH_pripremiZahtjev(path, arhivaParam) {
  ARH_ZAHTJEV_GODINA = null;
  if (arhivaParam == null || arhivaParam === '') return null;
  const g = parseInt(arhivaParam, 10);
  if (!g) return 'Neispravna godina arhive';
  if (ARH_PUTANJE_ARHIVE.indexOf(path) === -1) return 'U arhivi ' + g + ' ovo nije dostupno (samo pregled)';
  if (!getArhivaId(g)) return 'Arhiva ' + g + ' ne postoji';
  ARH_ZAHTJEV_GODINA = g;
  return null;
}

/** Baza za čitanje: arhiva izabrane godine ili živa baza. */
function getBazaSpreadsheet() {
  if (ARH_ZAHTJEV_GODINA) return SpreadsheetApp.openById(getArhivaId(ARH_ZAHTJEV_GODINA));
  return SpreadsheetApp.openById(BAZA_PODATAKA_ID);
}

/** Prefiks za server keš da se arhiva i živa godina ne miješaju. */
function ARH_kesPrefiks() {
  return ARH_ZAHTJEV_GODINA ? 'arh' + ARH_ZAHTJEV_GODINA + '_' : '';
}
