# Arhiva godine — dizajn

Datum: 2026-11-19 (dopuna 2026-12-17) · Status: odobreno 2026-12-17 · faza 1 (backend export) urađena u 2.35, faza 2 (pregled arhive) u 2.36 · Odabrani pristup: **A** (arhiva kao zaseban Sheets fajl sa izvornim redovima)

## Namjera i zašto
Admin na kraju godine (npr. 31.12.) zatvara godinu i dobija trajan, zaključan zapis svih podataka te godine. Taj zapis služi za tri stvari koje je tražio vlasnik:
1. **Pregled** — cijela aplikacija (svi tabovi) prikazuje zatvorenu godinu kao da je živa.
2. **Arhiv** — pravi fajl u Driveu koji se može otvoriti, izvesti u Excel i čuvati.
3. **Provjera i uporedba** — uporediti dvije godine, i provjeriti da se stari podaci nisu tiho promijenili.

Danas je "prošla godina" samo filter u istoj bazi (`INDEKS_PRIMKA`/`INDEKS_OTPREMA` drže sve godine), pa naknadna ispravka unosa mijenja staru godinu bez traga.

## Ciljevi / ne-ciljevi / anti-ciljevi
**Ciljevi:** zatvaranje godine jednim klikom (samo admin); arhiva nepromjenjiva u aplikaciji; svi postojeći tabovi rade na arhivi bez posebnog koda za računanje; tab za uporedbu dvije godine; evidencija ko je i kad zatvorio godinu.
**Ne-ciljevi (ovaj krug):** brisanje/skraćivanje žive baze nakon zatvaranja (ostaje odluka za kasnije); ponovno otvaranje godine u aplikaciji (radi se ručno u Driveu); arhiva gotovih ekrana/PDF-a; unos novih podataka u zatvorenu godinu.
**Anti-cilj:** arhiva koja "izgleda ok" ali se razlikuje od žive baze u ciframa. Zato zatvaranje mora provjeriti da su zbirovi arhive jednaki zbirovima žive baze za tu godinu, inače se prekida.

## Ograničenja (iz koda)
- Backend čita bazu na ~55 mjesta preko `SpreadsheetApp.openById(BAZA_PODATAKA_ID)` (`api-handlers.gs`, `services.gs`, `diagnostic.gs`). Tabovi sa godinom šalju `year`.
- Apps Script limit izvršavanja ~6 min; `INDEKS_*` imaju desetke hiljada redova × 26–27 kolona → kopiranje u blokovima (`getValues`/`setValues`).
- Frontend na mnogo mjesta koristi `new Date().getFullYear()` za godinu podataka.
- Backend se deployuje ručno (New version); aplikacija mora raditi i sa starim backendom (bez izbornika arhive).

## Pristupi (razmotreni)
- **A (odabran):** arhiva = Sheets fajl sa redovima godine; backend za zatvorenu godinu čita taj fajl. Jedan kod za računanje, pravi arhiv, laka uporedba. Mana: čuva sirove podatke, ne gotove cifre.
- **B:** snimak gotovih JSON odgovora — vjerno ali traži listu svih prikaza i stari snimci se ne uklapaju u novi izgled.
- **C:** samo zaključavanje žive baze — najmanje posla, ali nije arhiv.

## Dizajn

### 1. Registar arhiva
Script Property `ARHIVE_GODINA` = JSON `{ "2026": "<spreadsheetId>", ... }`. Funkcije u novom fajlu `apps-script/arhiva.gs`:
- `getArhivaId(year)` → ID ili `null`.
- `getBazaSpreadsheet(year)` → arhiva ako je godina zatvorena, inače živa baza. **Sva mjesta koja primaju `year` i samo čitaju prelaze na ovu funkciju**; pisanje (unosi, odobravanje, sinhronizacija) ostaje na živoj bazi i odbija zatvorenu godinu.
- `path=arhiva-godine` → lista `{godina, datumZatvaranja, zatvorio, brojRedova, zbirPrimka, zbirOtprema}` (svi prijavljeni korisnici; za izbornik godine).

### 2. Zatvaranje godine (`path=zatvori-godinu`, samo admin)
`handleZatvoriGodinu(username, password, year)`:
1. Odbij ako je godina već zatvorena ili je u budućnosti.
2. Napravi novi Sheets fajl `ARHIVA <godina> — <NAZIV_KRATKI>` u istom Drive folderu kao `BAZA_PODATAKA`.
3. Kopiraj: `INDEKS_PRIMKA` i `INDEKS_OTPREMA` (zaglavlje + samo redovi te godine, u blokovima); `DINAMIKA` (cijeli list); `STANJE_ZALIHA`, `INFO` (snimak na dan zatvaranja); dodaj list `ARHIVA_INFO` (godina, datum, ko zatvorio, broj redova, zbirovi).
4. **Provjera:** zbir UKUPNO Č+L po mjesecima u arhivi mora biti jednak zbiru u živoj bazi za tu godinu. Ako nije — obriši arhivu, vrati grešku, ne upisuj u registar.
5. Zaštiti listove (`Protection`, samo vlasnik uređuje) i upiši ID u registar; `invalidateAllCache`.
Radi u koracima/blokovima da stane u limit; idempotentno (ponovni poziv nakon prekida nastavlja ili čisti).

### 3. Čitanje iz arhive
`getBazaSpreadsheet(year)` je jedini prekidač. Keševi su već po godini (`dashboard_${year}` itd.). `getDinamikaForYear(year)` čita `DINAMIKA` iz arhive za zatvorene godine.

### 4. Frontend
- Globalno `window.APP_YEAR` (default tekuća godina) + `getAppYear()`; svi pozivi podataka sa godinom koriste njega umjesto `new Date().getFullYear()`.
- U zaglavlju izbornik **Godina**: `2026 (živa)`, `2025 (arhiva)`… (iz `arhiva-godine`). Za arhivu: žuta traka "📦 Arhiva 2025 — samo pregled", forme za unos/odobravanje skrivene, preload i auto-osvježavanje rade za izabranu godinu; keš ključevi sadrže godinu.
- Ako backend ne zna `arhiva-godine` (stari deploy) — izbornik se ne prikazuje, aplikacija radi kao prije.
- Admin meni: **"Zatvori godinu"** sa potvrdom (kuca godinu za potvrdu), prikaz napretka i rezultata provjere.

### 5. Tab "Uporedba godina" (admin/operativa)
Dvije godine (default tekuća vs prethodna). Prikaz: sječa i otprema po mjesecima (A, B, razlika, %), ukupno, po kupcima, po sortimentima (grupe četinari/lišćari), po odjelima (top razlike). Zasniva se na istim endpointima, dva poziva sa različitim `year`. **Moje pretpostavke** (vlasnik ispravlja): poredi se sječa, otprema, kupci i sortimenti; bez plana/dinamike u prvoj verziji.

## Redoslijed rada (faze)
1. Backend: `arhiva.gs`, `getBazaSpreadsheet`, zatvaranje + provjera, registar, `arhiva-godine`; prelazak čitalačkih handlera.
2. Frontend: `APP_YEAR`, izbornik godine, traka arhive, "Zatvori godinu".
3. Tab "Uporedba godina".
Svaka faza se spaja u main zasebno; backend zahtijeva ručni deploy (New version).

## Dopuna (2026-11-19): godišnje preseljenje završenih odjela
Plan vlasnika: u glavnom folderu odjela su samo odjeli koji se siječu u tekućoj godini. Početkom nove godine odjeli završeni prošle godine prebacuju se u folder `<GODINA> ODJELI` (npr. `2026 ODJELI`), a odjeli koji se nastavljaju ostaju. Do kraja godine se dogovara konačni postupak.

Šta to znači za dizajn (činjenice iz koda): `syncIndexSheet()` **briše cijeli** `INDEKS_PRIMKA`/`INDEKS_OTPREMA` i ponovo ga gradi iz fajlova u `ODJELI_FOLDER_ID`; `INDEKS_DODAJ_NOVE()` (dugme sinhronizacije) samo dodaje. Odjeli i `STANJE_ZALIHA` se vide iz glavnog foldera.
- **Redoslijed na kraju godine (obavezan):** 1) zatvori godinu (arhiva se pravi dok su svi odjeli još u glavnom folderu / živom INDEKS-u), 2) prebaci završene odjele u `<GODINA> ODJELI`, 3) tek onda puni rebuild INDEKS-a. Rebuild prije zatvaranja bi iz žive baze izbacio 2026 redove preseljenih odjela (ostaju samo u fajlovima u novom folderu, ne u arhivi).
- **Zaštita:** zatvaranje godine pored provjere zbirova u INDEKS-u provjerava i zbir u fajlovima odjela (glavni folder + folder `<GODINA> ODJELI` ako je podešen); `syncIndexSheet` upozorava/odbija puni rebuild ako prethodna godina nije zatvorena a postoje 2026 redovi koji bi nestali.
- **Poslije preseljenja:** živa baza i Stanje zaliha sadrže samo aktivne odjele (cilj vlasnika). Odjel koji se nastavlja zadržava i svoje redove iz prethodne godine u fajlu (zaliha se računa kontinuirano); prikaz prošle godine uvijek dolazi iz arhive.
- **Arhiva** pamti listu odjela koje sadrži i ID foldera `<GODINA> ODJELI` (ako postoji) u listu `ARHIVA_INFO`.
- Otvoreno za dogovor do kraja godine: da li se folder `<GODINA> ODJELI` čita pri zatvaranju (preporuka: da, kao dodatna provjera potpunosti), i ko pokreće rebuild.

## Testiranje
Apps Script se ne može pokrenuti lokalno: backend logika ide u čiste funkcije (filtriranje po godini, zbirovi, provjera jednakosti) koje se testiraju u Nodeu; frontend kroz Playwright sa mock odgovorima (izbornik godine, traka arhive, skrivene forme, uporedba). Ručni test na pravom backendu: zatvoriti probnu godinu (npr. 2025) i uporediti brojeve.

## Pretpostavke (moje odluke)
- Arhiva ostaje u istom Drive nalogu/folderu kao baza. · Živa baza se ne briše. · Zatvorena godina nema unosa. · Uporedba prvo samo sječa/otprema/kupci/sortimenti.

## Prepušteno graditelju
Tačna imena listova u arhivi, blok-veličina kopiranja, izgled trake arhive i dijaloga zatvaranja, redoslijed zamjene `openById` poziva.

## Dopuna (2026-12-17): automatski export, odjeli kroz dvije godine
Odluke vlasnika:
- Mnogi odjeli se sijeku kroz **dvije godine**. Glavni folder odjela je **radni**: u njemu su samo odjeli koji se sijeku u tekućoj godini. Odjeli završeni prošle godine idu u folder `Odjeli <GODINA>` (npr. `Odjeli 2026`); odjel koji se nastavlja ostaje u radnom folderu sa redovima obje godine.
- Podaci godine moraju biti **na jednom mjestu**, kao export, i to se radi **automatski prvi radni dan naredne godine** (unosi za 31.12. stižu tek tada).

Šta to mijenja u dizajnu:
- **Okidač:** dnevni Apps Script trigger u 22:00 (`ARHIVA_AUTO`). Radi samo ako je januar, danas je radni dan (pon–pet, nije praznik iz liste `NERADNI_DANI` u config.gs; default 1.1. i 2.1.) i prethodna godina još nije arhivirana. 22:00 jer se unosi za 31.12. ubacuju tokom prvog radnog dana. Za 2027. to je ponedjeljak 4.1.2027.
- **Izvor exporta su fajlovi odjela, ne INDEKS:** čitaju se svi fajlovi iz radnog foldera **i** iz `Odjeli <GODINA>` i uzimaju se samo redovi te godine. Tako redoslijed (preseljenje odjela, rebuild INDEKS-a) ne može izgubiti podatke. INDEKS služi kao kontrola: zbirovi po mjesecima moraju se slagati, razlika se upisuje u `ARHIVA_INFO` i šalje upozorenje adminu umjesto da tiho prođe.
- **Ponovni export:** admin može ručno pokrenuti "Ponovi export <GODINA>" (kasne ispravke). Novi export zamjenjuje stari u registru, stari fajl se preimenuje u `… (zamijenjeno <datum>)` i ostaje u folderu.
- **Gdje:** folder `ARHIVA` pored baze; fajl `ARHIVA <GODINA>` (Google Sheets) + kopija `.xlsx` u istom folderu.
- **Limit od 6 min:** export ide u koracima (fajl po fajl, nastavak preko jednokratnog triggera) sa stanjem u Script Properties.
- **Preseljenje odjela ostaje ručno** (u Driveu), jer odjel koji se nastavlja ne mora imati unos u prvim danima januara. Kasnije može doći prijedlog liste "kandidati za preseljenje" u aplikaciji.
