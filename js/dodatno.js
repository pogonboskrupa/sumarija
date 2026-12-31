// js/dodatno.js — "Dodatno" (meni iza imena, samo Tehnolog, otvara se šifrom).
// Izvod količina po filterima: ručno ili pitanjem. Pitanje server (apps-script/dodatno.gs)
// preko Geminija prevede u filter, a SVE količine se računaju ovdje iz primki i otprema.
(function (root) {
  'use strict';
  const TAB = 'dodatno';
  const CET = ['F/L Č', 'I Č', 'II Č', 'III Č', 'RD', 'CEL.DUGA', 'CEL.CIJEPANA', 'ŠKART'];
  const LIS = ['F/L L', 'I L', 'II L', 'III L', 'OGR.DUGI', 'OGR.CIJEPANI', 'GULE'];
  const NER_C = 'NERAZVRSTANO Č', NER_L = 'NERAZVRSTANO L';
  const RED_SORT = [...CET, NER_C, ...LIS, NER_L];
  const GRUPE = { 'TRUPCI Č': CET.slice(0, 5), 'ČETINARI': [...CET, NER_C], 'TRUPCI L': LIS.slice(0, 4), 'LIŠĆARI': [...LIS, NER_L] };
  const MJ = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Juni', 'Juli', 'August', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
  const DIM = {
    RADNIK: 'Radnik', KUPAC: 'Kupac', ODJEL: 'Odjel', RADILISTE: 'Radilište', IZVODJAC: 'Izvođač', POSLOVODJA: 'Poslovođa',
    SORTIMENT: 'Sortiment', DAN: 'Dan', MJESEC: 'Mjesec', GODINA: 'Godina',
  };
  // Filteri po imenu: ključ u filteru → polje zapisa, naziv, u kojoj vrsti važi
  const POLJA = {
    primaci: ['radnik', 'Primač', 'PRIJEM'], otpremaci: ['radnik', 'Otpremač', 'OTPREMA'], kupci: ['kupac', 'Kupac', 'OTPREMA'],
    odjeli: ['odjel', 'Odjel'], radilista: ['radiliste', 'Radilište'], izvodjaci: ['izvodjac', 'Izvođač'], poslovodje: ['poslovodja', 'Poslovođa'],
  };

  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const p2 = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const bos = s => { const [g, m, d] = s.split('-'); return `${d}.${m}.${g}.`; };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const cist = s => String(s || '').replace(/\s+/g, ' ').trim();

  // ---------- Račun (bez DOM-a, testovi: tests/dodatno.test.js) ----------
  /**
   * Zapisi sa servera su redovi tabele razbijeni po sortimentima, sa međuzbirovima na kraju grupe.
   * Međuzbirovi se izbacuju; ako je zbir grupe veći od upisanih sortimenata, razlika je "nerazvrstano".
   */
  function pripremi(redovi, vrsta) {
    const out = [];
    let kljuc = '', s = 0;
    (redovi || []).forEach(r => {
      const p = String(r.datum || '').split('.').map(Number), k = num(r.kolicina);
      if (!(p.length >= 3 && p[2]) || !k) return;
      const o = {
        d: `${p[2]}-${p2(p[1])}-${p2(p[0])}`, radnik: cist(vrsta === 'PRIJEM' ? r.primac : r.otpremac), kupac: cist(r.kupac), odjel: cist(r.odjel),
        radiliste: cist(r.radiliste), izvodjac: cist(r.izvodjac), poslovodja: cist(r.poslovodja), s: r.sortiment, k,
      };
      const kl = [o.d, o.radnik, o.kupac, o.odjel, o.izvodjac].join('|');
      if (kl !== kljuc) { kljuc = kl; s = 0; }
      if (RED_SORT.includes(o.s)) { s += k; out.push(o); return; }
      const zb = o.s === 'Σ ČETINARI' ? NER_C : o.s === 'LIŠĆARI' ? NER_L : null;
      if (!zb) return;
      if (k - s > 0.05) out.push({ ...o, s: zb, k: k - s });
      s = 0;
    });
    return out;
  }

  const sortimenti = l => new Set((l || []).flatMap(x => GRUPE[x] || [x]));
  const kljucDim = { RADNIK: r => r.radnik, KUPAC: r => r.kupac, ODJEL: r => r.odjel, RADILISTE: r => r.radiliste, IZVODJAC: r => r.izvodjac, POSLOVODJA: r => r.poslovodja,
    SORTIMENT: r => r.s, DAN: r => r.d, MJESEC: r => r.d.slice(0, 7), GODINA: r => r.d.slice(0, 4) };
  const naziv = (dim, k) => (dim === 'DAN' ? bos(k) : dim === 'MJESEC' ? `${MJ[+k.slice(5) - 1]} ${k.slice(0, 4)}.` : dim === 'GODINA' ? k + '.' : k || '(bez upisa)');

  function filtriraj(redovi, f, vrsta) {
    const s = sortimenti(f.sortimenti);
    const po = Object.keys(POLJA).filter(k => (f[k] || []).length && (!POLJA[k][2] || POLJA[k][2] === vrsta)).map(k => [POLJA[k][0], new Set(f[k].map(norm))]);
    return redovi.filter(r => r.d >= f.od && r.d <= f.do && (!s.size || s.has(r.s)) && po.every(([p, x]) => x.has(norm(r[p]))));
  }

  /** Tabela: { kolone:[k], redovi:[{k, v:{kolona:m³}, uk}], uk:{}, ukupno } */
  function tabela(redovi, dimR, dimK) {
    const R = new Map(), uk = {}, ime = new Map();
    // "ASIM" i "Asim " su isti: prvi zapis određuje prikaz
    const id = (dim, r) => { const v = kljucDim[dim](r), n = dim + norm(v); if (/DAN|MJESEC|GODINA|SORTIMENT/.test(dim)) return v; if (!ime.has(n)) ime.set(n, v); return ime.get(n); };
    let ukupno = 0;
    redovi.forEach(r => {
      const a = id(dimR, r), b = id(dimK, r);
      if (!R.has(a)) R.set(a, { k: a, v: {}, uk: 0 });
      const x = R.get(a);
      x.v[b] = (x.v[b] || 0) + r.k; x.uk += r.k; uk[b] = (uk[b] || 0) + r.k; ukupno += r.k;
    });
    const poredaj = (dim, zbir) => (dim === 'SORTIMENT' ? (a, b) => RED_SORT.indexOf(a) - RED_SORT.indexOf(b) : /DAN|MJESEC|GODINA/.test(dim) ? (a, b) => (a < b ? -1 : 1) : (a, b) => zbir(b) - zbir(a));
    return { kolone: Object.keys(uk).sort(poredaj(dimK, x => uk[x])), redovi: [...R.keys()].sort(poredaj(dimR, x => R.get(x).uk)).map(k => R.get(k)), uk, ukupno };
  }

  /** Ime iz pitanja → stvarna imena. Podnosi padeže ("Muje Mujića"); brojevi moraju biti tačni. */
  function nadji(upit, imena) {
    const q = norm(upit), qt = q.split(' ').filter(Boolean);
    if (!qt.length) return [];
    const isti = imena.filter(i => norm(i) === q || norm(i).split(' ').sort().join(' ') === qt.slice().sort().join(' '));
    if (isti.length) return isti;
    const slican = (a, b) => {
      if (a === b) return 2;
      if (/\d/.test(a + b)) return 0;
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      return i >= Math.max(Math.min(3, Math.min(a.length, b.length) - 1), Math.max(a.length, b.length) - 3, 2) ? 1 : 0;
    };
    const oc = imena.map(i => {
      const t = norm(i).split(' ');
      let z = 0;
      for (const x of qt) {
        let naj = 0, gdje = -1;
        t.forEach((y, n) => { const v = slican(x, y); if (v > naj) { naj = v; gdje = n; } });
        if (!naj) return [i, 0];
        z += naj; t.splice(gdje, 1);
      }
      return [i, z];
    }).filter(x => x[1]);
    const max = Math.max(0, ...oc.map(x => x[1]));
    return oc.filter(x => x[1] === max).map(x => x[0]);
  }

  const osnovni = danas => ({ vrsta: 'PRIJEM', od: danas.slice(0, 4) + '-01-01', do: danas, primaci: [], otpremaci: [], kupci: [], odjeli: [], radilista: [], izvodjaci: [], poslovodje: [], sortimenti: [], redovi: 'RADNIK', kolone: 'SORTIMENT' });

  /** Filter sa servera → provjeren filter + imena koja nisu jednoznačna. */
  function izPitanja(x, imena, danas) {
    const f = osnovni(danas), nejasno = [], dat = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !isNaN(new Date(v)) && new Date(v).toISOString().slice(0, 10) === v;
    if (['PRIJEM', 'OTPREMA', 'OBOJE'].includes(x.vrsta)) f.vrsta = x.vrsta;
    if (!dat(x.od) || !dat(x.do)) throw new Error('Period nije jasan. Napišite datume, npr. od 9.8. do 8.10.2026.');
    f.od = x.od < x.do ? x.od : x.do; f.do = x.od < x.do ? x.do : x.od;
    Object.keys(POLJA).forEach(k => (Array.isArray(x[k]) ? x[k] : []).forEach(u => {
      if (!cist(u)) return;
      const n = nadji(u, imena[k]);
      if (n.length === 1) { if (!f[k].includes(n[0])) f[k].push(n[0]); } else nejasno.push({ k, upit: cist(u), kandidati: n });
    }));
    // Primač se traži samo u prijemu, otpremač i kupac samo u otpremi
    const ima = k => (Array.isArray(x[k]) && x[k].some(cist));
    if (ima('primaci') && (ima('otpremaci') || ima('kupci'))) f.vrsta = 'OBOJE';
    else if (ima('primaci') && f.vrsta === 'OTPREMA') f.vrsta = 'PRIJEM';
    else if ((ima('otpremaci') || ima('kupci')) && f.vrsta === 'PRIJEM') f.vrsta = 'OTPREMA';
    f.sortimenti = (Array.isArray(x.sortimenti) ? x.sortimenti : []).filter(s => GRUPE[s] || RED_SORT.includes(s));
    if (DIM[x.redovi]) f.redovi = x.redovi;
    if (DIM[x.kolone]) f.kolone = x.kolone;
    uredi(f);
    return { f, nejasno };
  }
  function uredi(f) {
    if (f.vrsta === 'PRIJEM') { if (f.redovi === 'KUPAC') f.redovi = 'RADNIK'; if (f.kolone === 'KUPAC') f.kolone = 'SORTIMENT'; }
    if (f.redovi === f.kolone) f.kolone = f.redovi === 'SORTIMENT' ? 'RADNIK' : 'SORTIMENT';
  }

  root.DodatnoCalc = { pripremi, filtriraj, tabela, nadji, izPitanja, osnovni };
  if (typeof document === 'undefined') return;

  // ---------- Prikaz ----------
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? ''));
  const f2 = v => (v || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const danas = () => iso(new Date());
  const PRIMJERI = ['Količine po primačima u prošlom mjesecu', 'Otprema po kupcima tekuće godine, samo trupci', 'Prijem i otprema po mjesecima tekuće godine'];
  let sifra = null, ai = false, D = null, F = null, imena = {}, nejasno = [], poruka = null, napomena = '', pitanje = '', radi = false, sesija = 0;

  async function server(path, podaci) {
    let r;
    try {
      // POST: šifra i pitanje ne ostaju u adresi
      r = await (await fetch(`${API_URL}?path=${path}`, { method: 'POST', body: JSON.stringify({ username: currentUser.username, password: currentPassword, ...podaci }), signal: AbortSignal.timeout(60000) })).json();
    } catch (e) {
      throw new Error(e.name === 'TimeoutError' ? 'Server predugo ne odgovara, pokušajte ponovo.' : 'Nema veze sa serverom.');
    }
    if (!r.success) throw new Error(/Unknown POST path/.test(r.error) ? 'Server još nema ovu opciju (potreban je deploy novog Apps Scripta).' : r.error || 'Greška na serveru');
    return r;
  }

  const kutija = () => document.getElementById('dod-box');

  function crtajSifru(greska) {
    const b = kutija();
    b.innerHTML = `<form class="nv3-c dod-sifra"><h2>➕ Dodatno</h2><label><span>Šifra</span><input type="password" id="dod-sifra" inputmode="numeric" autocomplete="off" maxlength="20"></label>
      ${greska ? `<div class="nv3-al r" role="alert">${esc(greska)}</div>` : ''}<button type="submit" class="dod-gl">Otvori</button></form>`;
    const i = b.querySelector('#dod-sifra'), g = b.querySelector('button');
    b.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const s = i.value.trim(), ja = sesija;
      if (!s || g.disabled) return;
      g.disabled = true; g.textContent = 'Provjeravam…';
      try {
        const r = await server('dodatno-otkljucaj', { sifra: s });
        if (ja !== sesija) return;
        sifra = s; ai = !!r.ai;
        ucitaj();
      } catch (x) { if (ja === sesija) crtajSifru(x.message); }
    });
    i.focus();
  }

  async function ucitaj() {
    const b = kutija(), ja = sesija;
    if (!D) b.innerHTML = '<section class="nv3-c"><h2>➕ Dodatno</h2><p class="dod-n">Učitavam podatke…</p></section>';
    try {
      const [p, o] = await Promise.all([
        fetchWithCache(buildApiUrl('primke'), 'cache_primke_sjeca', false, 180000), fetchWithCache(buildApiUrl('otpreme'), 'cache_otpreme_tab', false, 180000)]);
      if (ja !== sesija) return;
      if (!p || !p.primke || !o || !o.otpreme) throw new Error((p && p.error) || (o && o.error) || 'Podaci nisu dostupni, provjerite vezu.');
      const prvi = !D;
      D = { PRIJEM: pripremi(p.primke, 'PRIJEM'), OTPREMA: pripremi(o.otpreme, 'OTPREMA') };
      Object.keys(POLJA).forEach(k => {
        const [polje, , v] = POLJA[k], m = new Map();
        (v ? D[v] : [...D.PRIJEM, ...D.OTPREMA]).forEach(r => { const n = norm(r[polje]); if (n && !m.has(n)) m.set(n, r[polje]); });
        imena[k] = [...m.values()].sort((a, c) => a.localeCompare(c, 'bs', { numeric: true }));
      });
      if (prvi) { F = F || osnovni(danas()); crtaj(); } else crtajRezultat();
    } catch (e) {
      console.error('[dodatno]', e);
      if (ja !== sesija || D) return;
      b.innerHTML = `<section class="nv3-c"><h2>Podaci se nisu učitali</h2><p class="dod-n">${esc(e.message)}</p><button type="button" class="dod-gl">Pokušaj ponovo</button></section>`;
      b.querySelector('button').addEventListener('click', ucitaj);
    }
  }

  const vrste = () => (F.vrsta === 'OBOJE' ? ['PRIJEM', 'OTPREMA'] : [F.vrsta]);
  const vazi = k => !POLJA[k][2] || vrste().includes(POLJA[k][2]);
  const izb = (id, natpis, opc, v) => `<label><span>${natpis}</span><select id="${id}">${opc.map(o => `<option value="${esc(o[0])}"${o[0] === v ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;

  function crtaj() {
    const b = kutija();
    const dod = (k, natpis, l) => izb('dod-' + k, natpis, [['', F[k].length ? 'Dodaj još…' : 'Svi'], ...l.filter(x => !F[k].includes(x)).map(x => [x, x])], '');
    const dims = Object.keys(DIM).filter(d => d !== 'KUPAC' || F.vrsta !== 'PRIJEM').map(d => [d, d === 'RADNIK' ? (F.vrsta === 'PRIJEM' ? 'Primač' : F.vrsta === 'OTPREMA' ? 'Otpremač' : 'Primač / otpremač') : DIM[d]]);
    const cip = [...Object.keys(POLJA).filter(vazi).map(k => [k, POLJA[k][1]]), ['sortimenti', 'Sortiment']].flatMap(([k, n]) => F[k].map(v => `<button type="button" class="dod-cip" data-k="${k}" data-v="${esc(v)}" title="Ukloni">${n}: <b>${esc(v)}</b> ✕</button>`)).join('');
    b.innerHTML = `<div class="dod-g">
      <section class="nv3-c"><h2>💬 Pitanje<small>${ai ? 'Gemini' : 'nije podešeno'}</small></h2>${ai ? `<form id="dod-forma"><textarea id="dod-pitanje" rows="2" maxlength="500" aria-label="Pitanje" placeholder="Npr. izvuci količine primača (ime) od 9.8. do 8.10. tekuće godine">${esc(pitanje)}</textarea>
          <button type="submit" class="dod-gl"${radi ? ' disabled' : ''}>${radi ? 'Tražim…' : 'Prikaži'}</button></form>
          <div class="dod-pr">${PRIMJERI.map(p => `<button type="button" data-pr="${esc(p)}">${esc(p)}</button>`).join('')}</div>
          <p class="dod-n">Googleu se šalje samo tekst pitanja, ne i podaci iz baze. Količine računa aplikacija.</p>`
        : '<p class="dod-n">Za pitanja slobodnim tekstom treba upisati Gemini ključ na serveru. Filteri ispod rade i bez njega.</p>'}
        ${poruka ? `<div class="nv3-al ${poruka[0]}" role="status">${esc(poruka[1])}</div>` : ''}<div id="dod-nejasno"></div></section>
      <section class="nv3-c"><h2>🔎 Filteri<small><button type="button" class="dod-ob" id="dod-ponisti">Poništi</button></small></h2>
        <div class="dod-f">${izb('dod-vrsta', 'Šta', [['PRIJEM', 'Prijem (primači)'], ['OTPREMA', 'Otprema (otpremači)'], ['OBOJE', 'Prijem i otprema']], F.vrsta)}
          <label><span>Od</span><input type="date" id="dod-od" value="${F.od}"></label><label><span>Do</span><input type="date" id="dod-do" value="${F.do}"></label>
          ${Object.keys(POLJA).filter(vazi).map(k => dod(k, POLJA[k][1], imena[k])).join('')}${dod('sortimenti', 'Sortiment', [...Object.keys(GRUPE), ...CET, ...LIS])}
          ${izb('dod-redovi', 'Redovi tabele', dims, F.redovi)}${izb('dod-kolone', 'Kolone tabele', dims.filter(d => d[0] !== 'DAN'), F.kolone)}</div>
        <div class="dod-pr">${[['mj', 'Ovaj mjesec'], ['pmj', 'Prošli mjesec'], ['god', 'Ova godina'], ['sve', 'Svi podaci']].map(x => `<button type="button" data-per="${x[0]}">${x[1]}</button>`).join('')}</div>
        ${cip ? `<div class="dod-pr">${cip}</div>` : ''}</section>
      <div id="dod-rez" class="dod-g"></div></div>`;
    const na = (s, ev, fn) => b.querySelectorAll(s).forEach(e => e.addEventListener(ev, x => fn(e, x)));
    const novo = fok => { poruka = null; uredi(F); nejasno = nejasno.filter(x => vazi(x.k)); crtaj(); const e = fok && b.querySelector(fok); if (e) e.focus({ preventScroll: true }); };
    na('#dod-forma', 'submit', (e, x) => { x.preventDefault(); pitaj(b.querySelector('#dod-pitanje').value); });
    na('#dod-pitanje', 'input', e => { pitanje = e.value; });
    na('#dod-pitanje', 'keydown', (e, x) => { if (x.key === 'Enter' && !x.shiftKey) { x.preventDefault(); pitaj(e.value); } });
    na('[data-pr]', 'click', e => pitaj(e.dataset.pr));
    na('#dod-ponisti', 'click', () => { F = osnovni(danas()); nejasno = []; napomena = ''; novo(); });
    na('#dod-vrsta', 'change', e => { F.vrsta = e.value; novo('#dod-vrsta'); });
    // Datum se kuca cifru po cifru: računa se tek kad je cijel, a forma se ne crta ponovo
    ['od', 'do'].forEach(k => na('#dod-' + k, 'change', e => { if (/^20\d\d-/.test(e.value)) { F[k] = e.value; crtajRezultat(); } }));
    [...Object.keys(POLJA), 'sortimenti'].forEach(k => na('#dod-' + k, 'change', e => { if (e.value) { F[k] = [...F[k], e.value]; nejasno = nejasno.filter(x => x.k !== k); novo('#dod-' + k); } }));
    ['redovi', 'kolone'].forEach(k => na('#dod-' + k, 'change', e => {
      const drugi = k === 'redovi' ? 'kolone' : 'redovi', staro = F[k];
      F[k] = e.value;
      if (F[drugi] === e.value) F[drugi] = staro === 'DAN' && drugi === 'kolone' ? 'SORTIMENT' : staro;
      novo('#dod-' + k);
    }));
    na('.dod-cip', 'click', e => { F[e.dataset.k] = F[e.dataset.k].filter(v => v !== e.dataset.v); novo(); });
    na('[data-per]', 'click', e => {
      const n = new Date(), p = e.dataset.per, sve = [...D.PRIJEM, ...D.OTPREMA].reduce((a, r) => (r.d < a ? r.d : a), danas());
      F.od = p === 'mj' ? iso(new Date(n.getFullYear(), n.getMonth(), 1)) : p === 'pmj' ? iso(new Date(n.getFullYear(), n.getMonth() - 1, 1)) : p === 'god' ? n.getFullYear() + '-01-01' : sve;
      F.do = p === 'pmj' ? iso(new Date(n.getFullYear(), n.getMonth(), 0)) : danas();
      novo();
    });
    crtajNejasno();
    crtajRezultat();
  }

  function crtajNejasno() {
    const e = document.getElementById('dod-nejasno');
    e.innerHTML = nejasno.map((x, i) => `<div class="dod-nj"><b>${x.kandidati.length ? `${POLJA[x.k][1]} „${esc(x.upit)}“: na koga ili šta mislite?` : `${POLJA[x.k][1]} „${esc(x.upit)}“ ne postoji u podacima.`}</b>
      <div class="dod-pr">${x.kandidati.slice(0, 12).map((n, j) => `<button type="button" data-i="${i}" data-j="${j}">${esc(n)}</button>`).join('')}${x.kandidati.length > 1 ? `<button type="button" data-i="${i}" data-j="svi">Svi navedeni (${x.kandidati.length})</button>` : ''}<button type="button" data-i="${i}" data-j="bez">Traži bez toga</button></div>
      ${x.kandidati.length ? '' : '<p class="dod-n">Izaberite ga u filterima ispod ili ispravite pitanje.</p>'}</div>`).join('');
    e.querySelectorAll('[data-j]').forEach(g => g.addEventListener('click', () => {
      const x = nejasno[+g.dataset.i];
      F[x.k] = [...new Set([...F[x.k], ...(g.dataset.j === 'bez' ? [] : g.dataset.j === 'svi' ? x.kandidati : [x.kandidati[+g.dataset.j]])])];
      nejasno = nejasno.filter(y => y !== x);
      crtaj();
      doRezultata();
    }));
  }

  const opis = () => {
    const dio = [...Object.keys(POLJA).filter(k => vazi(k) && F[k].length).map(k => `${POLJA[k][1].toLowerCase()}: ${F[k].join(', ')}`), ...(F.sortimenti.length ? ['sortiment: ' + F.sortimenti.join(', ')] : [])];
    return `${{ PRIJEM: 'Prijem', OTPREMA: 'Otprema', OBOJE: 'Prijem i otprema' }[F.vrsta]}, od ${bos(F.od)} do ${bos(F.do)}${dio.length ? ' · ' + dio.join(' · ') : ''}`;
  };

  function crtajRezultat() {
    const e = document.getElementById('dod-rez');
    if (!e || !D) return;
    // Dok ime nije razjašnjeno, tabela bi pokazala količine za pogrešan izbor
    if (nejasno.length) { e.innerHTML = ''; return; }
    if (F.od > F.do) { e.innerHTML = '<section class="nv3-c"><p class="dod-n">Datum „Od“ je poslije datuma „Do“.</p></section>'; return; }
    const T = vrste().map(v => ({ v, t: tabela(filtriraj(D[v], F, v), F.redovi, F.kolone) }));
    const gl = (v, dim = F.redovi) => (dim === 'RADNIK' ? (v === 'PRIJEM' ? 'Primač' : 'Otpremač') : DIM[dim]);
    const tel = window.innerWidth <= 700;
    e.innerHTML = `<div class="dod-opis"><div><b>${esc(opis())}</b>${napomena ? `<p class="dod-n">${esc(napomena)}</p>` : ''}</div><button type="button" class="dod-ob" id="dod-xls"${T.some(x => x.t.redovi.length) ? '' : ' disabled'}>📥 Excel</button></div>` + T.map(({ v, t }) => {
      const n = v === 'PRIJEM' ? '🪓 Prijem' : '🚛 Otprema';
      if (!t.redovi.length) {
        const d = D[v].map(r => r.d).sort();
        return `<section class="nv3-c"><h2>${n}</h2><p class="dod-n">Nema količina za ovaj izbor.${d.length ? ` Podaci postoje od ${bos(d[0])} do ${bos(d[d.length - 1])}` : ''}</p></section>`;
      }
      // Telefon: jedan-dva reda sa mnogo kolona se okreću uspravno, a UKUPNO stoji odmah uz naziv
      const okreni = tel && t.redovi.length <= 2 && t.kolone.length > 2;
      const x = okreni ? tabela(filtriraj(D[v], F, v), F.kolone, F.redovi) : t, dR = okreni ? F.kolone : F.redovi, dK = okreni ? F.redovi : F.kolone;
      const kol = okreni && x.kolone.length === 1 ? [] : x.kolone;
      const red = (oz, prvo, sred, uk) => { const u = `<${oz} class="num">${uk}</${oz}>`; return `<${oz} class="ot-first">${prvo}</${oz}>${tel ? u + sred : sred + u}`; };
      return `<section class="nv3-c"><h2>${n}: ${f2(t.ukupno)} m³<small>redova: ${t.redovi.length}</small></h2><div class="dod-t"><table class="ot-table"><thead><tr>${red('th', gl(v, dR), kol.map(k => `<th class="num">${esc(naziv(dK, k))}</th>`).join(''), kol.length ? 'UKUPNO' : esc(naziv(dK, x.kolone[0])))}</tr></thead>
        <tbody>${x.redovi.map(r => `<tr>${red('td', esc(naziv(dR, r.k)), kol.map(k => `<td class="num">${r.v[k] ? f2(r.v[k]) : '-'}</td>`).join(''), `<b>${f2(r.uk)}</b>`)}</tr>`).join('')}</tbody>
        <tfoot><tr class="sum-row">${red('td', 'UKUPNO', kol.map(k => `<td class="num">${f2(x.uk[k])}</td>`).join(''), f2(x.ukupno))}</tr></tfoot></table></div></section>`;
    }).join('') + '<p class="dod-n">Prijem je po klasi kako je prvobitno primljeno, bez preklasiranja.</p>';
    e.querySelector('#dod-xls').addEventListener('click', () => excel(T, gl));
  }

  function excel(T, gl) {
    if (typeof XLSX === 'undefined') { showError('Excel', 'Excel biblioteka nije učitana. Provjerite internet i osvježite stranicu.'); return; }
    const wb = XLSX.utils.book_new(), r2 = v => Math.round((v || 0) * 100) / 100;
    T.filter(x => x.t.redovi.length).forEach(({ v, t }) => {
      const ws = XLSX.utils.aoa_to_sheet([[opis()], [], [gl(v), ...t.kolone.map(k => naziv(F.kolone, k)), 'UKUPNO'],
        ...t.redovi.map(r => [naziv(F.redovi, r.k), ...t.kolone.map(k => (r.v[k] ? r2(r.v[k]) : null)), r2(r.uk)]), ['UKUPNO', ...t.kolone.map(k => r2(t.uk[k])), r2(t.ukupno)]]);
      ws['!cols'] = [{ wch: 28 }, ...t.kolone.map(() => ({ wch: 14 })), { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, ws, v === 'PRIJEM' ? 'Prijem' : 'Otprema');
    });
    XLSX.writeFile(wb, `Izvod_${F.od}_${F.do}.xlsx`);
  }

  async function pitaj(t) {
    pitanje = cist(t);
    if (!pitanje || radi) return;
    const ja = sesija;
    radi = true; poruka = null; napomena = ''; nejasno = [];
    crtaj();
    try {
      const x = (await server('dodatno-pitanje', { sifra, pitanje, danas: danas() })).filter || {};
      if (ja !== sesija) return;
      if (!x.razumijem) poruka = ['a', 'Na ovo ne mogu odgovoriti. ' + (cist(x.napomena) || 'Pitajte za količine prijema ili otpreme.')];
      else {
        const r = izPitanja(x, imena, danas());
        F = r.f; nejasno = r.nejasno;
        napomena = cist(x.napomena);
      }
    } catch (e) {
      if (ja !== sesija) return;
      poruka = ['r', e.message];
    }
    radi = false;
    crtaj();
    if (!poruka) doRezultata();
  }
  // Na telefonu je tabela ispod filtera
  function doRezultata() {
    const e = document.getElementById(nejasno.length ? 'dod-nejasno' : 'dod-rez');
    if (e) e.scrollIntoView({ block: nejasno.length ? 'center' : 'start' });
  }

  root.loadDodatno = function () {
    if (!root.jeTehnolog || !root.jeTehnolog() || !isActiveTab(TAB)) return;
    document.getElementById('loading-screen').classList.add('hidden');
    showTabContent(TAB + '-content');
    if (!sifra) { if (!kutija().children.length) crtajSifru(); } else ucitaj();
  };
  root.otvoriDodatno = function () { closeUserMenu(); switchTab(TAB); };
  // Nova prijava: ponovo traži šifru i ne ostavlja podatke prethodnog korisnika
  root.dodatnoReset = function () {
    sesija++; sifra = null; ai = false; D = null; F = null; nejasno = []; poruka = null; napomena = ''; pitanje = ''; radi = false;
    if (kutija()) kutija().innerHTML = '';
    const m = document.getElementById('dodatno-menu-item');
    if (m) m.style.display = root.jeTehnolog && root.jeTehnolog() ? '' : 'none';
  };
})(typeof window !== 'undefined' ? window : globalThis);
