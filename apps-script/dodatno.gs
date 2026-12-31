// ========================================
// DODATNO — pitanja slobodnim tekstom (samo Tehnolog)
// ========================================
// Gemini samo prevodi pitanje u filter (period, imena, sortimenti, raspored tabele).
// Količine računa aplikacija iz svojih podataka; baza se Googleu NE šalje, samo tekst pitanja.
//
// Project Settings → Script properties (nikad u kod, repozitorij je javan):
//   DODATNO_SIFRA  šifra za otvaranje
//   GEMINI_KLJUC   API ključ (bez njega rade samo filteri)
//   GEMINI_MODEL   opcionalno, ako treba drugi model

// Drugi se koristi ako prvi bude ugašen ili preopterećen
const DOD_MODELI = ['gemini-3.8-flash', 'gemini-flash-latest'];
const DOD_KORISNIK = 'tehnolog za gazdovanje sumama';
const DOD_MAX_POKUSAJA = 5;
const DOD_PAUZA_MIN = 15;

const DOD_DIMENZIJE = ['RADNIK', 'KUPAC', 'ODJEL', 'RADILISTE', 'IZVODJAC', 'POSLOVODJA', 'SORTIMENT', 'DAN', 'MJESEC', 'GODINA'];
const DOD_SORTIMENTI = ['F/L Č', 'I Č', 'II Č', 'III Č', 'RD', 'CEL.DUGA', 'CEL.CIJEPANA', 'ŠKART',
  'F/L L', 'I L', 'II L', 'III L', 'OGR.DUGI', 'OGR.CIJEPANI', 'GULE',
  'TRUPCI Č', 'ČETINARI', 'TRUPCI L', 'LIŠĆARI'];

function DOD_norm_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

/** Prijava Tehnologa + šifra. Vraća null ako je u redu, inače poruku greške. */
function DOD_provjeri_(p) {
  const l = JSON.parse(handleLogin(p.username, p.password).getContent());
  if (!l.success) return 'Unauthorized';
  if (l.type !== 'admin' || DOD_norm_(l.fullName) !== DOD_KORISNIK) return 'Nemate pristup ovoj opciji';

  const props = PropertiesService.getScriptProperties();
  const sifra = String(props.getProperty('DODATNO_SIFRA') || '').trim();
  if (!sifra) return 'Šifra još nije postavljena na serveru (DODATNO_SIFRA)';

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return 'Sistem je zauzet, pokušajte ponovo';
  try {
    let st = {};
    try { st = JSON.parse(props.getProperty('DODATNO_POKUSAJI') || '{}'); } catch (e) { /* neispravan zapis = nema pokušaja */ }
    const sad = Date.now();
    if (st.do && sad < st.do) return 'Previše pogrešnih šifri. Pokušajte ponovo za ' + Math.ceil((st.do - sad) / 60000) + ' min';
    if (String(p.sifra || '').trim() === sifra) {
      if (st.n) props.deleteProperty('DODATNO_POKUSAJI');
      return null;
    }
    const n = (st.do ? 0 : st.n || 0) + 1;
    props.setProperty('DODATNO_POKUSAJI', JSON.stringify(n >= DOD_MAX_POKUSAJA ? { do: sad + DOD_PAUZA_MIN * 60000 } : { n: n }));
    return 'Pogrešna šifra';
  } finally {
    lock.releaseLock();
  }
}

function handleDodatnoOtkljucaj(p) {
  const g = DOD_provjeri_(p);
  if (g) return createJsonResponse({ error: g }, false);
  return createJsonResponse({ success: true, ai: !!PropertiesService.getScriptProperties().getProperty('GEMINI_KLJUC') }, true);
}

function DOD_uputa_(danas) {
  return 'Prevodiš pitanje tehnologa šumarije u filter za izvještaj o drvnoj masi. Ne odgovaraš na pitanje i ne izmišljaš količine.\n'
    + 'Današnji datum: ' + danas + ' (GGGG-MM-DD).\n'
    + 'Podaci: PRIJEM (primke; sječa; radnik je primač) i OTPREMA (otpremnice; radnik je otpremač; ima kupca). Količine su u m³.\n'
    + 'Pravila:\n'
    + '- vrsta: PRIJEM za primače, prijem, primljeno, sječu, posječeno; OTPREMA za otpremače, kupce, otpremljeno, isporučeno; OBOJE ako se traži i jedno i drugo ili se ne vidi šta se traži.\n'
    + '- od i do: uključivo, GGGG-MM-DD. Datumi su dan.mjesec, npr. "9.8:8.10" je od 9. augusta do 8. oktobra. "Tekuća godina" je godina današnjeg datuma. '
    + 'Ako godina nije navedena, uzmi tekuću, a ako bi period tada počeo poslije današnjeg dana, prethodnu. Ako period nije naveden, od je 1. januar tekuće godine, a do današnji datum.\n'
    + '- Imena (primaci, otpremaci, kupci, odjeli, radilista, izvodjaci, poslovodje) vrati u nominativu, bez titula, npr. "od Muje Mujića" je "Mujo Mujić". Upiši samo ono što je u pitanju. Odjel vrati sa nazivom i brojem kako je napisan.\n'
    + '- sortimenti: samo ako su navedeni. "Trupci" su TRUPCI Č i TRUPCI L, "ogrjev" je OGR.DUGI i OGR.CIJEPANI, "celuloza" je CEL.DUGA i CEL.CIJEPANA, "čamovina/četinar" je ČETINARI, "bukva/lišćar" je LIŠĆARI.\n'
    + '- redovi i kolone: raspored tabele, moraju biti različiti. Bez posebnog zahtjeva: redovi RADNIK ako su navedeni radnici, KUPAC za pitanja o kupcima, inače ODJEL; kolone SORTIMENT. "Po mjesecima" su redovi MJESEC, "po danima" redovi DAN. Kod poređenja dva ili više imena kolone su ono što se poredi.\n'
    + '- razumijem je false ako pitanje ne traži količine iz ovih podataka (npr. zaliha, cijene, plan, šihtarica, opšta pitanja). Tada u napomena napiši kratko na bosanskom šta ne može.\n'
    + '- napomena: prazna, osim ako si nešto morao pretpostaviti; tada jedna kratka rečenica na bosanskom.';
}

function DOD_sema_() {
  const imena = { type: 'ARRAY', items: { type: 'STRING' } };
  const izbor = function(l) { return { type: 'STRING', format: 'enum', enum: l }; };
  const polja = {
    razumijem: { type: 'BOOLEAN' }, napomena: { type: 'STRING' },
    vrsta: izbor(['PRIJEM', 'OTPREMA', 'OBOJE']), od: { type: 'STRING' }, do: { type: 'STRING' },
    primaci: imena, otpremaci: imena, kupci: imena, odjeli: imena, radilista: imena, izvodjaci: imena, poslovodje: imena,
    sortimenti: { type: 'ARRAY', items: izbor(DOD_SORTIMENTI) },
    redovi: izbor(DOD_DIMENZIJE), kolone: izbor(DOD_DIMENZIJE)
  };
  return { type: 'OBJECT', properties: polja, required: Object.keys(polja) };
}

/** Poziv Geminija; vraća objekat filtera ili baca grešku sa porukom za korisnika. */
function DOD_gemini_(kljuc, pitanje, danas) {
  const zadani = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL');
  const modeli = (zadani ? [zadani.trim()] : []).concat(DOD_MODELI);
  const tijelo = JSON.stringify({
    systemInstruction: { parts: [{ text: DOD_uputa_(danas) }] },
    contents: [{ role: 'user', parts: [{ text: pitanje }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: DOD_sema_() }
  });
  let zadnja = 'AI trenutno ne odgovara, pokušajte ponovo ili koristite filtere';
  for (let i = 0; i < modeli.length; i++) {
    // Ključ ide u zaglavlju, ne u adresi, da ne završi u porukama grešaka
    const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modeli[i]) + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': kljuc }, payload: tijelo, muteHttpExceptions: true
    });
    const kod = r.getResponseCode(), tekst = r.getContentText();
    if (kod === 200) {
      const c = (JSON.parse(tekst).candidates || [])[0];
      const t = ((c && c.content && c.content.parts) || []).filter(function(x) { return x.text && !x.thought; }).map(function(x) { return x.text; }).join('');
      try { return JSON.parse(t); } catch (e) { throw new Error('AI nije vratio ispravan odgovor, postavite pitanje malo drugačije'); }
    }
    Logger.log('Gemini ' + modeli[i] + ' ' + kod + ': ' + tekst.slice(0, 500));
    if (kod === 401 || kod === 403 || /API_KEY_INVALID/.test(tekst)) throw new Error('Gemini ključ nije ispravan ili nema dozvolu (GEMINI_KLJUC)');
    if (kod === 429) zadnja = 'Potrošen je limit Gemini ključa, pokušajte kasnije ili koristite filtere';
    else if (kod !== 404 && kod < 500) throw new Error('AI je odbio zahtjev (greška ' + kod + ')');
  }
  throw new Error(zadnja);
}

function handleDodatnoPitanje(p) {
  try {
    const g = DOD_provjeri_(p);
    if (g) return createJsonResponse({ error: g }, false);
    const kljuc = String(PropertiesService.getScriptProperties().getProperty('GEMINI_KLJUC') || '').trim();
    if (!kljuc) return createJsonResponse({ error: 'Gemini ključ nije postavljen na serveru (GEMINI_KLJUC). Koristite filtere.' }, false);
    const pitanje = String(p.pitanje || '').trim().slice(0, 500);
    if (!pitanje) return createJsonResponse({ error: 'Upišite pitanje' }, false);
    // U pregledu arhive "danas" je 31.12. te godine, pa datum šalje aplikacija
    const danas = /^\d{4}-\d{2}-\d{2}$/.test(p.danas || '') ? p.danas : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    return createJsonResponse({ success: true, filter: DOD_gemini_(kljuc, pitanje, danas) }, true);
  } catch (error) {
    Logger.log('ERROR in handleDodatnoPitanje: ' + error.toString());
    return createJsonResponse({ error: String((error && error.message) || error) }, false);
  }
}
