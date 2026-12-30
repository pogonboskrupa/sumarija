// js/analiza.js — tab "Analiza", samo za korisnika "Tehnolog za gazdovanje šumama":
//   1) neotpremljena roba (sječa − otprema) i koliko čeka  2) prognoza plana  3) vrijednost u KM
// Koristi podatke koje server već šalje (primke, otpreme, stanje-zaliha, get_dinamika).
// Računanje je u AnalizaCalc (čiste funkcije, tests/analiza.test.js).
(function (root) {
  'use strict';
  const DAN = 864e5;
  const GRUPE = { c: 'Σ ČETINARI', l: 'LIŠĆARI' };
  // Osnovni sortimenti — bez međuzbirova (TRUPCI Č/L, Σ ČETINARI, LIŠĆARI)
  const CET = ['F/L Č', 'I Č', 'II Č', 'III Č', 'RD', 'CEL.DUGA', 'CEL.CIJEPANA', 'ŠKART'];
  const LIS = ['F/L L', 'I L', 'II L', 'III L', 'OGR.DUGI', 'OGR.CIJEPANI', 'GULE'];
  // Praznici sa stalnim datumom u FBiH (MM-DD); vjerski praznici se ne računaju
  const PRAZNICI = ['01-01', '01-02', '03-01', '05-01', '05-02', '11-25'];
  const PRAGOVI = [30, 60, 90];
  const NERAZVRSTANO = 'Nerazvrstano';

  const p2 = n => String(n).padStart(2, '0');
  const pocetak = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const pomak = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const norm = s => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const datum = s => { const p = String(s || '').trim().split('.').map(Number); return p.length >= 3 && p[2] ? new Date(p[2], p[1] - 1, p[0]) : null; };

  function radni(d) { const w = d.getDay(); return w > 0 && w < 6 && !PRAZNICI.includes(`${p2(d.getMonth() + 1)}-${p2(d.getDate())}`); }
  /** Broj radnih dana u [od, do]. */
  function radnihDana(od, doD) { let n = 0; for (let d = pocetak(od); d <= doD; d = pomak(d, 1)) if (radni(d)) n++; return n; }
  function prethodniRadni(d) { let x = pomak(d, -1); while (!radni(x)) x = pomak(x, -1); return x; }
  function dodajRadne(d, n) { let x = pocetak(d); while (n > 0) { x = pomak(x, 1); if (radni(x)) n--; } return x; }

  /** Zbir po danu (samo dvije grupe = UKUPNO Č+L, bez duplog brojanja međuzbirova). */
  function poDanu(redovi) {
    const m = new Map();
    redovi.forEach(r => {
      if (r.sortiment !== GRUPE.c && r.sortiment !== GRUPE.l) return;
      const d = datum(r.datum);
      if (d) m.set(+d, (m.get(+d) || 0) + num(r.kolicina));
    });
    return m;
  }
  const zbir = (m, od, doD) => { let s = 0; m.forEach((v, t) => { if (t >= +od && t <= +doD) s += v; }); return s; };

  /**
   * Do kojeg dana su podaci potpuni: unosi stižu idući radni dan, pa je to zadnji dan sa unosom,
   * a najranije predzadnji radni dan (dan bez rada ne smije zaustaviti računanje).
   */
  function podaciDo(m, danas) {
    const d = pocetak(danas);
    const zadnji = Math.max(0, ...[...m.keys()].filter(t => t <= +d));
    const jucer = prethodniRadni(d), prije = prethodniRadni(jucer);
    return zadnji > +prije ? new Date(zadnji) : prije;
  }
  /** Prosjek po radnom danu za zadnjih n radnih dana zaključno sa "do" (i dani bez unosa se broje). */
  function tempo(m, doD, n) {
    let od = pocetak(doD), k = radni(od) ? 1 : 0;
    while (k < n) { od = pomak(od, -1); if (radni(od)) k++; }
    return zbir(m, od, doD) / n;
  }

  /** plan: niz od 12 mjesečnih planova. */
  function prognoza(redovi, plan, danas) {
    const m = poDanu(redovi), g = danas.getFullYear(), tek = danas.getMonth();
    const doD = podaciDo(m, danas);
    const tMj = tempo(m, doD, 20), tGod = tempo(m, doD, 60);
    const mjeseci = plan.map((p, i) => {
      const a = new Date(g, i, 1), b = new Date(g, i + 1, 0);
      const ost = i <= tek ? zbir(m, a, b) : 0;
      const od = +doD >= +a ? pomak(doD, 1) : a;
      const preostalo = od <= b && i >= tek ? radnihDana(od, b) : 0;
      return { plan: p, ostvareno: ost, preostalo, prognoza: ost + preostalo * (i === tek ? tMj : tGod) };
    });
    const s = f => mjeseci.reduce((z, x) => z + f(x), 0);
    const god = { plan: s(x => x.plan), ostvareno: s(x => x.ostvareno), preostalo: s(x => x.preostalo), prognoza: s(x => x.prognoza) };
    const treba = x => (x.preostalo > 0 ? Math.max(0, x.plan - x.ostvareno) / x.preostalo : 0);
    return { podaciDo: doD, tempoMjesec: tMj, tempoGodina: tGod, mjeseci, mjesec: { ...mjeseci[tek], treba: treba(mjeseci[tek]) }, godina: { ...god, treba: treba(god) } };
  }

  /** Odjeli sa sječom u zadnjih 30 dana: koliko je ostalo do plana i kada bi bio ispunjen. */
  function zavrsetakOdjela(odjeli, primke, danas) {
    const po = new Map();
    primke.forEach(r => { const k = norm(r.odjel); if (!po.has(k)) po.set(k, []); po.get(k).push(r); });
    const doD = podaciDo(poDanu(primke), danas), out = [];
    odjeli.forEach(o => {
      const m = poDanu(po.get(norm(o.odjel)) || []);
      const zadnja = Math.max(0, ...[...m.keys()].filter(t => m.get(t) > 0 && t <= +pocetak(danas)));
      const plan = num(o.ukupnoProjekat), sj = num(o.ukupnoSjeca);
      if (!zadnja || plan <= 0 || +pocetak(danas) - zadnja > 30 * DAN) return;
      const t = tempo(m, doD, 20), ostalo = plan - sj;
      const dana = ostalo > 0 && t > 0 ? Math.ceil(ostalo / t) : null;
      out.push({ odjel: o.odjel, radiliste: o.radiliste, izvodjac: o.izvodjac, plan, sjeca: sj, ostalo, tempo: t, dana, kraj: dana ? dodajRadne(doD, dana) : null });
    });
    return out.sort((a, b) => (a.ostalo <= 0) - (b.ostalo <= 0) || (a.dana ?? 1e9) - (b.dana ?? 1e9));
  }

  const suma = (z, l) => l.reduce((s, k) => s + num(z[k]), 0);
  /** Zaliha po grupi; osnovni sortimenti ako postoje (uključuju preklasiranja), inače zbirna kolona. */
  function zalihaGrupa(z) {
    const c = suma(z, CET), l = suma(z, LIS);
    return Math.abs(c) + Math.abs(l) > 0.005 ? { c, l } : { c: num(z[GRUPE.c]) || num(z['ČETINARI']), l: num(z[GRUPE.l]) };
  }

  /** Redovi → Map odjel → { ime, radiliste, izvodjac, c/l: Map sortiment → [[dan, m³]] }, samo osnovni sortimenti. */
  function poOdjelu(redovi, danas) {
    const m = new Map(), kraj = +pocetak(danas);
    redovi.forEach(r => {
      const d = datum(r.datum), k = num(r.kolicina), s = r.sortiment;
      if (!d || !k || +d > kraj) return;
      const zb = s === GRUPE.c ? 'c' : s === GRUPE.l ? 'l' : null;
      const g = zb || (CET.includes(s) ? 'c' : LIS.includes(s) ? 'l' : null);
      if (!g) return; // međuzbirovi TRUPCI Č/L
      const key = norm(r.odjel);
      if (!m.has(key)) m.set(key, { ime: String(r.odjel || '').trim(), t: 0, c: new Map(), l: new Map(), zb: { c: new Map(), l: new Map() } });
      const o = m.get(key);
      if (+d >= o.t) { o.t = +d; o.radiliste = r.radiliste || o.radiliste; o.izvodjac = r.izvodjac || o.izvodjac; }
      const po = zb ? o.zb[g] : (o[g].get(s) || o[g].set(s, new Map()).get(s));
      po.set(+d, (po.get(+d) || 0) + k);
    });
    // Ako je u redu upisan samo zbir grupe, razlika ide u "Nerazvrstano" da se ukupno slaže sa ostatkom aplikacije
    m.forEach(o => ['c', 'l'].forEach(g => {
      const ner = new Map();
      o.zb[g].forEach((v, t) => { let x = v; o[g].forEach(po => { x -= po.get(t) || 0; }); if (x > 0.05) ner.set(t, x); });
      if (ner.size) o[g].set(NERAZVRSTANO, ner);
    }));
    return m;
  }

  /**
   * Preklasirana roba mijenja sortiment, a datum sječe ostaje. Uzima se od zadnje posječene do dana
   * preklasiranja, jer je to roba koja je tada još bila na stanju (starija je već otpremljena).
   */
  function preklasiraj(P, prekl, danas) {
    prekl.filter(p => p.tip !== 'RAZLIKA_MJERENJA' && num(p.kolicina) > 0)
      .map(p => ({ ...p, d: datum(p.datum) || pocetak(danas) })).sort((a, b) => a.d - b.d)
      .forEach(p => {
        const o = P.get(norm(p.odjel)), g = s => (CET.includes(s) ? 'c' : LIS.includes(s) ? 'l' : null);
        const izv = o && g(p.iz) && g(p.u) && o[g(p.iz)].get(p.iz);
        if (!izv) return;
        const cilj = o[g(p.u)].get(p.u) || o[g(p.u)].set(p.u, new Map()).get(p.u);
        let k = num(p.kolicina);
        [...izv.keys()].filter(t => t <= +p.d).sort((a, b) => b - a).forEach(t => {
          const uz = Math.min(izv.get(t), k);
          if (uz <= 0) return;
          izv.set(t, izv.get(t) - uz);
          cilj.set(t, (cilj.get(t) || 0) + uz);
          k -= uz;
        });
      });
    return P;
  }

  /**
   * Neotpremljena roba po odjelu i sortimentu: posječeno − otpremljeno. Otprema se skida sa
   * najstarije sječe istog sortimenta; višak (drugačije klasirano pri otpremi) sa najstarije
   * sječe iste vrste; ono što ni tada nema pokriće je "visak" — za provjeru unosa.
   * Vraća i prosječno čekanje do otpreme (dani) za otpremu u zadnjih 90 dana.
   */
  function neotpremljeno(primke, otpreme, danas, prekl) {
    const P = preklasiraj(poOdjelu(primke, danas), prekl || [], danas), O = poOdjelu(otpreme, danas), d0 = +pocetak(danas);
    let cekK = 0, cekD = 0;
    const uzmi = (partije, t, k) => {
      for (const x of partije) {
        if (k <= 0.0005) break;
        if (x.k <= 0) continue;
        const uz = Math.min(x.k, k);
        x.k -= uz; k -= uz;
        if (t != null && d0 - t <= 90 * DAN) { cekK += uz; cekD += uz * Math.max(0, (t - x.t) / DAN); }
      }
      return k;
    };
    const lista = [...new Set([...P.keys(), ...O.keys()])].map(key => {
      const p = P.get(key), o = O.get(key), r = { odjel: (p || o).ime, radiliste: (p || o).radiliste, izvodjac: (p || o).izvodjac };
      ['c', 'l'].forEach(g => {
        const partije = [], ostalo = [];
        let sjeca = 0, otprema = 0;
        if (p) p[g].forEach((po, s) => po.forEach((k, t) => { sjeca += k; partije.push({ s, t, k }); }));
        partije.sort((a, b) => a.t - b.t);
        if (o) {
          o[g].forEach((po, s) => {
            const svoje = partije.filter(x => x.s === s);
            [...po].sort((a, b) => a[0] - b[0]).forEach(([t, k]) => { otprema += k; const v = uzmi(svoje, t, k); if (v > 0.0005) ostalo.push([t, v]); });
          });
        }
        let visak = 0;
        ostalo.sort((a, b) => a[0] - b[0]).forEach(([t, k]) => { visak += uzmi(partije, t, k); });
        const ost = partije.filter(x => x.k > 0.005).map(x => ({ s: x.s, t: x.t, k: x.k, dana: Math.round((d0 - x.t) / DAN) }));
        r[g] = { sjeca, otprema, ostalo: ost.reduce((a, x) => a + x.k, 0), visak: visak > 0.005 ? visak : 0, partije: ost };
      });
      return r;
    });
    return { lista, cekanje: cekK > 0 ? cekD / cekK : null };
  }
  /** Raspodjela partija na [do 30, 31–60, 61–90, preko 90 dana]. */
  function razredi(partije) {
    const b = [0, 0, 0, 0];
    partije.forEach(x => { const i = PRAGOVI.findIndex(p => x.dana <= p); b[i < 0 ? 3 : i] += x.k; });
    return b;
  }

  /** Vrijednost redova {sortiment, kolicina}: { km, bez } — bez = m³ za koje nema cijene. */
  function vrijednost(redovi, cijene) {
    let km = 0, bez = 0, m3 = 0;
    redovi.forEach(r => {
      if (!CET.includes(r.sortiment) && !LIS.includes(r.sortiment) && r.sortiment !== NERAZVRSTANO) return;
      const k = num(r.kolicina), c = cijene[r.sortiment];
      m3 += k;
      if (c > 0) km += k * c; else bez += k;
    });
    return { km, bez, m3 };
  }

  root.AnalizaCalc = { CET, LIS, radni, radnihDana, podaciDo, poDanu, tempo, prognoza, zavrsetakOdjela, zalihaGrupa, neotpremljeno, razredi, vrijednost, datum };
  if (!root.document) return;

  // ---------------------------------------------------------------- prikaz
  const C = root.AnalizaCalc, TAB = 'analiza', CIJENE = 'sumarija_cjenovnik';
  const MJ = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Juni', 'Juli', 'August', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? ''));
  const f0 = v => Math.round(v || 0).toLocaleString('de-DE');
  const f1 = v => (v || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dmy = d => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}.`;
  const predznak = v => (v >= 0 ? '+' : '−') + f0(Math.abs(v));
  const kart = (t, d, b) => `<section class="nv3-c an-c"><h2>${t}<small>${d || ''}</small></h2>${b}</section>`;
  const kpi = l => `<div class="nv3-k" style="--n:${l.length}">${l.map(x => `<div class="nv3-c"><div class="t">${x[0]}</div><div class="v ${x[3] || ''}">${x[1]}</div><div class="an-s">${x[2] || ''}</div></div>`).join('')}</div>`;
  const cipovi = (ime, izbor, l) => `<div class="an-f">${l.map(x => `<button type="button" data-${ime}="${x[0]}" aria-pressed="${x[0] === izbor}" class="${x[0] === izbor ? 'active' : ''}">${x[1]}</button>`).join('')}</div>`;
  const nap = t => `<p class="an-n">${t}</p>`;
  const tabela = (gl, red, uk) => `<div class="an-t"><table class="ot-table"><thead><tr>${gl.map((x, i) => `<th class="${i ? 'num' : 'ot-first'}">${x}</th>`).join('')}</tr></thead><tbody>${red.join('')}</tbody>${uk ? `<tfoot><tr class="sum-row">${uk.map((x, i) => `<td class="${i ? 'num' : 'ot-first'}">${x}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
  const red = (c, a) => `<tr${a || ''}>${c.map((x, i) => `<td class="${i ? 'num' : 'ot-first'}">${x}</td>`).join('')}</tr>`;

  let D = null, pod = 'zaliha', vrsta = 'sve', period = 'mj';
  const citajCijene = () => { try { return JSON.parse(localStorage.getItem(CIJENE) || '{}') || {}; } catch (_) { return {}; } };

  function crtajPrognozu(box) {
    const n = new Date(), S = C.prognoza(D.primke, D.plan, n), O = C.prognoza(D.otpreme, D.plan, n);
    const imaPlan = S.godina.plan > 0, m = n.getMonth(), g = n.getFullYear(), uMj = period === 'mj';
    const strana = (naz, X, boja) => {
      const x = uMj ? X.mjesec : X.godina, t = uMj ? X.tempoMjesec : X.tempoGodina, pct = x.plan > 0 ? x.prognoza / x.plan * 100 : 0, raz = x.prognoza - x.plan;
      const sir = v => (x.plan > 0 ? Math.min(100, v / x.plan * 100) : 0);
      const red2 = !imaPlan ? `Tempo <b>${f0(t)} m³/dan</b>`
        : x.ostvareno >= x.plan ? '✅ Plan je ispunjen'
          : x.preostalo ? `Tempo ${f0(t)} m³/dan · za plan treba <b class="${x.treba > t ? 'an-c1' : ''}">${f0(x.treba)} m³/dan</b>` : 'Nema više radnih dana u periodu';
      return `<section class="nv3-c an-c"><h2>${naz}<small>${imaPlan ? `plan ${f0(x.plan)} m³` : 'nema plana'}</small></h2>
        <div class="an-v">${f0(x.prognoza)} <small>m³ na kraju${imaPlan ? `, ${f0(pct)}% plana` : ''}</small></div>
        ${imaPlan ? `<div class="an-pl" role="img" aria-label="Ostvareno ${f0(sir(x.ostvareno))}%, prognoza ${f0(pct)}% plana"><i style="width:${sir(x.prognoza)}%;background:${boja};opacity:.38"></i><i style="width:${sir(x.ostvareno)}%;background:${boja}"></i></div>` : ''}
        <div class="an-op">Do sada <b>${f0(x.ostvareno)} m³</b>${imaPlan ? ` · ${raz >= 0 ? `iznad plana <b>${f0(raz)} m³</b>` : `nedostaje <b class="an-c1">${f0(-raz)} m³</b>`}` : ''} · preostalo ${x.preostalo} radnih dana<br>${red2}</div></section>`;
    };
    const redovi = S.mjeseci.map((x, i) => {
      const bud = i > m, o = O.mjeseci[i];
      return red([MJ[i] + (i === m ? ' (tekući)' : ''), f0(x.plan), bud ? '—' : f0(x.ostvareno), `<b>${f0(x.prognoza)}</b>`, imaPlan ? predznak(x.prognoza - x.plan) : '—', bud ? '—' : f0(o.ostvareno), `<b>${f0(o.prognoza)}</b>`], bud ? ' class="an-bud"' : '');
    });
    const od = C.zavrsetakOdjela(D.stanje, D.primke, n);
    box.innerHTML = (imaPlan ? '' : `<div class="nv3-al a">Plan (list DINAMIKA) nije učitan, pa se vidi samo tempo i procjena količine.</div>`)
      + (imaPlan && m === 0 ? `<div class="nv3-al b">Januar: provjerite da je u listu DINAMIKA već plan za ${g}. godinu.</div>` : '')
      + cipovi('per', period, [['mj', MJ[m]], ['god', `${g}. godina`]])
      + `<div class="nv3-2">${strana('🪓 Sječa', S, '#0b8a60')}${strana('🚛 Otprema', O, '#2563eb')}</div>`
      + kart('🏭 Kada bi odjeli ispunili plan', 'sječa u zadnjih 30 dana', od.length ? tabela(['Odjel', 'Realizacija', 'Projekat m³', 'Ostalo m³', 'Tempo m³/dan', 'Procjena'],
        od.map((x, i) => { const p = x.sjeca / x.plan * 100; return red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, `<div class="an-re"><div><i style="width:${Math.min(100, p)}%;background:${p >= 106 ? '#dc2626' : '#0b8a60'}"></i></div><b>${f0(p)}%</b></div>`, f0(x.plan), x.ostalo > 0 ? f0(x.ostalo) : `<span class="an-c1">+${f0(-x.ostalo)}</span>`, f1(x.tempo),
          x.ostalo <= 0 ? '<b>plan ispunjen</b>' : x.kraj && x.dana <= 250 ? `<b>${dmy(x.kraj)}</b>` : 'nije blizu'], ` data-od="${i}" class="an-kl"`); })) : nap('Nema odjela sa sječom u zadnjih 30 dana.'))
      + kart('📅 Po mjesecima', `${g}., m³`, tabela(['Mjesec', 'Plan', 'Sječa', 'Sječa, prognoza', 'Razlika do plana', 'Otprema', 'Otprema, prognoza'], redovi,
        ['UKUPNO', f0(S.godina.plan), f0(S.godina.ostvareno), f0(S.godina.prognoza), imaPlan ? predznak(S.godina.prognoza - S.godina.plan) : '—', f0(O.godina.ostvareno), f0(O.godina.prognoza)]))
      + nap(`Podaci su uzeti zaključno sa ${dmy(S.podaciDo)} Tempo za mjesec je prosjek zadnjih 20 radnih dana, a za godinu zadnjih 60. Broje se i radni dani bez unosa. Uračunati su praznici sa stalnim datumom, a vjerski nisu. Procjena ne poznaje vrijeme, kvarove ni promjenu broja radnika.`);
    box.querySelectorAll('[data-per]').forEach(b => b.addEventListener('click', () => { period = b.dataset.per; crtajPrognozu(box); }));
    klikOdjel(box, od);
  }

  function klikOdjel(box, l) {
    box.querySelectorAll('[data-od]').forEach(tr => tr.addEventListener('click', () => {
      const x = l[+tr.dataset.od];
      if (typeof otvoriOdjelAktivnost === 'function') otvoriOdjelAktivnost(x.odjel, x.radiliste || '', x.izvodjac || '');
    }));
  }

  const RAZ = ['do 30 dana', '31–60', '61–90', 'preko 90'];
  const RB = ['#10b981', '#eab308', '#f97316', '#dc2626'];
  const zb = a => a.reduce((x, y) => x + y, 0);
  const traka = (b, cls) => `<div class="an-tr ${cls || ''}" role="img" aria-label="${RAZ.map((r, i) => `${r}: ${f0(b[i])} m³`).join(', ')}">${b.map((v, i) => (v > 0 ? `<i style="flex:${v};background:${RB[i]}"></i>` : '')).join('')}</div>`;
  const mali = d => { const x = new Date(d); return `${p2(x.getDate())}.${p2(x.getMonth() + 1)}.${x.getFullYear() === new Date().getFullYear() ? '' : x.getFullYear() + '.'}`; };
  const opsegDana = l => { const t = l.map(x => x.t), a = Math.min(...t), b = Math.max(...t); return a === b ? mali(a) : `${mali(a)} – ${mali(b)}`; };
  const grupe = () => (vrsta === 'sve' ? ['c', 'l'] : [vrsta]);

  function crtajZalihu(box) {
    const G = grupe(), n = new Date();
    const svi = D.neo.lista.map(o => {
      const z = f => zb(G.map(g => o[g][f])), partije = G.flatMap(g => o[g].partije);
      return { ...o, sj: z('sjeca'), ot: z('otprema'), ost: z('ostalo'), visak: z('visak'), partije, b: C.razredi(partije) };
    });
    const l = svi.filter(x => x.ost >= 0.5).sort((a, b) => b.b[3] - a.b[3] || b.b[2] - a.b[2] || b.ost - a.ost);
    const Z = f => zb(l.map(f)), T = Z(x => x.ost), sj = Z(x => x.sj), ot = Z(x => x.ot), uk = RAZ.map((_, i) => Z(x => x.b[i]));
    const vis = Z(x => x.visak);

    const sort = new Map();
    l.forEach(o => o.partije.forEach(x => { if (!sort.has(x.s)) sort.set(x.s, []); sort.get(x.s).push(x); }));
    const sl = [...sort].map(([s, p]) => ({ s, b: C.razredi(p) })).map(x => ({ ...x, uk: zb(x.b) })).filter(x => x.uk >= 0.5).sort((a, b) => b.uk - a.uk);

    // Zadnjih 6 mjeseci; zaliha na kraju mjeseca = sadašnja vraćena unazad za kasniju sječu i otpremu
    const kljuc = d => d.getFullYear() * 12 + d.getMonth(), tek = kljuc(n), nazivi = G.map(g => (g === 'c' ? 'Σ ČETINARI' : 'LIŠĆARI'));
    const poMj = r => { const m = new Map(); r.forEach(x => { const d = nazivi.includes(x.sortiment) && datum(x.datum); if (d) m.set(kljuc(d), (m.get(kljuc(d)) || 0) + num(x.kolicina)); }); return m; };
    const ms = poMj(D.primke), mo = poMj(D.otpreme), mj = [];
    for (let i = 0, z = T; i < 6; i++) { const k = tek - i, s = ms.get(k) || 0, o = mo.get(k) || 0; mj.unshift({ k, s, o, z }); z -= s - o; }
    const mx = Math.max(1, ...mj.map(x => Math.max(x.s, x.o)));

    // Za provjeru: otpremljeno bez sječe, i razlika prema listu Stanje zaliha
    const st = new Map(D.stanje.map(o => [norm(o.odjel), C.zalihaGrupa(o.zaliha || {})]));
    const prov = svi.map(x => { const s = st.get(norm(x.odjel)), lis = s ? zb(G.map(g => s[g])) : null, racun = x.sj - x.ot; return { ...x, lis, racun, raz: lis == null ? 0 : racun - lis }; })
      .filter(x => x.visak >= 5 || Math.abs(x.raz) >= 5).sort((a, b) => Math.max(b.visak, Math.abs(b.raz)) - Math.max(a.visak, Math.abs(a.raz)));

    const naj = l.filter(x => x.b[3] >= 0.5).slice(0, 3);
    box.innerHTML = cipovi('v', vrsta, [['sve', 'Sve'], ['c', 'Četinari'], ['l', 'Lišćari']])
      + (window.ARHIVA_GODINA ? `<div class="nv3-al b">Arhiva ima samo unose iz ${window.ARHIVA_GODINA}. godine, pa roba posječena ranije nije u ovom računu.</div>` : '')
      + `<section class="nv3-c an-eq"><small>🌳 NIJE OTPREMLJENO${vrsta === 'sve' ? '' : vrsta === 'c' ? ', ČETINARI' : ', LIŠĆARI'}</small><div><b>${f0(T)}</b> m³</div>
        <p>Roba koja još čeka na ${l.length} ${l.length % 10 === 1 && l.length % 100 !== 11 ? 'odjelu' : 'odjela'}. Na tim odjelima je od početka sječe (sve godine) posječeno ${f0(sj)} m³, a otpremljeno ${f0(ot)} m³${sj ? ` (${f0(ot / sj * 100)}%)` : ''}.</p>
        <p>Ovo nisu sječa i otprema za tekuću godinu.${vis >= 0.5 ? ` U otpremi je ${f0(vis)} m³ bez pokrića u sječi, pa je ostatak za toliko veći od razlike; vidi „Provjeriti“ ispod.` : ''}</p></section>`
      + kart('⏳ Koliko dugo čeka', 'otprema se prvo skida sa najstarije sječe istog sortimenta', T > 0 ? traka(uk, 'an-vel') + `<div class="an-rz">${RAZ.map((r, i) => `<div><span><i class="an-b" style="background:${RB[i]}"></i>${r}</span><b>${f0(uk[i])} m³</b>${f0(uk[i] / T * 100)}%</div>`).join('')}</div>` : nap('Sva roba je otpremljena.'))
      + (naj.length ? `<div class="nv3-al a">⚠️ ${f0(uk[3])} m³ čeka duže od 90 dana. Najviše: ${naj.map(x => `${esc(x.odjel)} (${f0(x.b[3])} m³)`).join(', ')}.</div>` : '')
      + kart('🏭 Po odjelima', 'najstarije prvo · klik otvara šta je tačno ostalo', l.length ? tabela(['Odjel', 'Posječeno', 'Otpremljeno', 'Ostalo', ...RAZ, 'Najstarije od', 'Sastav'],
        l.map((x, i) => red([`<span class="an-st">▸</span> ${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, f0(x.sj), f0(x.ot), `<b>${f0(x.ost)}</b>`, ...x.b.map((v, j) => (v >= 0.5 ? (j === 3 ? `<b class="an-c1">${f0(v)}</b>` : f0(v)) : '-')), mali(Math.min(...x.partije.filter(p => p.k >= 0.05).map(p => p.t))), traka(x.b)], ` data-dt="${i}" class="an-kl" tabindex="0" aria-expanded="false"`)),
        ['UKUPNO', f0(sj), f0(ot), f0(T), ...uk.map(f0), '', '']) : nap('Nema neotpremljene robe za izabranu vrstu.'))
      + `<div class="nv3-2">${kart('🪵 Po sortimentima', 'nije otpremljeno, m³', sl.length ? tabela(['Sortiment', 'Ostalo', 'preko 90', 'Sastav'], sl.map(x => red([esc(x.s), `<b>${f0(x.uk)}</b>`, x.b[3] >= 0.5 ? `<b class="an-c1">${f0(x.b[3])}</b>` : '-', traka(x.b)])), ['UKUPNO', f0(zb(sl.map(x => x.uk))), f0(zb(sl.map(x => x.b[3]))), '']) : nap('Nema robe.'))}
        ${kart('📊 Sječa i otprema', 'svi odjeli, zadnjih 6 mjeseci, m³', `<div class="an-mj">${mj.map(x => `<div><div class="st" role="img" aria-label="sječa ${f0(x.s)}, otprema ${f0(x.o)} m³"><i style="height:${x.s / mx * 100}%;background:#10b981"></i><i style="height:${x.o / mx * 100}%;background:#2563eb"></i></div><b>${MJ[((x.k % 12) + 12) % 12].slice(0, 3)}</b><span class="s">${f0(x.s)}</span><span class="o">${f0(x.o)}</span><span>zaliha ${f0(x.z)}</span></div>`).join('')}</div>
          <p class="an-op"><i class="an-b" style="background:#10b981"></i>sječa &nbsp; <i class="an-b" style="background:#2563eb"></i>otprema${D.neo.cekanje == null ? '' : `<br>Roba otpremljena u zadnjih 90 dana čekala je u prosjeku <b>${f0(D.neo.cekanje)} dana</b>.`}</p>`)}</div>`
      + (prov.length ? kart('🔎 Provjeriti', `${prov.length} odjela sa razlikom od 5 m³ i više`, tabela(['Odjel', 'Sječa − otprema', 'List Stanje zaliha', 'Razlika', 'Otpremljeno bez sječe'],
        prov.map(x => red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, f0(x.racun), x.lis == null ? 'nema odjela' : f0(x.lis), Math.abs(x.raz) >= 0.5 ? `<b>${predznak(x.raz)}</b>` : '-', x.visak >= 0.5 ? `<b class="an-c1">${f0(x.visak)}</b>` : '-'])))
        + nap('Razlika obično znači da nedostaje unos sječe ili otpreme, ili da je količina upisana na pogrešan odjel ili vrstu drveta.')) : '')
      + nap('Starost je procjena jer se pri otpremi ne upisuje iz koje je sječe roba. Kad se u jednom sortimentu otpremi više nego što je posječeno, višak se skida sa najstarije sječe drugih sortimenata iste vrste. Preklasiranja su uračunata.');

    box.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { vrsta = b.dataset.v; crtajZalihu(box); }));
    box.querySelectorAll('[data-dt]').forEach(tr => {
      const f = () => {
        const otv = tr.getAttribute('aria-expanded') === 'true', x = l[+tr.dataset.dt];
        tr.setAttribute('aria-expanded', String(!otv));
        tr.querySelector('.an-st').textContent = otv ? '▸' : '▾';
        if (otv) { tr.nextElementSibling.remove(); return; }
        const po = new Map();
        x.partije.forEach(p => { if (!po.has(p.s)) po.set(p.s, []); po.get(p.s).push(p); });
        const r = document.createElement('tr');
        r.className = 'an-dt';
        r.innerHTML = `<td colspan="10">${tabela(['Šta je ostalo', 'Ostalo m³', ...RAZ, 'Iz sječe'], [...po].map(([s, p]) => ({ s, p, b: C.razredi(p) })).sort((a, b) => b.b[3] - a.b[3] || zb(b.b) - zb(a.b))
          .map(y => red([esc(y.s), `<b>${f1(zb(y.b))}</b>`, ...y.b.map((v, j) => (v >= 0.05 ? (j === 3 ? `<b class="an-c1">${f1(v)}</b>` : f1(v)) : '-')), opsegDana(y.p)])))}<button type="button" class="an-dg">Sječa i otprema po danima</button></td>`;
        r.querySelector('button').addEventListener('click', () => { if (typeof otvoriOdjelAktivnost === 'function') otvoriOdjelAktivnost(x.odjel, x.radiliste || '', x.izvodjac || ''); });
        tr.after(r);
      };
      tr.addEventListener('click', f);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter') f(); });
    });
  }

  function crtajVrijednost(box) {
    const polja = l => l.map(s => `<label><span>${esc(s)}</span><input type="text" inputmode="decimal" data-s="${esc(s)}" autocomplete="off" placeholder="KM/m³"></label>`).join('');
    box.innerHTML = '<div id="an-vr" class="an-g"></div>' + kart('🏷️ Cjenovnik', 'KM po m³', `<div class="an-cj"><div><h4>Četinari</h4>${polja(CET)}</div><div><h4>Lišćari</h4>${polja(LIS)}</div></div>
      ${nap('Cijene se čuvaju samo u ovom pregledniku, na ovom uređaju, i ne šalju se na server. Unesite ih sa PDV-om ili bez njega, ali sve jednako. Ista cijena važi za cijeli period.')}`);
    const c = citajCijene();
    box.querySelectorAll('[data-s]').forEach(i => {
      if (c[i.dataset.s] > 0) i.value = String(c[i.dataset.s]).replace('.', ',');
      i.addEventListener('input', () => {
        const t = i.value.trim().replace(/\s/g, ''), v = parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
        const los = t !== '' && !(v >= 0 && /^[\d.,]+$/.test(t));
        i.classList.toggle('an-los', los);
        i.setAttribute('aria-invalid', String(los));
        const n = citajCijene();
        if (!los && v > 0) n[i.dataset.s] = v; else delete n[i.dataset.s];
        try { localStorage.setItem(CIJENE, JSON.stringify(n)); } catch (_) { if (typeof showWarning === 'function') showWarning('Cjenovnik nije sačuvan', 'Memorija preglednika je puna.'); }
        // Rezultati su iznad cjenovnika: polje u koje se kuca ostaje na istom mjestu
        const y = i.getBoundingClientRect().top;
        rezultati();
        window.scrollBy(0, i.getBoundingClientRect().top - y);
      });
    });
    rezultati();
  }

  function rezultati() {
    const box = document.getElementById('an-vr');
    if (!box) return;
    const c = citajCijene(), n = new Date(), g = n.getFullYear(), m = n.getMonth();
    if (!Object.keys(c).length) { box.innerHTML = '<div class="nv3-al b">Unesite cijene u cjenovnik ispod i odmah ćete vidjeti vrijednost otpreme i zalihe.</div>'; return; }
    const ot = D.otpreme.map(r => ({ ...r, d: datum(r.datum) })).filter(r => r.d && r.d.getFullYear() === g);
    const V = l => C.vrijednost(l, c);
    const red3 = p => p.map(y => ({ sortiment: y.s, kolicina: y.k }));
    const zal = D.neo.lista.map(o => { const p = [...o.c.partije, ...o.l.partije]; return { odjel: o.odjel, radiliste: o.radiliste, izvodjac: o.izvodjac, ...V(red3(p)), st: V(red3(p.filter(y => y.dana > 90))) }; }).filter(x => x.m3 >= 0.5).sort((a, b) => b.km - a.km);
    const stara = V(red3(D.neo.lista.flatMap(o => [...o.c.partije, ...o.l.partije]).filter(y => y.dana > 90)));
    const god = V(ot), mj = V(ot.filter(r => r.d.getMonth() === m)), zu = zal.reduce((a, x) => ({ km: a.km + x.km, bez: a.bez + x.bez, m3: a.m3 + x.m3 }), { km: 0, bez: 0, m3: 0 });
    const opis = x => `${f0(x.m3)} m³` + (x.bez >= 0.5 ? ` · <b class="an-c1">${f0(x.bez)} m³ bez cijene</b>` : '');
    const kup = new Map();
    ot.forEach(r => { const k = String(r.kupac || '').trim() || 'Nepoznato'; if (!kup.has(k)) kup.set(k, []); kup.get(k).push(r); });
    const kl = [...kup].map(([k, l]) => ({ k, ...V(l) })).filter(x => x.m3 >= 0.5).sort((a, b) => b.km - a.km);
    const sl = [...CET, ...LIS].map(s => ({ s, ...V(ot.filter(r => r.sortiment === s)) })).filter(x => x.m3 >= 0.5);
    const km = x => (x.km > 0 ? f0(x.km) : '—'), pros = x => (x.m3 - x.bez > 0 ? f1(x.km / (x.m3 - x.bez)) : '—');
    box.innerHTML = kpi([[`🚛 Otprema, ${MJ[m].toLowerCase()}`, `${f0(mj.km)} <small>KM</small>`, opis(mj), 'o'], [`🚛 Otprema, ${g}`, `${f0(god.km)} <small>KM</small>`, opis(god), 'o'], ['🌳 Neotpremljena roba', `${f0(zu.km)} <small>KM</small>`, opis(zu), 's'], ['⏳ Čeka preko 90 dana', `${f0(stara.km)} <small>KM</small>`, opis(stara), stara.km > 0 ? 'an-c1' : '']])
      + (god.bez + zu.bez >= 0.5 ? '<div class="nv3-al a">Količine bez cijene nisu u zbiru, pa je stvarna vrijednost veća.</div>' : '')
      + `<div class="nv3-2">${kart('📅 Otprema po mjesecima', `${g}.`, tabela(['Mjesec', 'm³', 'KM'], MJ.slice(0, m + 1).map((x, i) => { const v = V(ot.filter(r => r.d.getMonth() === i)); return red([x, f0(v.m3), `<b>${km(v)}</b>`]); }), ['UKUPNO', f0(god.m3), f0(god.km)]))}
        ${kart('🪵 Otprema po sortimentima', `${g}.`, tabela(['Sortiment', 'm³', 'KM/m³', 'KM'], sl.map(x => red([esc(x.s), f0(x.m3), c[x.s] ? f1(c[x.s]) : '<span class="an-c1">nema</span>', `<b>${km(x)}</b>`])), ['UKUPNO', f0(god.m3), pros(god), f0(god.km)]))}</div>`
      + kart('🏢 Po kupcima', `${g}., ${kl.length} kupaca`, tabela(['Kupac', 'm³', 'Prosjek KM/m³', 'KM', 'Udio'], kl.map(x => red([esc(x.k), f0(x.m3), pros(x), `<b>${km(x)}</b>`, god.km ? f1(x.km / god.km * 100) + '%' : '—'])), ['UKUPNO', f0(god.m3), pros(god), f0(god.km), '']))
      + kart('🌳 Neotpremljena roba po odjelima', '', tabela(['Odjel', 'm³', 'KM', 'KM preko 90 dana'], zal.map((x, i) => red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, f0(x.m3), `<b>${km(x)}</b>`, x.st.km > 0 ? `<b class="an-c1">${f0(x.st.km)}</b>` : '-'], ` data-od="${i}" class="an-kl"`)), ['UKUPNO', f0(zu.m3), f0(zu.km), f0(stara.km)]));
    klikOdjel(box, zal);
  }

  const PRIKAZI = { zaliha: ['🌳 Neotpremljena roba', crtajZalihu], prognoza: ['📈 Prognoza plana', crtajPrognozu], vrijednost: ['💰 Vrijednost', crtajVrijednost] };
  function crtaj() {
    const b = document.getElementById('an-box');
    b.innerHTML = `<div class="an-pod" role="tablist">${Object.keys(PRIKAZI).map(k => `<button type="button" role="tab" aria-selected="${k === pod}" data-p="${k}" class="${k === pod ? 'active' : ''}">${PRIKAZI[k][0]}</button>`).join('')}</div><div id="an-tijelo" class="an-g"></div>`;
    b.querySelectorAll('[data-p]').forEach(x => x.addEventListener('click', () => { pod = x.dataset.p; crtaj(); }));
    PRIKAZI[pod][1](document.getElementById('an-tijelo'));
  }

  root.loadAnaliza = async function () {
    if (!root.jeTehnolog || !root.jeTehnolog() || !isActiveTab(TAB)) return;
    const b = document.getElementById('an-box');
    if (!b.children.length) requestLoadingScreen(TAB + '-content');
    try {
      const g = new Date().getFullYear();
      const [p, o, s, d, pk] = await Promise.all([
        fetchWithCache(buildApiUrl('primke'), 'cache_primke_sjeca', false, 180000), fetchWithCache(buildApiUrl('otpreme'), 'cache_otpreme_tab', false, 180000),
        fetchWithCache(buildApiUrl('stanje-zaliha'), 'cache_stanje_zaliha', false, 180000),
        fetchWithCache(buildApiUrl('get_dinamika', { year: g }), 'cache_dinamika_' + g, false, 120000).catch(() => null),
        fetchPreklasiranjaCached().catch(() => null),
      ]);
      const los = [p, o, s].find(x => !x || x.error || x.offline);
      if (los !== undefined || !p.primke || !o.otpreme || !s.odjeli) throw new Error((los && los.error) || 'Podaci nisu dostupni, provjerite vezu.');
      if (!isActiveTab(TAB)) return;
      if (pk && Array.isArray(pk.preklasiranja)) preklasiranjaPodaci = pk.preklasiranja; // isto kao tab Stanje zaliha
      D = {
        primke: p.primke, otpreme: o.otpreme,
        stanje: s.odjeli.map(x => ({ ...x, zaliha: applyPreklasiranja(x.zaliha, x.odjel) || {} })),
        neo: C.neotpremljeno(p.primke, o.otpreme, new Date(), preklasiranjaPodaci),
        plan: Array.from({ length: 12 }, (_, i) => num(((d && d.dinamika) || {})[p2(i + 1)])),
      };
      // Tiho osvježavanje ne smije prekinuti kucanje cijene
      if (!(b.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) crtaj();
      markTabRendered(TAB);
    } catch (e) {
      console.error('[analiza]', e);
      if (!isActiveTab(TAB)) return;
      if (!b.children.length) b.innerHTML = kart('Podaci se nisu učitali', '', nap(esc(e.message)) + '<button type="button" class="izv-btn izv-btn-navy" onclick="loadAnaliza()">Pokušaj ponovo</button>');
    }
    document.getElementById('loading-screen').classList.add('hidden');
    showTabContent(TAB + '-content');
  };
})(typeof window !== 'undefined' ? window : globalThis);
