// js/analiza.js — tab "Analiza", samo za korisnika "Tehnolog za gazdovanje šumama":
//   1) prognoza plana  2) starost zalihe na panju  3) vrijednost u KM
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

  /**
   * Starost zalihe: pretpostavka je da se prvo otprema najranije posječeno, pa zalihu čini
   * zadnja posječena količina. Vraća po odjelu i grupi [0–30, 31–60, 61–90, 90+, bez datuma].
   */
  function starost(odjeli, primke, danas) {
    const po = new Map();
    primke.forEach(r => {
      const g = r.sortiment === GRUPE.c ? 'c' : r.sortiment === GRUPE.l ? 'l' : null, d = g && datum(r.datum);
      if (!d) return;
      const k = norm(r.odjel) + '|' + g;
      if (!po.has(k)) po.set(k, []);
      po.get(k).push([Math.round((+pocetak(danas) - +d) / DAN), num(r.kolicina)]);
    });
    let minusa = 0;
    const lista = odjeli.map(o => {
      const z = zalihaGrupa(o.zaliha || {}), r = { odjel: o.odjel, radiliste: o.radiliste, izvodjac: o.izvodjac };
      if (z.c + z.l < -0.5) minusa++;
      ['c', 'l'].forEach(g => {
        const b = [0, 0, 0, 0, 0];
        let ost = Math.max(0, z[g]);
        (po.get(norm(o.odjel) + '|' + g) || []).filter(x => x[0] >= 0).sort((x, y) => x[0] - y[0]).forEach(([dana, k]) => {
          if (ost <= 0 || k <= 0) return;
          const uz = Math.min(ost, k), i = PRAGOVI.findIndex(p => dana <= p);
          b[i < 0 ? 3 : i] += uz;
          ost -= uz;
        });
        b[4] = ost > 0.005 ? ost : 0;
        r[g] = b;
      });
      return r;
    });
    return { lista, minusa };
  }

  /** Vrijednost redova {sortiment, kolicina}: { km, bez } — bez = m³ za koje nema cijene. */
  function vrijednost(redovi, cijene) {
    let km = 0, bez = 0, m3 = 0;
    redovi.forEach(r => {
      if (!CET.includes(r.sortiment) && !LIS.includes(r.sortiment)) return;
      const k = num(r.kolicina), c = cijene[r.sortiment];
      m3 += k;
      if (c > 0) km += k * c; else bez += k;
    });
    return { km, bez, m3 };
  }

  root.AnalizaCalc = { CET, LIS, radni, radnihDana, podaciDo, poDanu, tempo, prognoza, zavrsetakOdjela, zalihaGrupa, starost, vrijednost, datum };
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
  const nap = t => `<p class="an-n">${t}</p>`;
  const tabela = (gl, red, uk) => `<div class="an-t"><table class="ot-table"><thead><tr>${gl.map((x, i) => `<th class="${i ? 'num' : 'ot-first'}">${x}</th>`).join('')}</tr></thead><tbody>${red.join('')}</tbody>${uk ? `<tfoot><tr class="sum-row">${uk.map((x, i) => `<td class="${i ? 'num' : 'ot-first'}">${x}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
  const red = (c, a) => `<tr${a || ''}>${c.map((x, i) => `<td class="${i ? 'num' : 'ot-first'}">${x}</td>`).join('')}</tr>`;

  let D = null, pod = 'prognoza', vrsta = 'sve';
  const citajCijene = () => { try { return JSON.parse(localStorage.getItem(CIJENE) || '{}') || {}; } catch (_) { return {}; } };

  function crtajPrognozu(box) {
    const n = new Date(), S = C.prognoza(D.primke, D.plan, n), O = C.prognoza(D.otpreme, D.plan, n);
    const imaPlan = S.godina.plan > 0, m = n.getMonth(), g = n.getFullYear();
    const pct = x => (x.plan > 0 ? x.prognoza / x.plan * 100 : 0);
    const boja = p => (p >= 100 ? 's' : p >= 90 ? 'an-z' : 'an-c1');
    const blok = (naz, X, period, x, t) => kpi([
      [`${naz}, ${period}`, `${f0(x.ostvareno)} <small>m³</small>`, imaPlan ? `plan ${f0(x.plan)} m³ · ${f0(x.ostvareno / x.plan * 100)}%` : 'nema plana'],
      ['Prognoza kraja', `${f0(x.prognoza)} <small>m³</small>`, imaPlan ? `${f0(pct(x))}% plana · ${predznak(x.prognoza - x.plan)} m³` : '', imaPlan ? boja(pct(x)) : ''],
      ['Sadašnji tempo', `${f0(t)} <small>m³/dan</small>`, `preostalo ${x.preostalo} radnih dana`],
      ['Potrebno za plan', !imaPlan ? '—' : x.ostvareno >= x.plan ? '✅' : x.preostalo ? `${f0(x.treba)} <small>m³/dan</small>` : '—',
        !imaPlan ? '' : x.ostvareno >= x.plan ? 'plan je ispunjen' : x.preostalo ? (x.treba > t ? `${f0(x.treba - t)} m³/dan više nego sada` : 'sadašnji tempo je dovoljan') : `nedostaje ${f0(x.plan - x.ostvareno)} m³`]]);
    const mj = MJ[m].toLowerCase();
    const redovi = S.mjeseci.map((x, i) => {
      const bud = i > m, o = O.mjeseci[i];
      return red([MJ[i] + (i === m ? ' (tekući)' : ''), f0(x.plan), bud ? '—' : f0(x.ostvareno), `<b>${f0(x.prognoza)}</b>`, imaPlan ? predznak(x.prognoza - x.plan) : '—', bud ? '—' : f0(o.ostvareno), `<b>${f0(o.prognoza)}</b>`], bud ? ' class="an-bud"' : '');
    });
    const od = C.zavrsetakOdjela(D.stanje, D.primke, n);
    box.innerHTML = (imaPlan ? '' : `<div class="nv3-al a">Plan (list DINAMIKA) nije učitan, pa se vidi samo tempo i procjena količine.</div>`)
      + (imaPlan && m === 0 ? `<div class="nv3-al b">Januar: provjerite da je u listu DINAMIKA već plan za ${g}. godinu.</div>` : '')
      + `<h3 class="an-h">🪓 Sječa</h3>` + blok('Sječa', S, mj, S.mjesec, S.tempoMjesec) + blok('Sječa', S, g, S.godina, S.tempoGodina)
      + `<h3 class="an-h">🚛 Otprema</h3>` + blok('Otprema', O, mj, O.mjesec, O.tempoMjesec) + blok('Otprema', O, g, O.godina, O.tempoGodina)
      + kart('📅 Po mjesecima', `${g}., m³`, tabela(['Mjesec', 'Plan', 'Sječa', 'Sječa, prognoza', 'Razlika do plana', 'Otprema', 'Otprema, prognoza'], redovi,
        ['UKUPNO', f0(S.godina.plan), f0(S.godina.ostvareno), f0(S.godina.prognoza), imaPlan ? predznak(S.godina.prognoza - S.godina.plan) : '—', f0(O.godina.ostvareno), f0(O.godina.prognoza)]))
      + kart('🏭 Kada bi odjeli ispunili plan', `${od.length} sa sječom u zadnjih 30 dana`, od.length ? tabela(['Odjel', 'Projekat m³', 'Posječeno', 'Ostalo', 'Tempo m³/dan', 'Radnih dana', 'Procjena'],
        od.map((x, i) => red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, f0(x.plan), `${f0(x.sjeca)} (${f0(x.sjeca / x.plan * 100)}%)`, x.ostalo > 0 ? f0(x.ostalo) : `<span class="an-c1">+${f0(-x.ostalo)}</span>`, f1(x.tempo), x.ostalo <= 0 ? '—' : x.dana == null ? '—' : x.dana > 250 ? '250+' : x.dana,
          x.ostalo <= 0 ? '<b>plan ispunjen</b>' : x.kraj && x.dana <= 250 ? `<b>${dmy(x.kraj)}</b>` : 'nije blizu'], ` data-od="${i}" class="an-kl"`))) : nap('Nema odjela sa sječom u zadnjih 30 dana.'))
      + nap(`Podaci su uzeti zaključno sa ${dmy(S.podaciDo)} Tempo za mjesec je prosjek zadnjih 20 radnih dana, a za godinu zadnjih 60. Broje se i radni dani bez unosa. Uračunati su praznici sa stalnim datumom, a vjerski nisu. Procjena ne poznaje vrijeme, kvarove ni promjenu broja radnika.`);
    klikOdjel(box, od);
  }

  function klikOdjel(box, l) {
    box.querySelectorAll('[data-od]').forEach(tr => tr.addEventListener('click', () => {
      const x = l[+tr.dataset.od];
      if (typeof otvoriOdjelAktivnost === 'function') otvoriOdjelAktivnost(x.odjel, x.radiliste || '', x.izvodjac || '');
    }));
  }

  const RAZ = ['0–30 dana', '31–60', '61–90', 'preko 90', 'bez datuma'];
  const RB = ['#10b981', '#eab308', '#f97316', '#dc2626', '#64748b'];
  function crtajStarost(box) {
    const S = C.starost(D.stanje, D.primke, new Date());
    const l = S.lista.map(x => { const b = RAZ.map((_, i) => (vrsta !== 'l' ? x.c[i] : 0) + (vrsta !== 'c' ? x.l[i] : 0)); return { ...x, b, uk: b.reduce((a, c) => a + c, 0) }; })
      .filter(x => x.uk >= 0.5).sort((a, b) => b.b[3] - a.b[3] || b.b[2] - a.b[2] || b.uk - a.uk);
    const uk = RAZ.map((_, i) => l.reduce((s, x) => s + x.b[i], 0)), T = uk.reduce((a, c) => a + c, 0);
    const traka = x => `<div class="an-tr" role="img" aria-label="${RAZ.map((r, i) => `${r}: ${f0(x.b[i])}`).join(', ')}">${x.b.map((v, i) => (v > 0 ? `<i style="width:${v / x.uk * 100}%;background:${RB[i]}"></i>` : '')).join('')}</div>`;
    const bezD = uk[4] >= 0.5, kol = bezD ? 5 : 4;
    box.innerHTML = `<div class="an-f">${[['sve', 'Sve'], ['c', 'Četinari'], ['l', 'Lišćari']].map(x => `<button type="button" data-v="${x[0]}" class="${vrsta === x[0] ? 'active' : ''}">${x[1]}</button>`).join('')}</div>`
      + kpi([['Zaliha na panju', `${f0(T)} <small>m³</small>`, `${l.length} odjela`], ...RAZ.slice(0, 4).map((r, i) => [`<i class="an-b" style="background:${RB[i]}"></i>${r}`, `${f0(uk[i])} <small>m³</small>`, T ? `${f0(uk[i] / T * 100)}%` : ''])])
      + kart('🌳 Po odjelima', 'najstarije prvo, m³', l.length ? tabela(['Odjel', 'Zaliha', ...RAZ.slice(0, kol), 'Sastav'],
        l.map((x, i) => red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, `<b>${f0(x.uk)}</b>`, ...x.b.slice(0, kol).map((v, j) => (v >= 0.5 ? (j === 3 ? `<b class="an-c1">${f0(v)}</b>` : f0(v)) : '-')), traka(x)], ` data-od="${i}" class="an-kl"`)),
        ['UKUPNO', f0(T), ...uk.slice(0, kol).map(f0), '']) : nap('Nema zalihe za izabranu vrstu.'))
      + nap(`Starost je procjena: računa se da se prvo otprema ono što je ranije posječeno, pa zalihu čini zadnja posječena količina.${bezD ? ' „Bez datuma“ je zaliha za koju u bazi nema odgovarajuće sječe.' : ''}${S.minusa ? ` Odjeli sa negativnom zalihom (${S.minusa}) nisu uračunati, pa ukupno može biti veće nego u tabu Stanje zaliha.` : ''}`);
    box.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { vrsta = b.dataset.v; crtajStarost(box); }));
    klikOdjel(box, l);
  }

  function crtajVrijednost(box) {
    const polja = l => l.map(s => `<label><span>${esc(s)}</span><input type="text" inputmode="decimal" data-s="${esc(s)}" autocomplete="off" placeholder="KM/m³"></label>`).join('');
    box.innerHTML = kart('🏷️ Cjenovnik', 'KM po m³', `<div class="an-cj"><div><h4>Četinari</h4>${polja(CET)}</div><div><h4>Lišćari</h4>${polja(LIS)}</div></div>
      ${nap('Cijene se čuvaju samo u ovom pregledniku, na ovom uređaju, i ne šalju se na server. Unesite ih sa PDV-om ili bez njega, ali sve jednako. Ista cijena važi za cijeli period.')}`) + '<div id="an-vr" class="an-g"></div>';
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
        rezultati();
      });
    });
    rezultati();
  }

  function rezultati() {
    const box = document.getElementById('an-vr');
    if (!box) return;
    const c = citajCijene(), n = new Date(), g = n.getFullYear(), m = n.getMonth();
    if (!Object.keys(c).length) { box.innerHTML = '<div class="nv3-al b">Unesite cijene i odmah ćete vidjeti vrijednost otpreme i zalihe.</div>'; return; }
    const ot = D.otpreme.map(r => ({ ...r, d: datum(r.datum) })).filter(r => r.d && r.d.getFullYear() === g);
    const V = l => C.vrijednost(l, c);
    const zal = D.stanje.map(o => ({ odjel: o.odjel, radiliste: o.radiliste, izvodjac: o.izvodjac, ...V([...CET, ...LIS].map(s => ({ sortiment: s, kolicina: Math.max(0, num((o.zaliha || {})[s])) }))) })).filter(x => x.m3 >= 0.5).sort((a, b) => b.km - a.km);
    const god = V(ot), mj = V(ot.filter(r => r.d.getMonth() === m)), zu = zal.reduce((a, x) => ({ km: a.km + x.km, bez: a.bez + x.bez, m3: a.m3 + x.m3 }), { km: 0, bez: 0, m3: 0 });
    const opis = x => `${f0(x.m3)} m³` + (x.bez >= 0.5 ? ` · <b class="an-c1">${f0(x.bez)} m³ bez cijene</b>` : '');
    const kup = new Map();
    ot.forEach(r => { const k = String(r.kupac || '').trim() || 'Nepoznato'; if (!kup.has(k)) kup.set(k, []); kup.get(k).push(r); });
    const kl = [...kup].map(([k, l]) => ({ k, ...V(l) })).filter(x => x.m3 >= 0.5).sort((a, b) => b.km - a.km);
    const sl = [...CET, ...LIS].map(s => ({ s, ...V(ot.filter(r => r.sortiment === s)) })).filter(x => x.m3 >= 0.5);
    const km = x => (x.km > 0 ? f0(x.km) : '—'), pros = x => (x.m3 - x.bez > 0 ? f1(x.km / (x.m3 - x.bez)) : '—');
    box.innerHTML = kpi([[`🚛 Otprema, ${MJ[m].toLowerCase()}`, `${f0(mj.km)} <small>KM</small>`, opis(mj), 'o'], [`🚛 Otprema, ${g}`, `${f0(god.km)} <small>KM</small>`, opis(god), 'o'], ['🌳 Zaliha na panju', `${f0(zu.km)} <small>KM</small>`, opis(zu), 's']])
      + (god.bez + zu.bez >= 0.5 ? '<div class="nv3-al a">Količine bez cijene nisu u zbiru, pa je stvarna vrijednost veća.</div>' : '')
      + `<div class="nv3-2">${kart('📅 Otprema po mjesecima', `${g}.`, tabela(['Mjesec', 'm³', 'KM'], MJ.slice(0, m + 1).map((x, i) => { const v = V(ot.filter(r => r.d.getMonth() === i)); return red([x, f0(v.m3), `<b>${km(v)}</b>`]); }), ['UKUPNO', f0(god.m3), f0(god.km)]))}
        ${kart('🪵 Otprema po sortimentima', `${g}.`, tabela(['Sortiment', 'm³', 'KM/m³', 'KM'], sl.map(x => red([esc(x.s), f0(x.m3), c[x.s] ? f1(c[x.s]) : '<span class="an-c1">nema</span>', `<b>${km(x)}</b>`])), ['UKUPNO', f0(god.m3), pros(god), f0(god.km)]))}</div>`
      + kart('🏢 Po kupcima', `${g}., ${kl.length} kupaca`, tabela(['Kupac', 'm³', 'Prosjek KM/m³', 'KM', 'Udio'], kl.map(x => red([esc(x.k), f0(x.m3), pros(x), `<b>${km(x)}</b>`, god.km ? f1(x.km / god.km * 100) + '%' : '—'])), ['UKUPNO', f0(god.m3), pros(god), f0(god.km), '']))
      + kart('🌳 Zaliha po odjelima', 'na panju', tabela(['Odjel', 'm³', 'KM'], zal.map((x, i) => red([`${esc(x.odjel)}<div class="od-meta">${esc(x.radiliste || '')}</div>`, f0(x.m3), `<b>${km(x)}</b>`], ` data-od="${i}" class="an-kl"`)), ['UKUPNO', f0(zu.m3), f0(zu.km)]));
    klikOdjel(box, zal);
  }

  const PRIKAZI = { prognoza: ['📈 Prognoza plana', crtajPrognozu], starost: ['🌳 Starost zalihe', crtajStarost], vrijednost: ['💰 Vrijednost', crtajVrijednost] };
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
