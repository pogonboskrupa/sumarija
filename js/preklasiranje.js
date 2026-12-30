// js/preklasiranje.js — preklasiranje sortimenata po odjelu.
// Poslovođa: poseban tab, samo njegovi odjeli. Admin: podtab u "Stanje zaliha", svi odjeli.
// Unos ne mijenja izvorne unose primača: ispravka se čuva u listu PREKLASIRANJE i
// primjenjuje na sječu i zalihu odjela (korigovanaSjeca / applyPreklasiranja u js/app.js).
(function () {
  'use strict';
  const CET = ['F/L Č', 'I Č', 'II Č', 'III Č', 'RD', 'CEL.DUGA', 'CEL.CIJEPANA', 'ŠKART'];
  const LIS = ['F/L L', 'I L', 'II L', 'III L', 'OGR.DUGI', 'OGR.CIJEPANI', 'GULE'];
  const TAB = 'poslovodja-preklasiranje';

  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? ''));
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const r2 = v => Math.round(v * 100) / 100;
  const f2 = v => r2(v || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vrstaOd = s => (CET.includes(s) ? CET : LIS);
  const citaj = t => { const x = String(t || '').trim().replace(/\s/g, ''); return /^\d[\d.,]*$/.test(x) ? r2(parseFloat(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x)) : NaN; };
  const jeAdmin = () => String((currentUser && currentUser.type) || '').trim().toLowerCase() === 'admin';
  const samoPregled = () => !!window.ARHIVA_GODINA;

  // Izbor korisnika po prikazu (admin / poslovođa)
  let S = null;
  let poredak = 'sjeca'; // 'sjeca' = zadnja sječa prva, 'radiliste' = po radilištima abecedno
  const novi = () => ({ odjel: '', iz: '', u: '', kol: '', nap: '', salje: false, poruka: null });
  let odjeli = [];

  const moji = () => { const n = new Set(odjeli.map(o => o.odjel)); return preklasiranjaPodaci.filter(p => n.has(p.odjel) || jeAdmin()); };
  const zaOdjel = o => preklasiranjaPodaci.filter(p => p.odjel === o && p.tip !== 'RAZLIKA_MJERENJA');
  const korekcija = (o, s) => zaOdjel(o).reduce((z, p) => z + (p.u === s ? num(p.kolicina) : 0) - (p.iz === s ? num(p.kolicina) : 0), 0);
  function stanje(o) {
    const m = {};
    [...CET, ...LIS].forEach(s => {
      const k = korekcija(o.odjel, s);
      m[s] = { sj: num((o.sjeca || {})[s]), k, ot: num((o.otprema || {})[s]), z: r2(num((o.zaliha || {})[s]) + k) };
    });
    return m;
  }

  const dm = ts => { const d = new Date(ts), p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}.`; };
  const poNazivu = (a, b) => String(a.odjel).localeCompare(String(b.odjel), 'bs', { numeric: true });
  function opcijeOdjela() {
    if (poredak === 'sjeca') {
      return '<option value="">Izaberite odjel…</option>' + odjeli.map(o => ({ o, t: _szZadnjaSjeca(o) || 0 })).sort((a, b) => b.t - a.t || poNazivu(a.o, b.o))
        .map(({ o, t }) => `<option value="${esc(o.odjel)}"${o.odjel === S.odjel ? ' selected' : ''}>${esc(o.odjel)}${t ? ` (sječa ${dm(t)})` : ''}</option>`).join('');
    }
    const g = new Map();
    odjeli.forEach(o => { const r = o.radiliste || 'Bez radilišta'; if (!g.has(r)) g.set(r, []); g.get(r).push(o); });
    return '<option value="">Izaberite odjel…</option>' + [...g].sort((a, b) => a[0].localeCompare(b[0], 'bs')).map(([r, l]) =>
      `<optgroup label="${esc(r)}">${l.sort(poNazivu).map(o => `<option value="${esc(o.odjel)}"${o.odjel === S.odjel ? ' selected' : ''}>${esc(o.odjel)}</option>`).join('')}</optgroup>`).join('');
  }

  /** Greška u unosu ili '' ako se može sačuvati. */
  function provjera(st) {
    if (!S.iz) return 'Izaberite sortiment iz kojeg se preklasira.';
    if (!S.u) return 'Izaberite sortiment u koji ide.';
    const k = citaj(S.kol);
    if (!S.kol.trim()) return 'Upišite količinu.';
    if (!(k > 0)) return 'Količina nije ispravna. Primjer: 12,50';
    if (k > st[S.iz].z + 0.005) return `Na stanju je samo ${f2(st[S.iz].z)} m³ sortimenta ${S.iz}.`;
    return '';
  }

  function dugmad(ime, l, st, izabran, uslov) {
    return `<div class="pk-sort" role="group">${l.map(s => {
      const off = !uslov(s);
      return `<button type="button" data-${ime}="${esc(s)}" aria-pressed="${s === izabran}" class="${s === izabran ? 'active' : ''}"${off ? ' disabled' : ''}><b>${esc(s)}</b><span class="${st[s].z < 0 ? 'pk-neg' : ''}">${f2(st[s].z)}</span></button>`;
    }).join('')}</div>`;
  }

  function forma(o, st) {
    const ima = s => st[s].z > 0.005;
    const grupa = (n, l) => `<div class="pk-g"><h4>${n}</h4>${dugmad('iz', l, st, S.iz, ima)}</div>`;
    if (![...CET, ...LIS].some(ima)) return '<p class="pk-n">Na ovom odjelu nema robe na stanju, pa se nema šta preklasirati.</p>';
    let h = `<div class="pk-k"><h3><i>1</i>Iz kojeg sortimenta <small>broj je stanje u m³</small></h3>${grupa('Četinari', CET)}${grupa('Lišćari', LIS)}</div>`;
    if (S.iz) h += `<div class="pk-k"><h3><i>2</i>U koji sortiment</h3>${dugmad('u', vrstaOd(S.iz).filter(s => s !== S.iz), st, S.u, () => true)}</div>`;
    if (S.iz && S.u) {
      h += `<div class="pk-k"><h3><i>3</i>Koliko</h3><div class="pk-red">
        <label class="pk-kol"><span>Količina, m³</span><input type="text" inputmode="decimal" id="pk-kol" value="${esc(S.kol)}" placeholder="0,00" autocomplete="off"></label>
        <button type="button" class="pk-sve" data-sve>Sve (${f2(st[S.iz].z)})</button>
        <label class="pk-nap"><span>Napomena, nije obavezna</span><input type="text" id="pk-nap" maxlength="300" value="${esc(S.nap)}" autocomplete="off"></label></div>
        <div id="pk-pregled" class="pk-pregled" aria-live="polite"></div>
        <button type="button" class="pk-snimi" data-snimi>Sačuvaj preklasiranje</button></div>`;
    }
    return h;
  }

  function pregled(box, o, st) {
    const el = box.querySelector('#pk-pregled'), b = box.querySelector('[data-snimi]');
    if (!el) return;
    const g = provjera(st), k = citaj(S.kol);
    b.disabled = !!g || S.salje;
    b.textContent = S.salje ? 'Čuvam…' : 'Sačuvaj preklasiranje';
    if (g) { el.className = 'pk-pregled' + (S.kol.trim() ? ' pk-los' : ''); el.textContent = g; return; }
    const uk = [...CET, ...LIS].reduce((a, s) => a + st[s].z, 0);
    el.className = 'pk-pregled';
    el.innerHTML = `<div><span>${esc(S.iz)}</span>${f2(st[S.iz].z)} → <b>${f2(st[S.iz].z - k)}</b></div><div><span>${esc(S.u)}</span>${f2(st[S.u].z)} → <b>${f2(st[S.u].z + k)}</b></div><div><span>Ukupno odjel</span>${f2(uk)} m³, ne mijenja se</div>`;
  }

  function tabelaStanja(o, st) {
    const l = [...CET, ...LIS].filter(s => ['sj', 'k', 'ot', 'z'].some(x => Math.abs(st[s][x]) > 0.005));
    if (!l.length) return '';
    const ima = l.some(s => Math.abs(st[s].k) > 0.005);
    const kor = v => (Math.abs(v) < 0.005 ? '-' : `<b class="${v > 0 ? 'pk-plus' : 'pk-neg'}">${v > 0 ? '+' : '−'}${f2(Math.abs(v))}</b>`);
    const uk = x => l.reduce((a, s) => a + st[s][x], 0);
    return `<section class="nv3-c"><h2>📦 ${esc(o.odjel)}: stanje po sortimentima<small>${esc(o.radiliste || '')}${o.poslovodja ? ' · ' + esc(o.poslovodja) : ''}</small></h2><div class="pk-t"><table class="ot-table"><thead><tr><th class="ot-first">Sortiment</th><th class="num">Sječa, uneseno</th><th class="num">Preklasirano</th><th class="num">Sječa, ispravno</th><th class="num">Otprema</th><th class="num">Zaliha</th></tr></thead>
      <tbody>${l.map(s => `<tr><td class="ot-first">${esc(s)}</td><td class="num">${f2(st[s].sj)}</td><td class="num">${kor(st[s].k)}</td><td class="num">${f2(st[s].sj + st[s].k)}</td><td class="num">${f2(st[s].ot)}</td><td class="num"><b class="${st[s].z < 0 ? 'pk-neg' : ''}">${f2(st[s].z)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr class="sum-row"><td class="ot-first">UKUPNO</td><td class="num">${f2(uk('sj'))}</td><td class="num">${ima ? f2(uk('k')) : '-'}</td><td class="num">${f2(uk('sj') + uk('k'))}</td><td class="num">${f2(uk('ot'))}</td><td class="num">${f2(uk('z'))}</td></tr></tfoot></table></div>
      ${l.some(s => st[s].z < -0.005) ? '<p class="pk-n">⚠️ Zaliha u minusu znači da je otpremljeno više nego što je posječeno u tom sortimentu. Često se rješava preklasiranjem iz sortimenta koji je u plusu.</p>' : ''}</section>`;
  }

  function istorija() {
    const l = moji().filter(p => !S.odjel || p.odjel === S.odjel).slice().sort((a, b) => b.rowIndex - a.rowIndex);
    const ja = String(currentUser.fullName || '').toUpperCase().trim();
    const smije = p => !samoPregled() && (jeAdmin() || String(p.korisnik).toUpperCase().trim() === ja);
    return `<section class="nv3-c"><h2>🕘 ${S.odjel ? 'Urađena preklasiranja na odjelu' : 'Sva urađena preklasiranja'}<small>${l.length}</small></h2>${l.length ? `<div class="pk-t"><table class="ot-table"><thead><tr><th class="ot-first">Datum</th><th>Odjel</th><th>Iz → U</th><th class="num">m³</th><th>Napomena</th><th>Unio</th><th>Brisanje</th></tr></thead><tbody>${l.map(p =>
      `<tr><td class="ot-first">${esc(p.datum)}</td><td>${esc(p.odjel)}</td><td>${p.tip === 'RAZLIKA_MJERENJA' ? `${esc(p.iz)}: razlika mjerenja` : `<b>${esc(p.iz)} → ${esc(p.u)}</b>`}</td><td class="num">${p.tip === 'RAZLIKA_MJERENJA' ? '-' : f2(num(p.kolicina))}</td><td class="pk-w">${esc(p.napomena || '-')}</td><td>${esc(p.korisnik || '-')}</td><td>${smije(p) ? `<button type="button" class="pk-br" data-br="${p.rowIndex}">Obriši</button>` : '-'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="pk-n">Još nema preklasiranja.</p>'}</section>`;
  }

  // Rijetka admin opcija iz stare sekcije: sortiment se ne računa u zalihu odjela
  const razlikaMj = () => (!jeAdmin() || samoPregled() || !S.odjel ? '' : `<details class="nv3-c pk-rm"><summary>Razlika mjerenja (samo admin)</summary><p class="pk-n">Sortiment ostaje vidljiv, ali se njegova zaliha na ovom odjelu ne računa u ukupno. Koristi se kad je razlika nastala mjerenjem, a robe stvarno nema.</p>
    <div class="pk-red"><label><span>Sortiment</span><select id="pk-rm">${[...CET, ...LIS].map(s => `<option>${esc(s)}</option>`).join('')}</select></label><button type="button" class="pk-sve" data-rm>Isključi iz zalihe</button></div></details>`);

  function crtaj(box) {
    const o = odjeli.find(x => x.odjel === S.odjel), st = o && stanje(o);
    box.innerHTML = `<div class="pk-gl"><section class="nv3-c"><h2>🔄 Preklasiranje sortimenata<small>${jeAdmin() ? 'svi odjeli' : 'vaši odjeli'}</small></h2>
        <p class="pk-n">Upisuje stvarnu klasu utvrđenu na međustovarištu, prije otpreme. Klasa se može povećati ili smanjiti. Zaliha i sječa odjela se vode po toj klasi, a primaču ostaje kako je prvobitno primio.</p>
        ${S.poruka ? `<div class="nv3-al ${S.poruka[0]}" role="status">${esc(S.poruka[1])}</div>` : ''}
        ${samoPregled() ? '<p class="pk-n">Arhiva je samo za pregled.</p>' : ''}
        <div class="pk-red"><label class="pk-od"><span>Odjel</span><select id="pk-odjel">${opcijeOdjela()}</select></label>
        <label><span>Poredaj odjele</span><select id="pk-red">${[['sjeca', 'Zadnja sječa prva'], ['radiliste', 'Po radilištima']].map(x => `<option value="${x[0]}"${x[0] === poredak ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label></div>
        ${o && !samoPregled() ? forma(o, st) : ''}</section>
      ${o ? tabelaStanja(o, st) : ''}${istorija()}${razlikaMj()}</div>`;
    const na = (sel, ev, f) => box.querySelectorAll(sel).forEach(e => e.addEventListener(ev, () => f(e)));
    const opet = fok => { crtaj(box); const e = fok && box.querySelector(fok); if (e) e.focus({ preventScroll: true }); };
    na('#pk-odjel', 'change', e => { S = { ...novi(), odjel: e.value }; opet('#pk-odjel'); });
    na('#pk-red', 'change', e => { poredak = e.value; opet('#pk-red'); });
    na('[data-iz]', 'click', e => { const s = e.dataset.iz; if (S.iz !== s) { S.kol = ''; if (S.u === s || !vrstaOd(s).includes(S.u)) S.u = ''; } S.iz = s; S.poruka = null; opet(`[data-iz="${s}"]`); });
    na('[data-u]', 'click', e => { S.u = e.dataset.u; S.poruka = null; opet('#pk-kol'); });
    na('#pk-kol', 'input', e => { S.kol = e.value; pregled(box, o, st); });
    na('#pk-nap', 'input', e => { S.nap = e.value; });
    na('[data-sve]', 'click', () => { S.kol = f2(st[S.iz].z); const i = box.querySelector('#pk-kol'); i.value = S.kol; pregled(box, o, st); });
    na('[data-snimi]', 'click', () => {
      if (provjera(st) || S.salje) return;
      const p = { odjel: S.odjel, iz: S.iz, u: S.u, kolicina: citaj(S.kol), napomena: S.nap.trim(), tip: 'PREKLASIRANJE' };
      posalji(box, 'add-preklasiranje', p, `Sačuvano: ${p.odjel}, ${f2(p.kolicina)} m³ iz ${p.iz} u ${p.u}.`);
    });
    na('[data-rm]', 'click', () => {
      const s = box.querySelector('#pk-rm').value;
      potvrdi('Razlika mjerenja', `Isključiti sortiment ${s} iz zalihe odjela ${S.odjel}?`, () => posalji(box, 'add-preklasiranje', { odjel: S.odjel, iz: s, u: '', kolicina: 0, napomena: '', tip: 'RAZLIKA_MJERENJA' }, `Sačuvano: ${s} se ne računa u zalihu odjela ${S.odjel}.`));
    });
    na('[data-br]', 'click', e => {
      const p = preklasiranjaPodaci.find(x => x.rowIndex === +e.dataset.br);
      if (!p || S.salje) return;
      potvrdi('Brisanje preklasiranja', `${p.odjel}: ${p.iz}${p.u ? ' → ' + p.u : ''}${p.tip === 'RAZLIKA_MJERENJA' ? ' (razlika mjerenja)' : ', ' + f2(num(p.kolicina)) + ' m³'}. Stanje se vraća na staro.`,
        () => posalji(box, 'delete-preklasiranje', { rowIndex: p.rowIndex, odjel: p.odjel, iz: p.iz, u: p.u, kolicina: p.kolicina }, 'Preklasiranje je obrisano.'));
    });
    if (o) pregled(box, o, st);
  }

  function potvrdi(naslov, tekst, da) {
    if (typeof showConfirmModal === 'function') showConfirmModal(naslov, tekst, da, { danger: true, confirmText: 'Potvrdi' });
    else if (confirm(tekst)) da();
  }

  async function posalji(box, put, podaci, uspjeh) {
    if (!navigator.onLine) { S.poruka = ['a', 'Nema interneta. Preklasiranje se može sačuvati samo uz vezu.']; crtaj(box); return; }
    S.salje = true;
    crtaj(box);
    try {
      const o = await (await fetch(buildApiUrl(put, podaci), { signal: AbortSignal.timeout(60000) })).json();
      if (!o || !o.success) throw new Error((o && o.error) || 'Server nije odgovorio');
      const pk = await fetchPreklasiranjaCached();
      preklasiranjaPodaci = (pk && pk.preklasiranja) || [];
      // Prikazi koji zavise od klasa se crtaju ponovo pri sljedećem otvaranju
      ['stanje-zaliha', 'poslovodja-stanje', 'analiza'].forEach(t => { if (window._tabRenderTime) window._tabRenderTime[t] = 0; });
      if (jeAdmin() && typeof filterStanjeZaliha === 'function') filterStanjeZaliha();
      S = { ...novi(), odjel: S.odjel, poruka: ['g', uspjeh] };
    } catch (e) {
      console.error('[preklasiranje]', e);
      S.salje = false;
      S.poruka = ['r', e.name === 'TimeoutError' ? 'Server predugo ne odgovara. Prije ponovnog unosa osvježite prikaz i provjerite listu ispod.' : 'Nije sačuvano: ' + e.message];
    }
    crtaj(box);
    const m = box.querySelector('[role=status]');
    if (m) m.scrollIntoView({ block: 'center' }); // dugme je na dnu forme, poruka na vrhu
  }

  // ---------- Poslovođa: tab ----------
  window.loadPoslovodjaPreklasiranje = async function () {
    if (!isActiveTab(TAB)) return;
    const box = document.getElementById('prekl-poslovodja');
    if (!box.children.length) requestLoadingScreen(TAB + '-content');
    try {
      const ime = currentUser.fullName || '';
      const [d, pk, sj] = await Promise.all([
        fetchWithCache(buildApiUrl('stanje-zaliha', { poslovodja: ime }), 'cache_stanje_zaliha_' + (ime || 'all').replace(/\s+/g, '_'), false, 60000), fetchPreklasiranjaCached(), _szLoadSjeca()]);
      if (!d || d.error || !d.odjeli) throw new Error((d && d.error) || 'Podaci nisu dostupni, provjerite vezu.');
      if (!isActiveTab(TAB)) return;
      odjeli = d.odjeli;
      stanjeZalihaSjeca = sj || stanjeZalihaSjeca;
      preklasiranjaPodaci = (pk && pk.preklasiranja) || [];
      S = S || novi();
      crtaj(box);
      markTabRendered(TAB);
    } catch (e) {
      console.error('[preklasiranje]', e);
      if (!isActiveTab(TAB)) return;
      if (!box.children.length) box.innerHTML = `<section class="nv3-c"><h2>Podaci se nisu učitali</h2><p class="pk-n">${esc(e.message)}</p><button type="button" class="izv-btn izv-btn-navy" onclick="loadPoslovodjaPreklasiranje()">Pokušaj ponovo</button></section>`;
    }
    document.getElementById('loading-screen').classList.add('hidden');
    showTabContent(TAB + '-content');
  };

  // ---------- Admin: podtab u Stanju zaliha (zove loadStanjeZaliha) ----------
  window.preklasiranjeAdmin = function () {
    const pod = document.getElementById('sz-pod'), box = document.getElementById('prekl-admin');
    if (!pod || !box || !jeAdmin()) return;
    pod.hidden = false;
    odjeli = stanjeZalihaData;
    // Tiho osvježavanje ne smije obrisati započet unos
    if (S && (S.iz || S.salje) && box.children.length) return;
    S = S || novi();
    crtaj(box);
  };
  window.preklasiranjeReset = function () {
    S = null;
    odjeli = [];
    ['prekl-admin', 'prekl-poslovodja'].forEach(id => { const e = document.getElementById(id); if (e) e.innerHTML = ''; });
    const pod = document.getElementById('sz-pod');
    if (pod) pod.hidden = true;
    podtab('stanje');
  };
  function podtab(p) {
    const c = document.getElementById('stanje-zaliha-content');
    if (c) c.classList.toggle('sz-prekl', p === 'prekl');
    document.querySelectorAll('[data-szpod]').forEach(b => { const on = b.dataset.szpod === p; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-szpod]'); if (b) podtab(b.dataset.szpod); });
})();
