# Dnevnik izmjena

Verzija se povećava skriptom `scripts/bump-version.sh [minor|major|patch]` (ažurira `VERSION` i `APP_VERSION` u `js/app.js`).
Dodaj novi unos na vrh uz svaku novu verziju.

## 1.0 — prva službena verzija
Sažetak razvoja do ovog trenutka (ranije razvojne oznake 2.0–2.150):
- Dizajn i pregled: Šumarija Krupa (dashboard), Stanje zaliha, Izvještaji, Kupci, Sječa, Otprema, Karta, Kubikator, pregled i izvještaji za radnike, aktivni odjeli (modal i tab za poslovođe).
- Brzina i offline: servis worker s pretkeširanjem, brza revalidacija, "zadnje učitano odmah, svježe u pozadini", periodično osvježavanje keša.
- Poslovođe: prebacivanje profila na zajedničkom desktopu, filter "Tekuća godina — svi odjeli".
- Login ekran: novi dizajn s većim logom i stabilnim centriranjem.
- Backend: dinamika (plan) čitanje po zaglavlju, zapis prijava u list "prijava", provjere pri izmjeni pending unosa.
- Dokumentacija: `docs/TEMPLATE-ZA-DRUGE-SUMARIJE.md`, `docs/ZNANJE-I-LEKCIJE.md`, dizajn arhive godine u `docs/superpowers/specs/`.
