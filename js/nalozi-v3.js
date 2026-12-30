// js/nalozi-v3.js — redizajn naloga poslovođa, primač i otpremač.
//  1) telefon: stvarna širina ekrana (ne umanjenih 1280px), meni na dnu, "Više"
//  2) grupisani tabovi sa podtabovima (Odjeli, Izvještaji)
//  3) početne stranice sa karticama
//  4) široke tabele na telefonu kao kartice
// "Desktop prikaz" u meniju isključuje sve ovo (stari raspored). Ostale uloge se ne diraju.
(function () {
  'use strict';

  const RADNIK = {
    glavni: ['@pocetna', 'izvjestaji-@', '@-odjeli', '@-mapa', '@-godisnji', 'sihtarica-@', 'kubikator'],
    telefon: ['@pocetna', 'izvjestaji-@', '@-odjeli', '@-mapa', '@-godisnji'],
  };
  const NAZIVI = {
    'primac-personal': ['🏠', 'Početna'], 'otpremac-personal': ['🏠', 'Početna'], 'poslovodja-pocetna': ['🏠', 'Početna'],
    'izvjestaji-primac': ['📋', 'Izvještaji'], 'izvjestaji-otpremac': ['📋', 'Izvještaji'],
    'primac-odjeli': ['🏭', 'Odjeli'], 'otpremac-odjeli': ['🏭', 'Odjeli'],
    'primac-godisnji': ['📅', 'Godišnji'], 'otpremac-godisnji': ['📅', 'Godišnji'],
    'poslovodja-sjeca': ['🪓', 'Sječa'], 'poslovodja-otprema': ['🚛', 'Otprema'],
    'poslovodja-aktivni': ['🪓', 'Aktivni'], 'poslovodja-izvjestaj-odjeli': ['📋', 'Po odjelima'],
    'poslovodja-stanje': ['📦', 'Stanje zaliha'], 'poslovodja-pregled': ['📑', 'Pregled'],
    'izvjestaji': ['📋', 'Izvještaji'], 'poslovodja-mjesecni': ['📆', 'Mjesečni'],
  };
  const GRUPE = {
    'g-odjeli': { ico: '🏭', naziv: 'Odjeli', tabovi: ['poslovodja-aktivni', 'poslovodja-izvjestaj-odjeli', 'poslovodja-stanje', 'poslovodja-pregled'] },
    'g-izvjestaji': { ico: '📋', naziv: 'Izvještaji', tabovi: ['izvjestaji', 'poslovodja-mjesecni'] },
  };
  const POSLOVODJA = {
    glavni: ['poslovodja-pocetna', 'poslovodja-sjeca', 'poslovodja-otprema', 'g-odjeli', 'g-izvjestaji', 'poslovodja-preklasiranje', 'poslovodja-mapa'],
    telefon: ['poslovodja-pocetna', 'poslovodja-sjeca', 'poslovodja-otprema', 'g-odjeli', 'g-izvjestaji'],
  };
  const MJ = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Juni', 'Juli', 'August', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
  const MJ_GEN = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'];
  const MJ_LOK = ['januaru', 'februaru', 'martu', 'aprilu', 'maju', 'junu', 'julu', 'augustu', 'septembru', 'oktobru', 'novembru', 'decembru'];
  const DANI = ['NED', 'PON', 'UTO', 'SRI', 'ČET', 'PET', 'SUB'];
  const DANI_P = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];

  let uloga = null, tabovi = [];

  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? ''));
  const f1 = v => (v || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const f0 = v => Math.round(v || 0).toLocaleString('de-DE');
  const p2 = n => String(n).padStart(2, '0');
  const kljuc = d => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
  const datum = s => { const p = String(s || '').trim().split('.').map(Number); return p.length >= 3 && p[2] ? new Date(p[2], p[1] - 1, p[0]) : null; };
  const norm = s => String(s || '').toUpperCase().trim();
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const dana = d => { const n = new Date(); return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - d) / 864e5); };

  // ---------- Kada je redizajn uključen ----------
  function ulogaKorisnika() {
    let t = '';
    try { t = currentUser ? String(currentUser.type || '').trim().toLowerCase() : ''; } catch (_) { /* prije app.js */ }
    return t === 'poslovođa' ? 'poslovodja' : (['primac', 'otpremac', 'poslovodja'].includes(t) ? t : null);
  }
  const ukljuceno = () => !!uloga && !document.body.classList.contains('force-desktop-view');
  // Telefon/tablet: koristi setAppViewport() u index.html
  window.nv3Mobilni = () => {
    const w = (window.screen && window.screen.width) || window.innerWidth;
    return !!ulogaKorisnika() && !document.body.classList.contains('force-desktop-view') && w < 1024;
  };
  const mobilno = () => ukljuceno() && (window.nv3Mobilni() || window.innerWidth <= 700);

  // ---------- Navigacija ----------
  const razvij = l => l.map(x => x.replace('@pocetna', uloga + '-personal').replace('@', uloga));
  const raspored = () => (uloga === 'poslovodja' ? POSLOVODJA : { glavni: razvij(RADNIK.glavni), telefon: razvij(RADNIK.telefon) });
  const postoji = id => (GRUPE[id] ? GRUPE[id].tabovi.some(t => tabovi.some(x => x.id === t)) : tabovi.some(x => x.id === id));
  const grupaOd = tab => Object.keys(GRUPE).find(g => GRUPE[g].tabovi.includes(tab)) || null;
  function izgled(id) {
    if (GRUPE[id]) return [GRUPE[id].ico, GRUPE[id].naziv];
    const t = tabovi.find(x => x.id === id);
    return NAZIVI[id] || (t ? [t.icon, t.label] : ['•', id]);
  }
  function ostali(vidljivi) {
    const pokriveni = vidljivi.flatMap(id => (GRUPE[id] ? GRUPE[id].tabovi : [id]));
    return tabovi.filter(t => !pokriveni.includes(t.id));
  }

  function otvoriStavku(id) {
    zatvoriVise();
    if (id === 'vise') return otvoriVise();
    if (GRUPE[id]) {
      const g = GRUPE[id].tabovi.filter(postoji);
      if (g.includes(window.currentTab)) return undefined;
      return switchTab(g.includes(GRUPE[id].zadnji) ? GRUPE[id].zadnji : g[0]);
    }
    return switchTab(id);
  }

  function crtajNavigaciju() {
    document.body.classList.toggle('nv3', ukljuceno());
    document.body.classList.toggle('nv3-mob', mobilno());
    let nav = document.getElementById('nv3-nav');
    if (!uloga) { if (nav) nav.remove(); const p = document.getElementById('nv3-pod'); if (p) p.remove(); return; }
    const r = raspored();
    const dugme = (id, telefon) => {
      const [i, n] = id === 'vise' ? ['☰', 'Više'] : izgled(id);
      return telefon
        ? `<button type="button" data-nv3="${id}"><span>${i}</span>${esc(n)}</button>`
        : `<button type="button" class="tab" data-nv3="${id}">${i} ${esc(n)}${id === 'vise' ? ' ▾' : ''}</button>`;
    };
    const gore = document.getElementById('tabs-menu-mobile');
    if (gore) {
      const l = r.glavni.filter(postoji);
      if (ostali(l).length) l.push('vise');
      gore.innerHTML = l.map(id => dugme(id, false)).join('');
    }
    if (!nav) {
      nav = document.createElement('nav');
      nav.id = 'nv3-nav';
      nav.setAttribute('aria-label', 'Glavni meni');
      document.getElementById('app-screen').appendChild(nav);
    }
    const d = r.telefon.filter(postoji).concat('vise');
    nav.style.setProperty('--n', d.length);
    nav.innerHTML = d.map(id => dugme(id, true)).join('');
    if (!document.getElementById('nv3-pod')) {
      const pod = document.createElement('div');
      pod.id = 'nv3-pod';
      const c = document.querySelector('.tabs-container.mobile-only');
      if (c) c.after(pod);
    }
    oznaci(window.currentTab);
  }

  function oznaci(tab) {
    if (!uloga) return;
    const g = grupaOd(tab);
    if (g) GRUPE[g].zadnji = tab;
    const oznaciU = (el, vidljivi) => {
      if (!el) return;
      const pogodak = vidljivi.includes(tab) ? tab : (g && vidljivi.includes(g) ? g : 'vise');
      el.querySelectorAll('[data-nv3]').forEach(b => {
        const on = b.dataset.nv3 === pogodak;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    };
    const r = raspored();
    oznaciU(document.getElementById('tabs-menu-mobile'), r.glavni);
    oznaciU(document.getElementById('nv3-nav'), r.telefon);
    const pod = document.getElementById('nv3-pod');
    if (pod) {
      const l = g ? GRUPE[g].tabovi.filter(postoji) : [];
      pod.innerHTML = l.length > 1
        ? l.map(id => `<button type="button" data-nv3="${id}" class="${id === tab ? 'active' : ''}">${izgled(id).map(esc).join(' ')}</button>`).join('') : '';
      const a = pod.querySelector('.active');
      if (a && pod.scrollWidth > pod.clientWidth) pod.scrollLeft = a.offsetLeft - 12;
    }
  }

  function zatvoriVise() { const v = document.getElementById('nv3-vise'); if (v) v.remove(); }
  function otvoriVise() {
    const mob = mobilno(), r = raspored();
    const stavke = ostali((mob ? r.telefon : r.glavni).filter(postoji)).map(t => ({ i: t.icon, n: t.label, f: () => switchTab(t.id) }));
    if (mob) {
      const tema = document.documentElement.getAttribute('data-tema') === 'zeleni' ? 'svijetla' : 'zeleni';
      stavke.push({ i: '📦', n: 'Arhiva godina', f: () => otvoriArhivuGodina() },
        { i: tema === 'zeleni' ? '🌿' : '☀️', n: tema === 'zeleni' ? 'Zeleni izgled' : 'Svijetli izgled', f: () => postaviTemu(tema) });
      if (!window.ARHIVA_GODINA) stavke.push({ i: '🔄', n: 'Ažuriraj podatke', f: () => clearAllCache() });
      stavke.push({ i: '🖥️', n: 'Desktop prikaz', f: () => toggleDesktopView() }, { i: '🚪', n: 'Odjavi se', f: () => logout() });
    }
    const v = document.createElement('div');
    v.id = 'nv3-vise';
    v.innerHTML = `<div class="nv3-list" role="menu">${mob ? '<div class="nv3-vh"><b>Više</b><button type="button" data-x aria-label="Zatvori">✕</button></div>' : ''}
      <div class="nv3-vg">${stavke.map((s, i) => `<button type="button" role="menuitem" data-i="${i}"><span>${s.i}</span>${esc(s.n)}</button>`).join('')}</div></div>`;
    v.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b || e.target === v || e.target.closest('[data-x]')) zatvoriVise();
      if (b) stavke[+b.dataset.i].f();
    });
    document.body.appendChild(v);
    if (!mob) {
      const b = document.querySelector('#tabs-menu-mobile [data-nv3="vise"]'), l = v.querySelector('.nv3-list');
      const k = b.getBoundingClientRect();
      l.style.top = k.bottom + 6 + 'px';
      l.style.left = Math.max(8, Math.min(k.left, window.innerWidth - l.offsetWidth - 8)) + 'px';
    }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') zatvoriVise(); });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-nv3]');
    if (b) otvoriStavku(b.dataset.nv3);
  });

  // Poziva showApp() (js/auth.js) poslije crtanja starih tabova
  window.nv3Postavi = function (konfiguracija) {
    uloga = ulogaKorisnika();
    tabovi = konfiguracija || [];
    document.querySelectorAll('.nv3-poc').forEach(b => { b.innerHTML = ''; }); // bez podataka prethodnog korisnika
    zatvoriVise();
    crtajNavigaciju();
    tabele();
  };

  function osvjeziRaspored() {
    if (!uloga) return;
    crtajNavigaciju();
    tabele();
  }
  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(osvjeziRaspored, 150); });

  function omotaj(ime, posao) {
    const orig = window[ime];
    if (typeof orig !== 'function') return;
    window[ime] = function () { return posao(orig, this, arguments); };
  }
  omotaj('switchTab', (o, t, a) => {
    const isti = window.currentTab === a[0];
    const r = o.apply(t, a);
    if (uloga) { oznaci(a[0]); if (!isti && mobilno()) window.scrollTo(0, 0); }
    return r;
  });
  ['toggleDesktopView', 'toggleAndroidView'].forEach(ime => omotaj(ime, (o, t, a) => {
    const r = o.apply(t, a);
    if (uloga) { if (typeof setAppViewport === 'function') setAppViewport(); osvjeziRaspored(); }
    return r;
  }));

  // ---------- Zajednički dijelovi početnih ----------
  // Današnji unosi stižu tek idući radni dan; u arhivi je "danas" 31.12. i ulazi u prikaz
  const zadnjiDan = () => { const d = new Date(); d.setHours(0, 0, 0, 0); if (!window.ARHIVA_GODINA) d.setDate(d.getDate() - 1); return d; };
  function petDana(mape) {
    const out = [], c = zadnjiDan();
    for (let i = 0; out.length < 5 && i < 21; i++) {
      const k = kljuc(c), wd = c.getDay();
      if ((wd >= 1 && wd <= 5) || mape.some(m => m.get(k))) out.push({ d: new Date(c), v: mape.map(m => m.get(k) || 0) });
      c.setDate(c.getDate() - 1);
    }
    return out.reverse();
  }
  const daniHtml = (dd, opis, f) => `<div class="nv3-dani">${dd.map(x => `<div class="nv3-dan"><div class="w">${DANI[x.d.getDay()]}<i>${p2(x.d.getDate())}.${p2(x.d.getMonth() + 1)}.</i></div>${
    x.v.map((v, i) => `<div class="${opis[i][1]}"><small>${opis[i][0]}</small><b>${f(v)}</b></div>`).join('<div class="ln"></div>')}</div>`).join('')}</div>`;
  const kartica = (naslov, desno, tijelo, cls) => `<section class="nv3-c ${cls || ''}"><h2>${naslov}<small>${desno || ''}</small></h2>${tijelo}</section>`;
  const brojke = l => `<div class="nv3-k" style="--n:${l.length}">${l.map(x => `<div class="nv3-c"><div class="t">${x[0]}</div><div class="v ${x[2] || ''}">${x[1]}${x[3] === '' ? '' : ' <small>m³</small>'}</div></div>`).join('')}</div>`;
  const red = (naziv, opis, vrijednost, pct, boja, i) => `<div class="nv3-r"${i != null ? ` data-red="${i}" role="button" tabindex="0"` : ''}><div class="m">${esc(naziv)}${opis ? `<i>${esc(opis)}</i>` : ''}</div>
    <div class="nv3-bar"><i style="width:${Math.max(0, Math.min(100, pct || 0)).toFixed(0)}%;background:${boja || 'var(--nz)'}"></i></div><b>${vrijednost}</b></div>`;
  const prazno = t => `<p class="nv3-pr">${t}</p>`;
  const datumRed = desno => { const n = new Date(); return `<div class="nv3-dt"><span>${DANI_P[n.getDay()]}, ${n.getDate()}. ${MJ[n.getMonth()].toLowerCase()} ${n.getFullYear()}</span><span>${desno || ''}</span></div>`; };
  function zbir(lista, polje, vrijednost) {
    const m = new Map();
    lista.forEach(x => { const k = String(x[polje] || '').trim(); m.set(k, (m.get(k) || 0) + vrijednost(x)); });
    return m;
  }

  // ---------- Početna: primač i otpremač ----------
  function crtajRadnika(kind, unosi) {
    const box = document.getElementById(`nv3-${kind}`);
    if (!box) return;
    const P = kind === 'primac', n = new Date(), g = n.getFullYear(), m = n.getMonth();
    const l = unosi.map(u => ({ ...u, d: datum(u.datum), k: num(u.ukupno) })).filter(u => u.d);
    const mj = l.filter(u => u.d.getFullYear() === g && u.d.getMonth() === m);
    const suma = a => a.reduce((s, u) => s + u.k, 0);
    const uk = suma(mj), radnih = new Set(mj.filter(u => u.k > 0).map(u => u.datum)).size;

    // Poređenje sa prošlim mjesecom do istog dana (zadnji dan za koji su unosi mogli stići)
    const zd = zadnjiDan(), pm = new Date(g, m - 1, 1);
    let porede = '';
    if (zd.getMonth() === m) {
      const doDana = Math.min(zd.getDate(), new Date(g, m, 0).getDate());
      const prosli = suma(l.filter(u => u.d.getFullYear() === pm.getFullYear() && u.d.getMonth() === pm.getMonth() && u.d.getDate() <= zd.getDate()));
      const sad = suma(mj.filter(u => u.d <= zd)), raz = sad - prosli;
      if (prosli > 0 || sad > 0) {
        porede = Math.abs(raz) < 0.05 ? `isto kao do ${doDana}. ${MJ_GEN[pm.getMonth()]}`
          : `${raz > 0 ? '▲' : '▼'} ${f1(Math.abs(raz))} m³ ${raz > 0 ? 'više' : 'manje'} nego do ${doDana}. ${MJ_GEN[pm.getMonth()]}`;
      }
    }
    const boja = P ? 'var(--nz)' : 'var(--np)';
    const dd = petDana([zbir(l, 'datum', u => u.k)]);
    const lista = (polje, opis) => [...zbir(mj, polje, u => u.k)].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])
      .map(([naz, v]) => ({ naz: naz || 'Nepoznato', v, opis: opis(mj.filter(u => String(u[polje] || '').trim() === naz)) }));
    const redovi = (a, max) => {
      if (!a.length) return prazno('Još nema unosa ovaj mjesec');
      const vid = a.slice(0, max), ost = a.slice(max);
      return vid.map(x => red(x.naz, x.opis, f1(x.v), x.v / uk * 100, boja)).join('')
        + (ost.length ? red(`Ostali (${ost.length})`, '', f1(ost.reduce((s, x) => s + x.v, 0)), ost.reduce((s, x) => s + x.v, 0) / uk * 100, boja) : '');
    };
    const unosa = a => `${a.length} ${a.length % 10 === 1 && a.length % 100 !== 11 ? 'unos' : 'unosa'}`;
    const glavna = P ? kartica('🏭 Po odjelima', MJ[m].toLowerCase(), redovi(lista('odjel', a => (a[0] || {}).radiliste || ''), 5))
      : kartica('🏢 Kupci', MJ[m].toLowerCase(), redovi(lista('kupac', unosa), 5));
    const cet = mj.reduce((s, u) => s + num((u.sortimenti || {})['Σ ČETINARI']), 0), lis = mj.reduce((s, u) => s + num((u.sortimenti || {})['LIŠĆARI']), 0);
    const vrsta = kartica('🪵 Vrsta drveta', MJ[m].toLowerCase(), uk > 0
      ? red('Četinari', '', f1(cet), cet / uk * 100, 'var(--nz)') + red('Lišćari', '', f1(lis), lis / uk * 100, 'var(--nl)') : prazno('Još nema unosa ovaj mjesec'));

    box.innerHTML = datumRed(window.ARHIVA_GODINA ? `Arhiva ${window.ARHIVA_GODINA}` : '') +
      `<div class="nv3-vrh"><div class="nv3-big ${P ? '' : 'o'}"><div class="t">${P ? 'PRIMLJENO' : 'OTPREMLJENO'} U ${MJ_LOK[m].toUpperCase()}</div>
        <div class="v">${f1(uk)} <small>m³</small></div><div class="s">${porede || '&nbsp;'}</div></div>
        ${brojke([['Radnih dana', String(radnih), '', ''], ['Prosjek/dan', f1(radnih ? uk / radnih : 0)], [String(g), f0(suma(l.filter(u => u.d.getFullYear() === g)))]])}</div>
      ${kartica('📅 Zadnjih 5 radnih dana', f1(dd.reduce((s, x) => s + x.v[0], 0)) + ' m³', daniHtml(dd, [P ? ['PRIMLJENO', 's'] : ['OTPREMA', 'o']], f1))}
      <div class="nv3-2">${glavna}${vrsta}</div>`;
  }

  async function pocetnaRadnika(kind) {
    const c = document.getElementById(`${kind}-personal-content`);
    const sek = c && c.querySelector('.section');
    if (!sek) return;
    if (!document.getElementById(`nv3-${kind}`)) {
      const b = document.createElement('div');
      b.id = `nv3-${kind}`;
      b.className = 'nv3-poc';
      sek.before(b);
    }
    // Početna uvijek prikazuje tekuću godinu, bez obzira na godinu izabranu u detaljima
    const g = new Date().getFullYear();
    const uzmi = async y => { const d = await fetchWithCache(buildApiUrl(`${kind}-detail`, { year: y }), `cache_${kind}_detail_${y}`); return d && Array.isArray(d.unosi) ? d.unosi : []; };
    const ove = await uzmi(g);
    crtajRadnika(kind, ove);
    // U januaru poređenje i "zadnjih 5 dana" trebaju i decembar prošle godine
    if (new Date().getMonth() === 0 && !window.ARHIVA_GODINA) {
      try { crtajRadnika(kind, ove.concat(await uzmi(g - 1))); } catch (e) { console.warn('[nalozi-v3] prošla godina:', e); }
    }
  }
  [['primac', 'loadPrimacPersonal'], ['otpremac', 'loadOtpremacPersonal']].forEach(([kind, ime]) => omotaj(ime, async (o, t, a) => {
    const r = await o.apply(t, a);
    if (uloga === kind) await pocetnaRadnika(kind).catch(e => console.warn('[nalozi-v3]', e));
    return r;
  }));

  // ---------- Početna: poslovođa ----------
  const M3 = new Set(['Σ ČETINARI', 'LIŠĆARI']); // zbir ove dvije grupe = UKUPNO Č+L
  function moje(lista) {
    // Isto pravilo kao tabovi Sječa/Otprema: po imenu poslovođe ili po radilištu
    const rad = getPoslovodjaRadilista().map(norm), ja = norm(currentUser.fullName);
    return (lista || []).filter(x => M3.has(x.sortiment) && (norm(x.poslovodja) === ja || rad.includes(norm(x.radiliste))))
      .map(x => ({ odjel: String(x.odjel || '').trim(), datum: String(x.datum || '').trim(), d: datum(x.datum), k: num(x.kolicina) })).filter(x => x.d);
  }
  function crtajPoslovodju(primke, otpreme, stanje) {
    const n = new Date(), g = n.getFullYear(), m = n.getMonth();
    const s = moje(primke), o = moje(otpreme);
    const suma = (l, uslov) => l.filter(uslov).reduce((z, x) => z + x.k, 0);
    const uMj = x => x.d.getFullYear() === g && x.d.getMonth() === m;
    const zadnja = new Map();
    s.forEach(x => { const k = norm(x.odjel); if (x.k > 0 && (!zadnja.has(k) || zadnja.get(k) < x.d)) zadnja.set(k, x.d); });
    const odj = stanje.map(x => ({ ...x, z: num(x.ukupnoZaliha), r: num(x.ukupnoProjekat) > 0 ? num(x.ukupnoSjeca) / num(x.ukupnoProjekat) * 100 : 0,
      dn: zadnja.has(norm(x.odjel)) ? dana(zadnja.get(norm(x.odjel))) : null }));
    const zaliha = odj.reduce((z, x) => z + Math.max(0, x.z), 0);

    const up = [];
    const najv = odj.filter(x => x.z > 0).sort((a, b) => b.z - a.z);
    if (najv.length) up.push(['b', `🌳 Najviše na panju: ${esc(najv[0].odjel)} (${f0(najv[0].z)} m³)`]);
    odj.filter(x => x.r >= 106 && x.dn != null && x.dn <= 30).sort((a, b) => b.r - a.r).slice(0, 3)
      .forEach(x => up.push(['a', `📈 ${esc(x.odjel)} je preko plana (${f0(x.r)}%)`]));
    odj.filter(x => x.z >= 20 && x.dn != null && x.dn > 30).sort((a, b) => b.z - a.z).slice(0, 3)
      .forEach(x => up.push(['a', `⏳ ${esc(x.odjel)}: ${f0(x.z)} m³ na panju, ${x.dn} dana bez sječe`]));

    let akt = odj.filter(x => x.dn != null && x.dn <= 10).sort((a, b) => a.dn - b.dn), opis = 'sječa u zadnjih 10 dana';
    if (!akt.length) { akt = najv; opis = 'najviše na panju'; }
    akt = akt.slice(0, 6);
    const dd = petDana([zbir(s, 'datum', x => x.k), zbir(o, 'datum', x => x.k)]);
    const mjn = MJ[m].toLowerCase();
    const box = document.getElementById('nv3-poslovodja');
    const rad = getPoslovodjaRadilista();
    box.innerHTML = datumRed(rad.length ? '📍 ' + rad.map(esc).join(' · ') : '') + `<div class="nv3-pp">
      ${brojke([[`🪓 Sječa, ${mjn}`, f0(suma(s, uMj)), 's'], [`🚛 Otprema, ${mjn}`, f0(suma(o, uMj)), 'o'], ['🌳 Na panju', f0(zaliha)], [`📅 Sječa, ${g}`, f0(suma(s, x => x.d.getFullYear() === g)), 's']])}
      <div class="nv3-2">${kartica('⚠️ Na šta obratiti pažnju', '', up.length ? up.map(x => `<div class="nv3-al ${x[0]}">${x[1]}</div>`).join('') : prazno('✅ Nema ničeg što traži pažnju'), 'paz')}
      ${kartica('🪓 Moji odjeli', opis, akt.length ? akt.map((x, i) => red(x.odjel, `na panju ${f0(x.z)} m³`, x.r > 0 ? f0(x.r) + '%' : '–', x.r, x.r >= 106 ? '#dc2626' : x.r < 50 ? '#64748b' : 'var(--nz)', i)).join('') : prazno('Nema odjela'), 'odj')}</div>
      ${kartica('📅 Zadnjih 5 radnih dana', `sječa ${f0(dd.reduce((z, x) => z + x.v[0], 0))} · otprema ${f0(dd.reduce((z, x) => z + x.v[1], 0))} m³`, daniHtml(dd, [['SJEČA', 's'], ['OTPREMA', 'o']], f0), 'pet')}</div>`;
    box.querySelectorAll('[data-red]').forEach(el => {
      const f = () => { const x = akt[+el.dataset.red]; if (typeof otvoriOdjelAktivnost === 'function') otvoriOdjelAktivnost(x.odjel, x.radiliste || '', x.izvodjac || ''); };
      el.addEventListener('click', f);
      el.addEventListener('keydown', e => { if (e.key === 'Enter') f(); });
    });
  }
  window.loadPoslovodjaPocetna = async function () {
    const TAB = 'poslovodja-pocetna';
    const box = document.getElementById('nv3-poslovodja');
    if (!box || !isActiveTab(TAB)) return;
    if (!box.children.length) requestLoadingScreen(TAB + '-content');
    try {
      const ime = currentUser.fullName || '';
      const [p, o, st] = await Promise.all([
        fetchWithCache(buildApiUrl('primke'), 'cache_primke_sjeca'),
        fetchWithCache(buildApiUrl('otpreme'), 'cache_otpreme_tab'),
        fetchWithCache(buildApiUrl('stanje-zaliha', { poslovodja: ime }), 'cache_stanje_zaliha_' + (ime || 'all').replace(/\s+/g, '_'), false, 60000).catch(() => null),
        // Radilišta iz INFO lista stižu odvojeno — bez njih bi prvi prikaz bio po rezervnoj listi
        _poslovodjaRadilistaFromApi ? null : loadPoslovodjaRadilistaMapping(),
      ]);
      if (p.error || o.error) throw new Error(p.error || o.error);
      if (!isActiveTab(TAB)) return;
      crtajPoslovodju(p.primke, o.otpreme, (st && st.odjeli) || []);
      markTabRendered(TAB);
    } catch (e) {
      console.error('[nalozi-v3] početna poslovođe:', e);
      if (!isActiveTab(TAB)) return;
      if (!box.children.length) {
        box.innerHTML = kartica('Podaci se nisu učitali', '', prazno(esc(e.message)) + '<button type="button" class="izv-btn izv-btn-navy" onclick="loadPoslovodjaPocetna()">Pokušaj ponovo</button>');
      }
    }
    document.getElementById('loading-screen').classList.add('hidden');
    showTabContent(TAB + '-content');
  };

  // ---------- Široke tabele kao kartice (telefon) ----------
  // Svaki red postaje kartica: tekstualne kolone su naslov, brojevi oznaka + vrijednost
  // (prazne se ne prikazuju), a ukupna kolona je istaknuta. DOM tabele ostaje isti,
  // pa pretraga, klik na red i štampa rade kao i prije.
  const PRESKOCI = '#sihtarica-primac-content,#sihtarica-otpremac-content,#kubikator-content,#radnik-mapa-content,.modal-overlay';
  const BROJ = /^[+−-]?[\d.,]+\s*(m³|%)?$/;
  const uBroj = s => { const t = s.replace(/[^\d.,−-]/g, '').replace('−', '-'); return parseFloat(/,\d+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t); };
  const PRAZNO = /^[-–—]?$|^0([.,]0+)?$/;
  function mreza(redovi) {
    const g = [];
    redovi.forEach((tr, r) => {
      g[r] = g[r] || [];
      let c = 0;
      [...tr.cells].forEach(td => {
        while (g[r][c]) c++;
        for (let i = 0; i < (td.rowSpan || 1); i++) for (let j = 0; j < (td.colSpan || 1); j++) { g[r + i] = g[r + i] || []; g[r + i][c + j] = td; }
        c += td.colSpan || 1;
      });
    });
    return g;
  }
  function tabelaUKartice(t) {
    const glava = t.tHead ? [...t.tHead.rows] : [];
    if (!glava.length) return;
    const gg = mreza(glava), zadnji = gg[glava.length - 1] || [], n = zadnji.length;
    if (n < 5) { t.classList.remove('nv3-t'); return; }
    const nazivi = zadnji.map(th => (th ? th.textContent.replace(/[⇅▲▼↑↓]/g, '').replace(/\s+/g, ' ').trim() : ''));
    const redovi = [...t.tBodies].flatMap(b => [...b.rows]).concat(t.tFoot ? [...t.tFoot.rows] : []);
    const g = mreza(redovi);
    redovi.forEach((tr, r) => {
      if (tr.cells.length === 1 && tr.cells[0].colSpan > 1) { tr.classList.add('nv3-traka'); return; }
      const prvi = (g[r] || []).findIndex(td => td && td.parentNode === tr);
      // Ćelija iz reda iznad (rowspan) se ponavlja kao natpis, inače bi kartica ostala bez nje
      const nasl = (g[r] || []).slice(0, Math.max(0, prvi)).filter((td, i, a) => td && a.indexOf(td) === i).map(td => td.textContent.trim()).filter(Boolean).join(' · ');
      if (nasl) tr.dataset.gore = nasl; else delete tr.dataset.gore;
      let brojevi = false, ukupno = null;
      const imaTekst = [...tr.cells].some(td => { const x = td.textContent.trim(); return x && !PRAZNO.test(x) && !BROJ.test(x); });
      tr.classList.toggle('nv3-z', /^(UKUPNO|SVEUKUPNO)/i.test(tr.cells[0] ? tr.cells[0].textContent.trim() : ''));
      [...tr.cells].forEach(td => {
        const c = (g[r] || []).indexOf(td), txt = td.textContent.replace(/\s+/g, ' ').trim();
        const broj = PRAZNO.test(txt) || BROJ.test(txt);
        if (broj && (c > 0 || !imaTekst)) brojevi = true;
        const l = nazivi[c + (td.colSpan || 1) - 1] || '';
        td.dataset.l = l;
        td.classList.toggle('nv3-x', brojevi && PRAZNO.test(txt));
        td.classList.toggle('nv3-n', !brojevi);
        const u = brojevi && /UKUPNO/i.test(l) && !PRAZNO.test(txt);
        td.classList.toggle('nv3-u', u);
        // Dvije kolone sa istim ukupnim iznosom (UKUPNO Č+L i Ukupno): ostaje jedna
        if (u) { if (ukupno && uBroj(ukupno.textContent) === uBroj(txt)) ukupno.classList.add('nv3-x'); ukupno = td; }
      });
    });
    t.classList.add('nv3-t');
  }
  let tt = null;
  function tabele() {
    if (!mobilno()) return;
    document.querySelectorAll('.main-content table').forEach(t => { if (!t.closest(PRESKOCI) && !t.closest('.nv3-bez')) tabelaUKartice(t); });
  }
  document.addEventListener('DOMContentLoaded', () => {
    const gl = document.querySelector('.main-content');
    if (gl) new MutationObserver(() => { if (!mobilno()) return; clearTimeout(tt); tt = setTimeout(tabele, 60); }).observe(gl, { childList: true, subtree: true });
  });
})();
