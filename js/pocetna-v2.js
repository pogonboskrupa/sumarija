// js/pocetna-v2.js — redizajn početne (Šumarija Krupa) SAMO za korisnika
// "Tehnolog za gazdovanje šumama". Nadograđuje postojeći renderDashboard (ne zamjenjuje ga):
// pozdrav, "Na šta obratiti pažnju", 5 dana kao kartice, kompaktni aktivni odjeli,
// detaljne tabele sklopive. Svaka greška ovdje ostavlja stari prikaz netaknut.
(function () {
  'use strict';
  const TARGET = 'tehnolog za gazdovanje sumama';
  const OPEN_KEY = 'pv2_open';
  const MJ = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Juni', 'Juli', 'August', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
  const MJ_GEN = ['januara', 'februara', 'marta', 'aprila', 'maja', 'juna', 'jula', 'augusta', 'septembra', 'oktobra', 'novembra', 'decembra'];
  const DANI = ['NED', 'PON', 'UTO', 'SRI', 'ČET', 'PET', 'SUB'];
  // Isti sortimenti koje sabira tabela "zadnjih 5 radnih dana" — da se brojevi slažu
  const Z5_KEYS = new Set(['TRUPCI Č', 'CEL.DUGA', 'CEL.CIJEPANA', 'TRUPCI L', 'OGR.DUGI', 'OGR.CIJEPANI']);

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s ?? ''));
  const f0 = v => Math.round(v || 0).toLocaleString('de-DE');
  const pad = n => String(n).padStart(2, '0');
  const dmy = d => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const parseDmy = s => { const p = String(s || '').trim().split('.').map(Number); return p.length >= 3 && p[2] ? new Date(p[2], p[1] - 1, p[0]) : null; };

  // Bosanska množina: 1 kupac, 2–4 kupca, 5+ kupaca (11–14 uvijek treći oblik)
  const plural = (n, one, few, many) => {
    const d = n % 10, dd = n % 100;
    return d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
  };

  function isOn() {
    try { return typeof currentUser !== 'undefined' && !!currentUser && norm(currentUser.fullName) === TARGET; }
    catch (_) { return false; }
  }

  window.jeTehnolog = isOn; // i tab "Analiza" je samo za ovog korisnika

  function readOpen() { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function saveOpen(o) { try { localStorage.setItem(OPEN_KEY, JSON.stringify(o)); } catch (_) {} }

  function el(id, tag, cls, before) {
    let e = document.getElementById(id);
    if (!e) {
      e = document.createElement(tag);
      e.id = id;
      e.className = cls;
      before.parentNode.insertBefore(e, before);
    }
    return e;
  }

  // ---------- Hero ----------
  function renderHero(box) {
    const hero = el('pv2-hero', 'div', 'pv2-hero pv2-only', document.getElementById('summary-cards'));
    const n = new Date();
    const dani = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];
    let ts = 0;
    try { ts = parseInt(localStorage.getItem('sumarija_last_full_refresh') || '0', 10); } catch (_) {}
    const osv = ts ? new Date(ts) : n;
    const aktivni = box.querySelectorAll('#aktivni-odjeli-body .od-row').length;
    hero.innerHTML = `
      <div class="pv2-hero-t">
        <p>${dani[n.getDay()]}, ${n.getDate()}. ${MJ[n.getMonth()].toLowerCase()} ${n.getFullYear()} · ${window.ARHIVA_GODINA ? 'stanje na dan 31.12.' + window.ARHIVA_GODINA + '.' : 'podaci osvježeni u ' + pad(osv.getHours()) + ':' + pad(osv.getMinutes())}</p></div>
      <div class="pv2-chips">
        <span class="pv2-chip g">🪓 ${aktivni} aktivnih odjela</span>
        <span class="pv2-chip">📅 ${MJ[n.getMonth()]}</span>
      </div>`;
  }

  // ---------- Red 1: graf + upozorenja ----------
  // Red 1: "Na šta obratiti pažnju" + aktivni odjeli (vrh stranice)
  function layoutRow1() {
    const after = document.getElementById('dash-dinamika-note') || document.getElementById('summary-cards');
    let row = document.getElementById('pv2-row1');
    if (!row) {
      row = document.createElement('div');
      row.id = 'pv2-row1';
      row.className = 'pv2-row1 pv2-only';
      row.innerHTML = '<div class="enterprise-card pv2-alerts" id="pv2-alerts"><div class="enterprise-card-header"><div><h2>⚠️ Na šta obratiti pažnju</h2><span class="card-subtitle">Automatski, iz podataka</span></div></div><div class="enterprise-card-body" id="pv2-alerts-body"></div></div><div class="enterprise-card" id="pv2-akt"></div>';
      after.parentNode.insertBefore(row, after.nextSibling);
    }
    return row;
  }

  // Grafikon trenda ide na predzadnje mjesto — odmah iznad "Pregled po odjelima"
  function placeChart() {
    const canvas = document.getElementById('trendsChart');
    const card = canvas && canvas.closest('.enterprise-card');
    const odBody = document.getElementById('odjeli-table-body');
    const last = odBody && odBody.closest('.enterprise-card');
    if (!card || !last) return;
    let slot = document.getElementById('pv2-chart-slot');
    if (!slot) {
      slot = document.createElement('div');
      slot.id = 'pv2-chart-slot';
      slot.className = 'pv2-chart-slot pv2-only';
    }
    if (slot.nextSibling !== last) last.parentNode.insertBefore(slot, last);
    if (card.parentNode !== slot) {
      if (!card._pv2Home) card._pv2Home = { parent: card.parentNode, next: card.nextSibling };
      slot.appendChild(card);
      try { window.dashboardChart && window.dashboardChart.resize(); } catch (_) {}
    }
  }

  function alertHtml(cls, ico, html) { return `<div class="pv2-al ${cls}"><span>${ico}</span><div>${html}</div></div>`; }

  function renderAlerts(state) {
    const body = document.getElementById('pv2-alerts-body');
    if (!body) return;
    const out = [];
    if (state.disp) out.push(state.disp);
    if (state.razlika != null && state.razlika < -0.5) {
      out.push(alertHtml('a', '📉', `<b>Sječa ${f0(-state.razlika)} m³ ispod dinamike</b> — plan do kraja ${MJ_GEN[new Date().getMonth()]}`));
    }
    (state.odjeli || []).forEach(a => out.push(a));
    if (state.pending > 0) out.push(alertHtml('b', '📝', `<b>${state.pending} ${plural(state.pending, 'unos čeka', 'unosa čekaju', 'unosa čeka')} pregled</b>`));
    if (state.dispLoading) out.push('<div class="pv2-al-muted">⏳ Provjeravam dispozicije…</div>');
    body.innerHTML = out.length ? out.join('') : alertHtml('g', '✅', '<b>Sve u redu</b> — nema ničeg što traži pažnju');
  }

  function odjeliAlerts(odjeli) {
    const out = [];
    const dana = o => (typeof _dashDanaOdSjece === 'function' ? _dashDanaOdSjece(o.datumZadnjeSjece) : 9999);
    const stara = odjeli.filter(o => (o.sumaPanj || 0) >= 20 && dana(o) > 30 && dana(o) < 9999)
      .sort((a, b) => b.sumaPanj - a.sumaPanj);
    if (stara.length) {
      const top = stara.slice(0, 3).map(o => `${esc(o.odjel)} (${f0(o.sumaPanj)} m³)`).join(', ');
      out.push(alertHtml('a', '⏳', `<b>Zaliha na panju bez sječe > 30 dana</b> — ${top}${stara.length > 3 ? ` i još ${stara.length - 3}` : ''}`));
    }
    const preko = odjeli.filter(o => (o.realizacija || 0) >= 106).sort((a, b) => b.realizacija - a.realizacija);
    if (preko.length) {
      const top = preko.slice(0, 3).map(o => `${esc(o.odjel)} (${o.realizacija.toFixed(0)}%)`).join(', ');
      out.push(alertHtml('a', '📈', `<b>Odjeli preko plana</b> — ${top}${preko.length > 3 ? ` i još ${preko.length - 3}` : ''}`));
    }
    return out;
  }

  // Dispozicije su periferne: učitavaju se naknadno i nikad ne blokiraju početnu
  function loadDispScript() {
    if (window._dispLoadData) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'js/dispozicije.js?v=' + (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '2');
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  async function dispAlert() {
    await loadDispScript();
    const data = await window._dispLoadData(false);
    const minus = window._dispBuildBalances(data.disp || [], data.otp || [])
      .map(k => ({ kupac: k.kupac, neg: Object.values(k.bal).reduce((s, v) => s + (v < -0.005 ? v : 0), 0) }))
      .filter(k => k.neg < -0.005)
      .sort((a, b) => a.neg - b.neg);
    if (!minus.length) return '';
    const top = minus.slice(0, 3).map(k => `${esc(k.kupac)} ${k.neg.toFixed(0)} m³`).join(', ');
    return alertHtml('r', '⛔', `<b>${minus.length} ${plural(minus.length, 'kupac', 'kupca', 'kupaca')} u minusu dispozicije</b> — ${top}${minus.length > 3 ? ' …' : ''}`);
  }

  async function pendingCount() {
    try {
      const r = await fetch(buildApiUrl('pending-unosi', { year: new Date().getFullYear() }));
      const j = await r.json();
      return j && j.success && Array.isArray(j.unosi) ? j.unosi.length : 0;
    } catch (_) { return 0; }
  }

  // ---------- Red 2: 5 dana + aktivni odjeli ----------
  function zadnjihDana(primke, otpreme) {
    const sum = (arr) => {
      const m = new Map();
      (arr || []).forEach(r => {
        if (!Z5_KEYS.has(r.sortiment)) return;
        const d = String(r.datum || '').trim();
        m.set(d, (m.get(d) || 0) + (parseFloat(r.kolicina) || 0));
      });
      return m;
    };
    const sj = sum(primke), ot = sum(otpreme);
    const dani = [];
    // Počinje od jučer: današnji unosi se ubacuju tek idući radni dan
    const cur = new Date(); cur.setHours(0, 0, 0, 0);
    if (!window.ARHIVA_GODINA) cur.setDate(cur.getDate() - 1); // u arhivi je "danas" 31.12. i ulazi u prikaz
    for (let i = 0; dani.length < 5 && i < 21; i++) {
      const k = dmy(cur), wd = cur.getDay();
      if ((wd >= 1 && wd <= 5) || sj.has(k) || ot.has(k)) dani.push({ d: new Date(cur), k });
      cur.setDate(cur.getDate() - 1);
    }
    return dani.reverse().map(x => ({ ...x, sj: sj.get(x.k) || 0, ot: ot.get(x.k) || 0 }));
  }

  function renderRow2(odjeli) {
    const row1 = document.getElementById('pv2-row1');
    let row = document.getElementById('pv2-row2');
    if (!row) {
      row = document.createElement('div');
      row.id = 'pv2-row2';
      row.className = 'pv2-row2 pv2-only';
      row1.parentNode.insertBefore(row, row1.nextSibling);
    }
    const today = dmy(new Date());
    let daysHtml = '<div class="pv2-muted">Nema podataka</div>';
    try {
      const p = typeof z5RawPrimke !== 'undefined' ? z5RawPrimke : null;
      const o = typeof z5RawOtpreme !== 'undefined' ? z5RawOtpreme : null;
      if (p) {
        const dd = zadnjihDana(p, o);
        const tS = dd.reduce((t, x) => t + x.sj, 0), tO = dd.reduce((t, x) => t + x.ot, 0);
        daysHtml = '<div class="pv2-days">' + dd.map(x => `
          <div class="pv2-day${x.k === today ? ' today' : ''}">
            <div class="w">${x.k === today ? 'DANAS' : DANI[x.d.getDay()]}<small>${pad(x.d.getDate())}.${pad(x.d.getMonth() + 1)}.</small></div>
            <div class="r s"><span class="l">🌲 Sječa</span><span class="v">${f0(x.sj)}</span></div>
            <div class="ln"></div>
            <div class="r o"><span class="l">🚛 Otprema</span><span class="v">${f0(x.ot)}</span></div>
          </div>`).join('') + '</div>' +
          `<div class="pv2-days-sum"><span class="s">🌲 Sječa ukupno <b>${f0(tS)} m³</b></span><span class="o">🚛 Otprema ukupno <b>${f0(tO)} m³</b></span></div>`;
      }
    } catch (_) {}
    const dana = o => (typeof _dashDanaOdSjece === 'function' ? _dashDanaOdSjece(o.datumZadnjeSjece) : 9999);
    const akt = (odjeli || []).filter(o => dana(o) <= 10).sort((a, b) => dana(a) - dana(b));
    const aktHtml = akt.length ? akt.slice(0, 6).map(o => {
      const r = o.realizacija || 0;
      const cls = r >= 106 ? 'over' : r >= 76 ? 'ok' : r >= 51 ? 'mid' : 'low';
      return `<div class="pv2-od" data-odjel="${esc(o.odjel)}" title="Sječa i otprema po danima">
        <b>${esc(o.odjel)}</b><span class="mu">${esc(o.radiliste || '')}</span>
        <div class="pb ${cls}"><i style="width:${Math.min(100, r).toFixed(0)}%"></i></div><span class="n">${r > 0 ? r.toFixed(0) + '%' : '–'}</span></div>`;
    }).join('') + (akt.length > 6 ? `<div class="pv2-muted">+ još ${akt.length - 6} u tabeli „Aktivni odjeli“ ispod</div>` : '')
      : '<div class="pv2-muted">Nema odjela sa sječom u zadnjih 10 dana</div>';
    row.innerHTML = `
      <div class="enterprise-card"><div class="enterprise-card-header"><div><h2>📅 Zadnjih 5 radnih dana</h2><span class="card-subtitle">sječa i otprema po danima, m³</span></div></div>
        <div class="enterprise-card-body">${daysHtml}</div></div>`;
    const aktCard = document.getElementById('pv2-akt');
    aktCard.innerHTML = `<div class="enterprise-card-header"><div><h2>🪓 Aktivni odjeli</h2><span class="card-subtitle">realizacija plana · klik = po danima</span></div></div>
        <div class="enterprise-card-body">${aktHtml}</div>`;
    aktCard.querySelectorAll('.pv2-od').forEach((d, i) => {
      d.addEventListener('click', () => {
        const o = akt[i];
        if (typeof otvoriOdjelAktivnost === 'function') otvoriOdjelAktivnost(o.odjel, o.radiliste || '', o.izvođač || '');
      });
    });
  }

  // ---------- Sklopive detaljne kartice ----------
  function setupCollapsible(box) {
    if (!document.getElementById('pv2-det-title')) {
      const t = document.createElement('div');
      t.id = 'pv2-det-title';
      t.className = 'pv2-det-title pv2-only';
      t.textContent = 'Detaljni pregledi';
      const row2 = document.getElementById('pv2-row2');
      row2.parentNode.insertBefore(t, row2.nextSibling);
    }
    const open = readOpen();
    box.querySelectorAll('.enterprise-card').forEach(card => {
      if (card.closest('.pv2-only')) return;
      const hdr = card.querySelector('.enterprise-card-header');
      const h2 = hdr && hdr.querySelector('h2');
      if (!h2) return;
      const key = h2.textContent.trim();
      if (!card._pv2) {
        card._pv2 = key;
        card.classList.add('pv2-col');
        hdr.setAttribute('role', 'button');
        hdr.tabIndex = 0;
        const tog = () => {
          const o = readOpen();
          o[key] = card.classList.toggle('pv2-closed') ? 0 : 1;
          saveOpen(o);
          if (!card.classList.contains('pv2-closed')) window.dispatchEvent(new Event('resize'));
        };
        hdr.addEventListener('click', e => { if (card.closest('.pv2') && !e.target.closest('select,input,button,a')) tog(); });
        hdr.addEventListener('keydown', e => { if (card.closest('.pv2') && e.key === 'Enter' && e.target === hdr) tog(); });
      }
      // Default: sve otvoreno; zapamćen je samo ono što je korisnik sam sklopio
      const isOpen = key in open ? !!open[key] : true;
      card.classList.toggle('pv2-closed', !isOpen);
    });
  }

  function disable(box) {
    if (!box || !box.classList.contains('pv2')) return;
    box.classList.remove('pv2');
    const canvas = document.getElementById('trendsChart');
    const card = canvas && canvas.closest('.enterprise-card');
    if (card && card._pv2Home) { card._pv2Home.parent.insertBefore(card, card._pv2Home.next); }
    box.querySelectorAll('.pv2-closed').forEach(c => c.classList.remove('pv2-closed'));
  }

  async function enhance(data) {
    const box = document.getElementById('dashboard-content');
    if (!box) return;
    box.classList.add('pv2');
    layoutRow1();

    const year = new Date().getFullYear();
    let odjeli = [];
    try {
      const od = await fetchWithCache(buildApiUrl('odjeli', { year }), 'cache_odjeli_' + year);
      odjeli = (od && Array.isArray(od.odjeli)) ? od.odjeli.filter(Boolean) : [];
    } catch (_) {}

    const ms = data.mjesecnaStatistika || [];
    const sj = ms.reduce((s, m) => s + (m.sjeca || 0), 0);
    const din = ms.slice(0, new Date().getMonth() + 1).reduce((s, m) => s + (m.dinamika || 0), 0);
    const state = { razlika: din > 0 ? sj - din : null, odjeli: odjeliAlerts(odjeli), pending: 0, disp: '', dispLoading: true };

    renderHero(box);
    renderRow2(odjeli);
    placeChart();
    setupCollapsible(box);
    renderAlerts(state);

    // U arhivi nema živih podataka (unosi na čekanju, dispozicije) — samo stanje godine
    if (window.ARHIVA_GODINA) { state.dispLoading = false; renderAlerts(state); return; }
    pendingCount().then(n => { state.pending = n; renderAlerts(state); });
    dispAlert()
      .then(h => { state.disp = h; })
      .catch(e => console.warn('[pocetna-v2] dispozicije:', e))
      .finally(() => { state.dispLoading = false; renderAlerts(state); });
  }

  const orig = window.renderDashboard;
  if (typeof orig !== 'function') return;
  window.renderDashboard = async function (data) {
    const box = document.getElementById('dashboard-content');
    if (!isOn()) { disable(box); return orig.apply(this, arguments); }
    const r = await orig.apply(this, arguments);
    try { await enhance(data); } catch (e) { console.warn('[pocetna-v2]', e); }
    return r;
  };
})();
