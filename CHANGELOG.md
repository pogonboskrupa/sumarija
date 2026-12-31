# Dnevnik izmjena

Verzija se povećava skriptom `scripts/bump-version.sh [minor|major|patch]` (ažurira `VERSION` i `APP_VERSION` u `js/app.js`).
Dodaj novi unos na vrh uz svaku novu verziju.

## 2.45
- Novo u meniju iza imena, samo za Tehnologa: "Dodatno" (`js/dodatno.js`, `css/dodatno.css`, `apps-script/dodatno.gs`, testovi `tests/dodatno.test.js`; zahtijeva deploy `dodatno.gs` i `main.gs`). Otvara se šifrom; pet pogrešnih pokušaja zaključava na 15 minuta.
  - Izvod prijema i otpreme po filterima: period, primač, otpremač, kupac, odjel, radilište, izvođač, poslovođa, sortiment, sa izborom redova i kolona tabele i Excel exportom.
  - Pitanje slobodnim tekstom preko Gemini ključa. AI samo prevodi pitanje u filter, a količine računa aplikacija. Googleu ide samo tekst pitanja. Ako ime nije jednoznačno, aplikacija pita.
  - Podešavanja su u Script properties: `DODATNO_SIFRA`, `GEMINI_KLJUC`, opcionalno `GEMINI_MODEL`.

## 2.44
- Preklasiranje: odjeli se mogu poredati na dva načina. Podrazumijevano je prvi odjel sa zadnjom sječom (uz datum sječe), a drugi izbor je po radilištima, kao do sada.
- Preklasiranje: objašnjenje na vrhu usklađeno s praksom (klasa se utvrđuje na međustovarištu prije otpreme, može gore ili dolje, primaču ostaje prvobitni prijem).

## 2.43
- Preklasiranje sortimenata urađeno iznova (`js/preklasiranje.js`, `css/preklasiranje.css`, testovi `tests/preklasiranje.test.js`; zahtijeva deploy `api-handlers.gs` i `arhiva.gs`):
  - Poslovođa ima tab "Preklasiranje" za svoje odjele, admin podtab u "Stanje zaliha" za sve odjele.
  - Unos u tri koraka uz prikaz stanja prije i poslije; može samo unutar iste vrste i najviše koliko ima na stanju.
  - Pored zalihe se ispravlja i sječa odjela po sortimentima (Stanje zaliha, detalji odjela, Analiza). Otprema, ukupne količine i izvorni unosi primača ostaju isti.
  - Istorija sa datumom, količinom i ko je unio; poslovođa briše samo svoje unose, admin sve.
  - Arhiva godine sadrži i preklasiranja do 31.12.

## 2.42
- Analiza: na vrhu je samo "Nije otpremljeno", a sječa i otprema tih odjela (sve godine) su objašnjene sitnim tekstom, da se ne miješaju s godišnjim zbirovima.

## 2.41
- Analiza (Tehnolog), redizajn:
  - "Neotpremljena roba" umjesto "Starost zalihe": posječeno − otpremljeno po odjelu i sortimentu, a otprema se skida sa najstarije sječe istog sortimenta (višak sa druge robe iste vrste). Koliko dugo čeka, po odjelima (klik: šta je ostalo i iz koje sječe), po sortimentima, sječa i otprema po mjesecima i prosječno čekanje do otpreme.
  - "Provjeriti": otprema bez sječe i razlike prema listu Stanje zaliha od 5 m³ i više.
  - Prognoza: sječa i otprema jedna pored druge, izbor mjesec/godina. Vrijednost: rezultati prvo, cjenovnik na dnu, dodana vrijednost robe koja čeka preko 90 dana.

## 2.40
- Novi tab "Analiza", samo za korisnika "Tehnolog za gazdovanje šumama" (`js/analiza.js`, `css/analiza.css`, testovi `tests/analiza.test.js`):
  - Prognoza plana: kraj mjeseca i godine po sadašnjem tempu, potrebno m³ po radnom danu, pregled po mjesecima i procjena kada odjeli ispunjavaju plan.
  - Starost zalihe na panju po odjelima (0–30, 31–60, 61–90, preko 90 dana), sve ili samo četinari/lišćari. Procjena: prvo se otprema ono što je ranije posječeno.
  - Vrijednost otpreme i zalihe u KM po cjenovniku koji korisnik unosi; cijene se čuvaju samo u pregledniku na tom uređaju.

## 2.39
- Redizajn naloga poslovođa, primač i otpremač (`js/nalozi-v3.js`, `css/nalozi-v3.css`):
  - Telefon koristi stvarnu širinu ekrana (ranije umanjenih 1280px): meni na dnu sa 6 stavki, prozor "Više", široke tabele kao kartice.
  - Primač/otpremač, početna: "Primljeno/Otpremljeno u mjesecu" sa poređenjem do istog dana prošlog mjeseca, radni dani, prosjek, godina, zadnjih 5 radnih dana, po odjelima odnosno kupcima, vrsta drveta. Detaljne tabele ostaju ispod.
  - Poslovođa: nova početna (na šta obratiti pažnju, sječa i otprema, na panju, moji odjeli, 5 dana); tabovi grupisani u Odjeli i Izvještaji.
  - Dodaj, Moje sječe/otpreme i Dodani unosi su pod "Više". "Desktop prikaz" vraća stari raspored sa bočnim menijem.
- Ispravke: "Zatvori" na kubikatoru vraća na početnu uloge (ranije na dashboard); bočni meni je čitljiv u zelenoj temi; u arhivi "zadnjih 5 dana" uključuje i 31.12.

## 2.38
- Arhiva, export (zahtijeva deploy): ispravljen pad na limitu od 9 KB kad ima unosa iz nove godine (lista fajlova i međuzbirovi su sad u privremenim listovima same arhive). Prekid usred exporta ne pravi duple redove, a prekid pri završetku se uspješno ponavlja. Posao zaglavljen iz ranije verzije ne blokira novi export.
- Arhiva, plan: list DINAMIKA se arhivira samo ako pripada toj godini. U decembru se plan jednom sačuva u list `DINAMIKA <GODINA>` (dnevni okidač ili `setupArhivaTrigger()`). Bez plana kartica "Razlika sa dinamikom" prikazuje "—" umjesto pogrešne razlike.
- Uloga "operativa": poslije prijave se odmah otvara početna (ranije je ostajala na "Učitavam početni prikaz...").
- Keš arhive se čisti prvi kad se memorija preglednika napuni i briše se pri prijavi drugog korisnika; odjava iz arhive vraća na živu godinu.
- Sigurnost: ugrađeni nalog `admin` više nema lozinku u kodu. Isključen je dok se u Script Properties ne postavi `ADMIN_PASSWORD`; admini iz lista Korisnici rade kao i ranije.
- Sitno: "do kraja decembra" umjesto "decembara"; popravljen API `sortimenti`; test formata verzije usklađen sa sadašnjim brojanjem.

## 2.37
- Arhiva se prikazuje kao stanje na dan 31.12.: natpisi "Stanje na dan 31.12.GGGG." umjesto vremena osvježavanja, a `STANJE_ZALIHA` u arhivi se pri exportu vraća sa dana exporta na 31.12. (oduzimaju se sječa i otprema iz nove godine, po odjelu i sortimentu; odjeli bez unosa iz nove godine ostaju isti). Zahtijeva deploy `arhiva.gs` i ponovni export (🔁 Ponovi export) da se postojeća arhiva 2025 osvježi.

## 2.36.1
- Arhiva: ispravka greške "Cannot read properties of undefined (reading 'length')" pri kliku "Napravi arhivu" (export se pokretao, ali odgovor servera je padao). Zahtijeva deploy `arhiva.gs`.

## 2.36
- Arhiva godine, faza 2 (zahtijeva deploy backenda): u korisničkom meniju "📦 Arhiva godina" — izbor žive godine ili arhive. Arhiva se otvara kao pregled kao na dan 31.12. te godine (svi tabovi rade sa podacima arhive), uz žutu traku i dugme za povratak. Sakriveni su unosi, šihtarice, kubikator, godišnji plan i karte; nema sinhronizacije ni auto-osvježavanja; offline keš arhive je odvojen od žive godine. Admin u istom prozoru vidi termin automatskog exporta i može pokrenuti/ponoviti export prošle godine. Backend: parametar `arhiva`, `getBazaSpreadsheet()` umjesto direktnog otvaranja baze, upis u arhivu se odbija.

## 2.35
- Arhiva godine, faza 1 (backend, zahtijeva deploy): novi `apps-script/arhiva.gs`. Prvog radnog dana u januaru u 22:00 automatski se pravi `ARHIVA <GODINA>` (Google Sheets + .xlsx) u folderu ARHIVA pored baze. Podaci se čitaju iz fajlova odjela u radnom folderu i u folderu `Odjeli <GODINA>` (samo redovi te godine, pa odjeli koji se sijeku kroz dvije godine daju samo svoj dio), porede sa INDEKS-om po mjesecima i rezultat šalje emailom. Admin može ponoviti export (stari se preimenuje u "zamijenjeno"). Novi API: `arhiva-godine`, `arhiva-export`, `arhiva-status`. Jednokratno u editoru: `setupArhivaTrigger()`; probni export prošle godine: `ARHIVA_PROBNI_EXPORT()`.

## 2.34
- Početna (Tehnolog): uklonjen pozdrav "Dobro jutro/Dobar dan"; ostaje datum i vrijeme osvježavanja podataka.

## 2.33
- Sivkasto zeleni prikaz je sada default za sve korisnike; svijetli ostaje dostupan u korisničkom meniju (ko ga izabere, zadržava ga).

## 2.32
- Novi tamniji "Sivkasto zeleni prikaz" uz postojeći svijetli. Izbor je u korisničkom meniju (☀️ Svijetli / 🌿 Sivkasto zeleni), pamti se po uređaju. Svijetli je i dalje default dok se ne odluči drugačije. Novi fajl css/tema.css.

## 2.31
- Ispravka kontrasta na svim profilima i stranicama: tamnozelena pozadina login ekrana (2.24) ostajala je i nakon prijave pa su tamni naslovi i podnaslovi (npr. "SJEČA — Pregled sječe po danima i odjelima…") bili slabo vidljivi. Sada se skida pri prijavi, a vraća pri odjavi.

## 2.30
- Otpremač: tab "Karta" premješten iza "Prikaz po odjelima".

## 2.29
- Početna (Tehnolog): "Zadnjih 5 radnih dana" ne uključuje današnji dan (unosi se ubacuju tek idući radni dan).

## 2.28
- Početna (Tehnolog): sve kartice su po defaultu rasklopljene (pamti se samo ono što korisnik sam sklopi).

## 2.27
- Početna (Tehnolog): "Zadnjih 5 radnih dana" redizajnirano — svaki dan je kartica s datumom, sječa (zeleno) i otprema (plavo) razdvojene vidljivom linijom, uz zbir za svih 5 dana.

## 2.26
- Početna (Tehnolog za gazdovanje šumama) preuređena: "Na šta obratiti pažnju" i aktivni odjeli u vrhu, ispod zadnjih 5 dana preko cijele širine, zatim detaljni pregledi; grafikon trendova premješten na predzadnje mjesto (iznad "Pregled po odjelima").

## 2.25
- Nova početna (Šumarija Krupa) samo za korisnika "Tehnolog za gazdovanje šumama": pozdrav i svježina podataka, graf uz blok "Na šta obratiti pažnju" (kupci u minusu dispozicije — učitava se naknadno, zaliha na panju bez sječe > 30 dana, odjeli preko plana, unosi na čekanju), zadnjih 5 dana kao kartice, kompaktni aktivni odjeli; detaljne tabele su sklopive (pamti se šta je otvoreno, po defaultu samo tekući mjesec). Ostali korisnici i profili bez promjene.

## 2.24
- Login na cijeli ekran: desktop podijeljen ekran (zeleni brend panel lijevo, forma desno), telefon/tablet brend gore i forma kao ploča do dna ekrana (veća polja i dugme, safe-area, položeni ekran). Viewport pri otvaranju je sad device-width (ranije 1280 pa je login izgledao "udaljeno" na Androidu).

## 2.23
- Poslovođa → Mjesečni izvještaj: cijeli prikaz prati širinu ekrana (uklonjeno ograničenje od 1200px; KPI i naslovi rastu s ekranom). Tabela se više ne smanjuje na silu: font raste do 17px na širokim ekranima, a kad se ni pri 12px ne uklapa, prikaz prelazi u mrežu kartica po radniku koja popunjava širinu.

## 2.22
- Redizajn zaglavlja i tabova: tamnozeleno nisko zaglavlje; dugme "Ažuriraj" je mali status ("Osvježeno HH:MM", klik = ažuriraj); Meni se otvara klikom na ime korisnika (dugme "Meni" uklonjeno); tabovi su ravni sa zelenom crtom (desktop) / pilule (telefon), sidebar u istoj zelenoj paleti; na telefonu zaglavlje u jednom redu.

## 2.21
- Poslovođa → Mjesečni izvještaj redizajniran: KPI kartice (ukupno, četinari, lišćari, broj radnika, najjači), radilišta kao sklopive kartice s omjerom Č/L, tabela se uvijek uklapa u širinu ekrana (bez horizontalnog skrola), a na telefonu/tabletu (≤900px) se prikazuju kartice po radniku sa sortimentima koji imaju količinu.

## 2.20
- Poslovođa: novi tab "Mjesečni izvještaj" (iza Izvještaja po odjelima) s podtabovima "Sortimentni po primaču" i "Sortimentni po otpremaču" — isti prikaz kao u admin Sječi/Otpremi (sklopive kartice po radilištu, ◀ mjesec ▶, Tekući mjesec), ali samo za radilišta tog poslovođe.

## 2.19
- Stanje dispozicija: klik na zaglavlje kolone sortira (uzlazno/silazno) po količini tog sortimenta, po starosti dispozicije (Najstarija), po ukupnom ili po nazivu kupca; strelica ▲/▼ pokazuje aktivno sortiranje. Radi i u prikazu Po sortimentima.

## 2.18
- Stanje dispozicija redizajn: KPI kartice (preostalo, četinari, lišćari, kupci, prekoračeno), prikaz Po kupcima / Po sortimentima (sekcije jedna uz drugu), filter Četinari/Lišćari/pojedinačni sortiment, redoslijed po količini, starosti dispozicije ili nazivu (uzlazno/silazno), pretraga, oznaka starosti (zeleno/žuto/crveno), razrada po dispozicijama.
- Prikaz po kupcima: tabele se automatski zbijaju (font/razmak redova) da stanu na ekran bez vertikalnog skrolanja.

## 2.17
- Stanje dispozicija premješteno iz Otpreme u admin tab Prikaz po kupcima kao poseban podtab "📦 Stanje dispozicija" (vidi ga samo admin; podaci se učitavaju tek pri prvom otvaranju).

## 2.16
- Otprema → Po kupcima: dugme "📦 Prikaži stanje dispozicija" (učitava se tek na klik, ne usporava tab). Prikazuje preostalo po sortimentu za svakog kupca (zbir svih njegovih dispozicija minus otpreme), minus crveno; klik na kupca otvara razradu po dispozicijama. Izvor: Firebase baza stranice DISPOZICIJE, samo čitanje.

## 2.15
- Mapa odjela: bočni popis odjela (☰ Lista; klik leti do odjela i otvara detalje, na telefonu donja ploča), kartica s osnovnim podacima pri prelasku mišem (desktop), sažetak Sječa/Otprema/Zaliha/Realizacija na vrhu detalja i kompaktna dugmad za rutu.

## 2.14
- Otprema (svi podtabovi) u istom stilu kao Sječa: ◀ mjesec ▶ i "Tekući mjesec", sklapanje dana, granica četinari|lišćari i skrivanje praznih sortimenata, mjesečni prikaz s heatmapom/udjelom/🥇🥈🥉, Radilišta s udjelom i najjačim mjesecom, sklopive kartice u Sortimentima po otpremačima.

## 2.13
- Poslovođa: redoslijed tabova — Izvještaji su treći (iza OTPREME), a Izvještaj po odjelima četvrti. Izvještaj po odjelima: ◀ ▶ i "Tekući mjesec" (i tipke ← →), predučitavanje susjednih mjeseci, traka s filterima fiksna pri skrolanju.

## 2.12
- Poslovođa SJEČA i OTPREMA: zadani period je "Zadnja 3 mjeseca" (ranije 5 dana); već izabran period se i dalje pamti.

## 2.11
- Radnici (primač/otpremač): Izvještaji — ◀ mjesec ▶ i "Tekući mjesec", mjesečni izvještaj s granicom četinari|lišćari i skrivanjem praznih sortimenata; Godišnji prikaz — kartice, heatmap po koloni, tekući mjesec, udio mjeseca, grupe sortimenata; Prikaz po odjelima — granica grupa i skrivanje praznih kolona; Karta — veći dodir i čitljiviji info panel (raspored nepromijenjen).

## 2.10
- Poslovođa PREGLED: kartica po odjelu sa sječom i otpremom (grupe sortimenata, skrivanje praznih kolona, tekući mjesec istaknut, širok raspored); Dodani unosi: pretraga i filter Sječa/Otprema s brojačima.

## 2.9
- Poslovođa Stanje zaliha: isti izgled kao admin (kartice | tabela, trake, grupe sortimenata, skrivanje praznih kolona) za poslovođina radilišta.

## 2.8
- Poslovođa: traka "Vaša radilišta" kao oznake u jednom redu; SJEČA i OTPREMA u novom stilu (grupe četinari|lišćari, skrivanje praznih sortimenata, sklapanje dana s dnevnim ukupnim, fiksna zaglavlja), širi raspored.

## 2.7
- Izvještaj po odjelima: širok prikaz prema ekranu (cijela širina, kartice odjela u 2 kolone na širokim ekranima, sortimenti lijevo / radnici i kupci desno), kolona Razlika, štampa neizmijenjena.

## 2.6
- Šumarija Krupa (početna strana): Sječa i otprema tekućeg mjeseca / zadnjih 5 dana u istom stilu kao ostali tabovi (grupe četinari|lišćari, razlika u boji), Mjesečni pregled s trakama dinamike, istaknut tekući mjesec i UKUPNO, grafikoni u karticama. Vraćanje na prethodni izgled: `git revert` ovog commita.

## 2.5
- Sječa (svi podtabovi): granica četinari|lišćari i skrivanje praznih sortimenata ("Prikaži sve sortimente"); Sječa po danima — ◀ mjesec ▶, "Tekući mjesec", sklapanje dana (i sklopi sve), fiksna zaglavlja dana; Mjesečni prikaz — heatmap, udio u ukupnom, 🥇🥈🥉 rang, najbolji prosjek; Radilišta — udio i najjači mjesec; Sortimenti po primačima — sklopive kartice radilišta s ukupnim; prilagođen prikaz za telefon.

## 2.4
- Šumarija Krupa: Pregled po odjelima i Aktivni odjeli — mirniji red (radilište kao oznaka), realizacija kao traka, zadnja sječa relativno sa tačkom svježine, UKUPNO red (prati filter i pretragu), ▲▼ sortiranje i prilagođen prikaz za telefon.

## 2.3
- Stanje zaliha: prekidač prikaza Kartice | Tabela (kompaktna tabela svih odjela sa sortiranjem i klikom na odjel), kompaktnije kartice (traka posječeno/otpremljeno), detaljna tabela po sortimentima s grupama četinari|lišćari, skrivanjem praznih kolona i fiksnom prvom kolonom; inline stilovi prebačeni u klase.

## 2.2
- Šumarija Krupa (prvi tab): uklonjen gornji red s naslovom, godinom i "Stanje na…" (zauzimao prostor).

## 2.1
- Poslovođa SJEČA i OTPREMA: izbor perioda — zadnjih 5 dana, zadnji mjesec, zadnja 3 mjeseca (pamti se izbor).

## 2.0 — prva službena verzija
Sažetak razvoja do ovog trenutka (ranije razvojne oznake do 2.150; 1.0 je preskočen jer je viši broj potreban da klijenti vide nadogradnju):
- Ispravka petlje "dostupna nova verzija": JS/CSS u `index.html` nose `?v=<verzija>`, a servis worker čuva jedan unos po fajlu.
- Dizajn i pregled: Šumarija Krupa (dashboard), Stanje zaliha, Izvještaji, Kupci, Sječa, Otprema, Karta, Kubikator, pregled i izvještaji za radnike, aktivni odjeli (modal i tab za poslovođe).
- Brzina i offline: servis worker s pretkeširanjem, brza revalidacija, "zadnje učitano odmah, svježe u pozadini", periodično osvježavanje keša.
- Poslovođe: prebacivanje profila na zajedničkom desktopu, filter "Tekuća godina — svi odjeli".
- Login ekran: novi dizajn s većim logom i stabilnim centriranjem.
- Backend: dinamika (plan) čitanje po zaglavlju, zapis prijava u list "prijava", provjere pri izmjeni pending unosa.
- Dokumentacija: `docs/TEMPLATE-ZA-DRUGE-SUMARIJE.md`, `docs/ZNANJE-I-LEKCIJE.md`, dizajn arhive godine u `docs/superpowers/specs/`.
