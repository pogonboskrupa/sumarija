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

describe('starost zalihe', () => {
  const s = (dana, sortiment, kolicina) => { const d = D(2026, 12, 30); d.setDate(d.getDate() - dana); return { odjel: 'A 1', datum: dmy(d), sortiment, kolicina }; };
  const r = [s(5, 'Σ ČETINARI', 10), s(45, 'Σ ČETINARI', 20), s(100, 'Σ ČETINARI', 50), s(30, 'LIŠĆARI', 8)];
  test('zalihu čini zadnja posječena količina', () => {
    const { lista } = C.starost([{ odjel: 'A 1', zaliha: { 'II Č': 40, 'OGR.DUGI': 8 } }], r, D(2026, 12, 30));
    assert.deepEqual(lista[0].c, [10, 20, 0, 10, 0]);
    assert.deepEqual(lista[0].l, [8, 0, 0, 0, 0]);
  });
  test('više zalihe nego sječe ide u "bez datuma", a minus se ne računa', () => {
    const { lista, minusa } = C.starost([{ odjel: 'A 1', zaliha: { 'II Č': 100 } }, { odjel: 'C', zaliha: { 'II L': -5 } }], r, D(2026, 12, 30));
    assert.equal(lista[0].c[4], 20);
    assert.equal(lista[0].c.reduce((a, b) => a + b, 0), 100);
    assert.equal(minusa, 1);
    assert.deepEqual(lista[1].l, [0, 0, 0, 0, 0]);
  });
});

test('vrijednost: međuzbirovi se ne broje, a količina bez cijene se izdvaja', () => {
  const v = C.vrijednost([{ sortiment: 'II Č', kolicina: 10 }, { sortiment: 'TRUPCI Č', kolicina: 10 }, { sortiment: 'GULE', kolicina: 3 }], { 'II Č': 150.5 });
  assert.deepEqual(v, { km: 1505, bez: 3, m3: 13 });
});
