'use strict';
// js/analiza.js — računanje prognoze, starosti zalihe i vrijednosti
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
require('../js/analiza.js');
const C = globalThis.AnalizaCalc;
const D = (g, m, d) => new Date(g, m - 1, d);
const dmy = d => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
// Po 100 m³ (60 Č + 40 L) svakog radnog dana, uz međuzbir koji se ne smije brojati
function primke(od, doD, odjel) {
  const r = [];
  for (let d = new Date(od); d <= doD; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (!C.radni(d)) continue;
    [['Σ ČETINARI', 60], ['LIŠĆARI', 40], ['TRUPCI Č', 30], ['II Č', 30]].forEach(([sortiment, kolicina]) => r.push({ datum: dmy(d), sortiment, kolicina, odjel: odjel || 'A 1' }));
  }
  return r;
}

describe('radni dani', () => {
  test('vikend i praznici', () => {
    assert.equal(C.radni(D(2027, 1, 1)), false);
    assert.equal(C.radni(D(2027, 1, 2)), false);
    assert.equal(C.radni(D(2027, 1, 4)), true);
    assert.equal(C.radnihDana(D(2026, 12, 1), D(2026, 12, 31)), 23);
  });
});

describe('prognoza', () => {
  const r = primke(D(2026, 1, 1), D(2026, 12, 15));
  const P = C.prognoza(r, Array(12).fill(2000), D(2026, 12, 16));
  test('tempo i prognoza mjeseca kad se radi ravnomjerno', () => {
    assert.equal(+P.podaciDo, +D(2026, 12, 15));
    assert.equal(P.tempoMjesec, 100);
    assert.equal(P.mjesec.ostvareno, 1100);
    assert.equal(P.mjesec.preostalo, 12);
    assert.equal(P.mjesec.prognoza, 2300);
    assert.equal(P.mjesec.treba, 75);
  });
  test('godina = zbir mjeseci, prošli mjeseci se ne procjenjuju', () => {
    assert.equal(P.mjeseci[5].prognoza, P.mjeseci[5].ostvareno);
    assert.ok(Math.abs(P.godina.prognoza - (P.godina.ostvareno + 1200)) < 1e-6);
  });
  test('budući mjeseci se procjenjuju po radnim danima', () => {
    const q = C.prognoza(primke(D(2026, 1, 1), D(2027, 1, 8)), Array(12).fill(2000), D(2027, 1, 11));
    assert.equal(q.mjeseci[1].ostvareno, 0);
    assert.ok(Math.abs(q.mjeseci[1].prognoza - 100 * C.radnihDana(D(2027, 2, 1), D(2027, 2, 28))) < 1e-6);
  });
  test('početak mjeseca bez unosa: svi radni dani su preostali', () => {
    const q = C.prognoza(primke(D(2026, 1, 1), D(2026, 11, 30)), Array(12).fill(2000), D(2026, 12, 1));
    assert.equal(q.mjesec.preostalo, 23);
    assert.equal(q.mjesec.prognoza, 2300);
  });
  test('bez podataka nema NaN', () => {
    const q = C.prognoza([], Array(12).fill(0), D(2026, 12, 16));
    assert.equal(q.godina.prognoza, 0);
    assert.equal(q.mjesec.treba, 0);
  });
});

describe('završetak odjela', () => {
  const r = primke(D(2026, 10, 1), D(2026, 12, 15));
  test('ostalo / tempo i preskakanje neaktivnih', () => {
    const l = C.zavrsetakOdjela([{ odjel: 'a 1', ukupnoProjekat: 1000, ukupnoSjeca: 500 }, { odjel: 'B', ukupnoProjekat: 1000, ukupnoSjeca: 5 }], r, D(2026, 12, 16));
    assert.equal(l.length, 1);
    assert.equal(l[0].dana, 5);
    assert.equal(+l[0].kraj, +D(2026, 12, 22));
  });
  test('ispunjen plan nema datum', () => {
    const [x] = C.zavrsetakOdjela([{ odjel: 'A 1', ukupnoProjekat: 100, ukupnoSjeca: 120 }], r, D(2026, 12, 16));
    assert.equal(x.kraj, null);
    assert.equal(x.ostalo, -20);
  });
});

describe('neotpremljena roba (sječa − otprema)', () => {
  const danas = D(2026, 12, 30);
  const r = (d, sortiment, kolicina, odjel) => ({ odjel: odjel || 'A 1', datum: dmy(d), sortiment, kolicina });
  const jedan = (p, o) => C.neotpremljeno(p, o, danas).lista[0];
  const sj = [r(D(2026, 9, 10), 'II L', 50), r(D(2026, 10, 5), 'II L', 40), r(D(2026, 12, 12), 'II L', 30)];

  test('primjer iz plana: otprema 70 skida najstariju sječu', () => {
    const x = jedan(sj, [r(D(2026, 12, 20), 'II L', 70)]);
    assert.equal(x.l.ostalo, 50);
    assert.deepEqual(x.l.partije.map(p => [p.k, p.dana]), [[20, 86], [30, 18]]);
    assert.deepEqual(C.razredi(x.l.partije), [30, 0, 20, 0]);
  });
  test('svaki sortiment za sebe: otprema trupaca ne skida ogrjev', () => {
    const x = jedan([r(D(2026, 8, 1), 'OGR.DUGI', 10), ...sj], [r(D(2026, 12, 20), 'II L', 120)]);
    assert.deepEqual(x.l.partije.map(p => [p.s, p.k]), [['OGR.DUGI', 10]]);
  });
  test('višak u sortimentu ide na druge iste vrste, a bez pokrića ostaje za provjeru', () => {
    const p = [r(D(2026, 8, 1), 'III L', 10), ...sj, r(D(2026, 8, 1), 'II Č', 5)];
    const x = jedan(p, [r(D(2026, 12, 20), 'II L', 125)]);
    assert.equal(x.l.ostalo, 5);
    assert.equal(x.l.visak, 0);
    const y = jedan(p, [r(D(2026, 12, 20), 'II L', 140)]);
    assert.equal(y.l.visak, 10);
    assert.equal(y.c.ostalo, 5, 'lišćari ne diraju četinare');
  });
  test('račun se uvijek slaže: ostalo − višak = sječa − otprema', () => {
    const x = jedan(sj, [r(D(2026, 9, 1), 'I L', 33.3), r(D(2026, 12, 1), 'II L', 101.7)]);
    assert.ok(Math.abs((x.l.ostalo - x.l.visak) - (x.l.sjeca - x.l.otprema)) < 1e-6);
  });
  test('međuzbirovi se ne broje dvaput, a samo upisan zbir grupe se ne gubi', () => {
    const x = jedan([r(D(2026, 12, 1), 'II L', 10), r(D(2026, 12, 1), 'TRUPCI L', 10), r(D(2026, 12, 1), 'LIŠĆARI', 10), r(D(2026, 12, 2), 'LIŠĆARI', 7)], []);
    assert.equal(x.l.sjeca, 17);
    assert.deepEqual(x.l.partije.map(p => p.s), ['II L', 'Nerazvrstano']);
  });
  test('prosječno čekanje i spajanje naziva odjela', () => {
    const { lista, cekanje } = C.neotpremljeno([r(D(2026, 12, 1), 'II L', 10)], [r(D(2026, 12, 11), 'II L', 10, 'a  1')], danas);
    assert.equal(lista.length, 1);
    assert.equal(cekanje, 10);
  });
});

test('vrijednost: međuzbirovi se ne broje, a količina bez cijene se izdvaja', () => {
  const v = C.vrijednost([{ sortiment: 'II Č', kolicina: 10 }, { sortiment: 'TRUPCI Č', kolicina: 10 }, { sortiment: 'GULE', kolicina: 3 }], { 'II Č': 150.5 });
  assert.deepEqual(v, { km: 1505, bez: 3, m3: 13 });
});
