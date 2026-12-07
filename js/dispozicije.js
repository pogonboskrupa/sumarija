// js/dispozicije.js — stanje dispozicija po kupcima (Otprema → Po kupcima).
// Periferna opcija: učitava se tek na klik; čita Firestore projekta DISPOZICIJE
// (samo čitanje, REST). Greška ovdje nikad ne smije utjecati na ostatak taba.
(function () {
  'use strict';
  const PROJECT = 'dispozicije-krupa';
  const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
  const FIELDS = ['tc', 'rud', 'cd', 'cc', 'tl', 'fl', 'oc', 'od'];
  const LABELS = { tc: 'Trupci Č', rud: 'Rudno', cd: 'Cel.duga', cc: 'Cel.cij.', tl: 'Trupci L', fl: 'F/L', oc: 'Ogr.cij.', od: 'Ogr.dugi' };
  const CACHE_KEY = 'cache_dispozicije_v1';
  const CACHE_TTL = 10 * 60 * 1000;
  const EPS = 0.005;

  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const fmt = v => (Math.abs(v) < EPS ? '-' : v.toFixed(2));

  const parseVal = v => {
    if (!v) return null;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('stringValue' in v) return v.stringValue;
    if ('nullValue' in v) return null;
    return null;
  };

  async function fetchCollection(name, fields) {
    const out = [];
    let token = '';
    do {
      const q = fields.map(f => 'mask.fieldPaths=' + encodeURIComponent(f)).join('&');
      const r = await fetch(`${BASE}/${name}?pageSize=1000&${q}${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
      if (!r.ok) throw new Error(`Firestore ${name}: HTTP ${r.status}`);
      const j = await r.json();
      (j.documents || []).forEach(d => {
        const o = { id: d.name.split('/').pop() };
        Object.keys(d.fields || {}).forEach(k => { o[k] = parseVal(d.fields[k]); });
        out.push(o);
      });
      token = j.nextPageToken || '';
    } while (token);
    return out;
  }

  async function loadData(force) {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (!force && c && Date.now() - c.ts < CACHE_TTL) return c;
    } catch (_) {}
    try {
      const [disp, otp] = await Promise.all([
        fetchCollection('dispozicije', ['kupac', 'broj', 'datum', 'ugovor', ...FIELDS]),
        fetchCollection('otpreme', ['disp_id', ...FIELDS]),
      ]);
      const data = { ts: Date.now(), disp, otp };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) {}
      return data;
    } catch (e) {
      // offline / greška: zadnji keš ma koliko star
      try {
        const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        if (c) { c.stale = true; return c; }
      } catch (_) {}
      throw e;
    }
  }

  // Čista funkcija: stanje po kupcu = zbir (dispozicija − otpreme vezane za nju), po sortimentu.
  function buildBalances(disp, otp) {
    const spent = new Map();
    otp.forEach(o => {
      if (!o.disp_id) return;
      const s = spent.get(o.disp_id) || {};
      FIELDS.forEach(f => { s[f] = (s[f] || 0) + (Number(o[f]) || 0); });
      spent.set(o.disp_id, s);
    });
    const kupci = new Map();
    disp.forEach(d => {
      const name = String(d.kupac || '').trim();
      if (!name) return;
      const k = kupci.get(name) || { kupac: name, bal: {}, orig: {}, items: [] };
      const sp = spent.get(d.id) || {};
      const item = { broj: d.broj, datum: d.datum, ugovor: d.ugovor, bal: {}, orig: {} };
      FIELDS.forEach(f => {
        const o = Number(d[f]) || 0;
        const b = o - (sp[f] || 0);
        item.orig[f] = o; item.bal[f] = b;
        k.orig[f] = (k.orig[f] || 0) + o;
        k.bal[f] = (k.bal[f] || 0) + b;
      });
      k.items.push(item);
      kupci.set(name, k);
    });
    const arr = [...kupci.values()];
    arr.forEach(k => {
      k.total = FIELDS.reduce((s, f) => s + k.bal[f], 0);
      k.items.sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
    });
    // kupci s ičim aktivnim (≠0) prvi, pa abecedno
    arr.sort((a, b) => ((Math.abs(b.total) > EPS || FIELDS.some(f => Math.abs(b.bal[f]) > EPS)) - (Math.abs(a.total) > EPS || FIELDS.some(f => Math.abs(a.bal[f]) > EPS))) || a.kupac.localeCompare(b.kupac, 'bs'));
    return arr;
  }

  const GRP = { C: ['tc', 'rud', 'cd', 'cc'], L: ['tl', 'fl', 'oc', 'od'] };
  const SORTS = { kol: 'Količina', star: 'Starost dispozicije', naziv: 'Naziv' };
  const DEF = { group: 'kupac', fil: 'sve', sort: 'kol', col: null, dir: 'desc', all: false, q: '' };

  const loadState = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem('disp_state') || '{}'), { q: '' }); } catch (_) { return Object.assign({}, DEF); } };
  const saveState = st => { try { localStorage.setItem('disp_state', JSON.stringify(st)); } catch (_) {} };

  const fieldsOf = fil => (fil === 'sve' ? FIELDS : GRP[fil] || [fil]);
  const dmy = d => (d ? String(d).slice(0, 10).split('-').reverse().join('.') : '—');
  const ageDays = d => (d ? Math.floor((Date.now() - new Date(d + 'T00:00:00').getTime()) / 864e5) : null);
  const ageChip = d => {
    const a = ageDays(d);
    if (a === null || isNaN(a)) return '<span class="disp-age">—</span>';
    const cls = a > 90 ? 'old' : a > 30 ? 'mid' : 'new';
    const txt = a >= 60 ? Math.round(a / 30) + ' mj.' : a + ' d';
    return `<span class="disp-age ${cls}" title="${dmy(d)}">${txt}</span>`;
  };
  // Zaglavlje koje se može kliknuti: sortira po koloni (klik opet = uzlazno/silazno)
  const sth = (st, key, col, label, cls) => {
    const on = st.sort === key && (key !== 'kol' || (st.col || null) === (col || null));
    const arrow = on ? (st.dir === 'asc' ? ' ▲' : ' ▼') : '';
    return `<th class="${cls || ''} disp-th ${on ? 'on' : ''}" data-sort="${key}" ${col ? `data-col="${col}"` : ''} title="Sortiraj">${label}${arrow}</th>`;
  };
  const cell = v => `<td class="num ${v < -EPS ? 'disp-neg' : Math.abs(v) < EPS ? 'zero' : ''}">${fmt(v)}</td>`;

  // Najstarija dispozicija s preostalom količinom u zadanim sortimentima (inače najstarija uopće)
  function oldestActive(items, fs) {
    const act = items.filter(it => fs.some(f => it.bal[f] > EPS));
    const src = act.length ? act : items;
    return src.reduce((m, it) => (it.datum && (!m || it.datum < m) ? it.datum : m), null);
  }

  function cmp(st, a, b) {
    const dir = st.dir === 'asc' ? 1 : -1;
    if (st.sort === 'naziv') return dir * a.name.localeCompare(b.name, 'bs');
    if (st.sort === 'star') {
      // "desc" = najstarije prvo; kupci bez datuma uvijek na kraju
      if (!a.oldest && !b.oldest) return 0;
      if (!a.oldest) return 1;
      if (!b.oldest) return -1;
      return -dir * a.oldest.localeCompare(b.oldest);
    }
    const av = st.col && a.cv ? a.cv[st.col] : a.val, bv = st.col && b.cv ? b.cv[st.col] : b.val;
    return dir * (av - bv);
  }

  function rowsFor(st, rows, fs) {
    const out = rows.map(k => {
      const val = fs.reduce((s, f) => s + k.bal[f], 0);
      const orig = fs.reduce((s, f) => s + k.orig[f], 0);
      return { k, name: k.kupac, val, orig, cv: k.bal, oldest: oldestActive(k.items, fs) };
    }).filter(r => (st.all ? r.orig !== 0 || Math.abs(r.val) > EPS : fs.some(f => Math.abs(r.k.bal[f]) > EPS)));
    const q = st.q.trim().toLowerCase();
    return out.filter(r => !q || r.name.toLowerCase().includes(q)).sort((a, b) => cmp(st, a, b));
  }

  function renderKpi(rows, fs) {
    const sum = fl => rows.reduce((s, k) => s + fl.reduce((t, f) => t + k.bal[f], 0), 0);
    const aktivni = rows.filter(k => fs.some(f => k.bal[f] > EPS)).length;
    let minus = 0, minusN = 0;
    rows.forEach(k => fs.forEach(f => { if (k.bal[f] < -EPS) { minus += k.bal[f]; minusN++; } }));
    const t = (lbl, val, cls, sub) => `<div class="disp-kpi ${cls || ''}"><div class="disp-kpi-l">${lbl}</div><div class="disp-kpi-v">${val}</div>${sub ? `<div class="disp-kpi-s">${sub}</div>` : ''}</div>`;
    return t('Preostalo (m³)', fmt(sum(fs)), 'main') + t('Četinari', fmt(sum(GRP.C)), 'c') + t('Lišćari', fmt(sum(GRP.L)), 'l') +
      t('Kupaca s dispozicijom', aktivni, '', 'sa preostalom količinom') +
      t('Prekoračeno', minusN ? fmt(minus) : '0', minusN ? 'bad' : '', minusN ? `${minusN} stavki u minusu` : 'nema minusa');
  }

  function renderTools(st) {
    const chip = (v, lbl) => `<button type="button" class="disp-chip ${st.fil === v ? 'on' : ''}" data-fil="${v}">${lbl}</button>`;
    return `<div class="disp-tools">
      <div class="disp-seg" role="group" aria-label="Grupisanje">
        <button type="button" class="${st.group === 'kupac' ? 'on' : ''}" data-group="kupac">👥 Po kupcima</button>
        <button type="button" class="${st.group === 'sortiment' ? 'on' : ''}" data-group="sortiment">🪵 Po sortimentima</button>
      </div>
      <div class="disp-chips" role="group" aria-label="Sortimenti">
        ${chip('sve', 'Svi')}${chip('C', 'Četinari')}${chip('L', 'Lišćari')}
        <span class="disp-sep"></span>${FIELDS.map(f => chip(f, LABELS[f])).join('')}
      </div>
      <div class="disp-sortbar">
        <label>Redoslijed <select id="disp-sort">${Object.keys(SORTS).map(k => `<option value="${k}" ${st.sort === k ? 'selected' : ''}>${SORTS[k]}</option>`).join('')}</select></label>
        <button type="button" class="kt-btn" id="disp-dir" title="Uzlazno / silazno">${st.dir === 'asc' ? '▲ Uzlazno' : '▼ Silazno'}</button>
        <input type="search" id="disp-q" class="disp-q" placeholder="🔍 Kupac..." value="${esc(st.q)}">
        <label class="disp-chk"><input type="checkbox" id="disp-all" ${st.all ? 'checked' : ''}> i bez preostalog</label>
      </div></div>`;
  }

  function detailItems(k, fs, onlyField) {
    const its = k.items.filter(it => fs.some(f => it.orig[f] !== 0 || Math.abs(it.bal[f]) > EPS));
    return its;
  }

  function renderByKupac(st, list, fs) {
    const head = `<tr>${sth(st, 'naziv', null, 'Kupac', 'ot-first')}${sth(st, 'star', null, 'Najstarija')}${fs.map(f => sth(st, 'kol', f, LABELS[f], 'num')).join('')}${sth(st, 'kol', null, 'Ukupno (m³)', 'num ot-total')}</tr>`;
    const body = list.map((r, i) => `
      <tr class="disp-row" data-i="${i}" tabindex="0">
        <td class="ot-first"><span class="disp-arr">▸</span> ${esc(r.name)} <span class="disp-n">${r.k.items.length}</span></td>
        <td>${ageChip(r.oldest)}</td>
        ${fs.map(f => cell(r.k.bal[f])).join('')}
        <td class="num ot-total ${r.val < -EPS ? 'disp-neg' : ''}">${fmt(r.val)}</td></tr>
      <tr class="disp-det hidden" data-for="${i}"><td colspan="${fs.length + 3}">${subTable(detailItems(r.k, fs), fs)}</td></tr>`).join('');
    const tot = fs.map(f => list.reduce((s, r) => s + r.k.bal[f], 0));
    const sum = `<tr class="sum-row"><td class="ot-first" colspan="2">UKUPNO PREOSTALO</td>${tot.map(cell).join('')}<td class="num ot-total">${fmt(tot.reduce((a, b) => a + b, 0))}</td></tr>`;
    return `<div class="ot-scroll"><table class="ot-table disp-table"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${sum}</tfoot></table></div>`;
  }

  function subTable(items, fs) {
    items = items.slice().sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
    return `<table class="disp-sub"><thead><tr><th>Dispozicija</th><th>Datum</th><th>Starost</th><th>Ugovor</th>${fs.map(f => `<th class="num">${LABELS[f]}</th>`).join('')}</tr></thead><tbody>
      ${items.map(it => `<tr><td>${esc(it.broj || '')}</td><td>${dmy(it.datum)}</td><td>${ageChip(it.datum)}</td><td>${esc(it.ugovor || '')}</td>${fs.map(f => it.orig[f] !== 0 || Math.abs(it.bal[f]) > EPS
        ? `<td class="num ${it.bal[f] < -EPS ? 'disp-neg' : ''}" title="uplaćeno ${it.orig[f].toFixed(2)}">${fmt(it.bal[f])}<small> / ${it.orig[f].toFixed(2)}</small></td>` : '<td class="num zero">-</td>').join('')}</tr>`).join('')}
      </tbody></table>`;
  }

  function renderBySortiment(st, rows, fs) {
    return '<div class="disp-secs">' + fs.map(f => {
      const list = rowsFor(Object.assign({}, st, { col: null }), rows, [f]);
      const tot = list.reduce((s, r) => s + r.val, 0);
      const cls = GRP.C.includes(f) ? 'c' : 'l';
      const max = Math.max(...list.map(r => Math.abs(r.val)), 1);
      const body = list.map((r, i) => `
        <tr class="disp-row" data-g="${f}" data-i="${i}" tabindex="0">
          <td class="ot-first"><span class="disp-arr">▸</span> ${esc(r.name)}</td>
          <td>${ageChip(r.oldest)}</td>
          <td class="num zero">${r.orig.toFixed(2)}</td>
          <td class="num disp-barcell ${r.val < -EPS ? 'disp-neg' : ''}"><span class="disp-bar-fill ${r.val < -EPS ? 'neg' : cls}" style="width:${Math.round(Math.abs(r.val) / max * 100)}%"></span><b>${fmt(r.val)}</b></td></tr>
        <tr class="disp-det hidden" data-for="${f}-${i}"><td colspan="4">${subTable(detailItems(r.k, [f]), [f])}</td></tr>`).join('');
      return `<section class="disp-sec ${cls}"><div class="disp-sec-h"><span class="disp-sec-t">${LABELS[f]}</span><span class="disp-sec-n">${list.length} kupaca</span><span class="disp-sec-v ${tot < -EPS ? 'disp-neg' : ''}">${fmt(tot)} m³</span></div>
        ${list.length ? `<div class="ot-scroll"><table class="ot-table disp-table"><thead><tr>${sth(st, 'naziv', null, 'Kupac', 'ot-first')}${sth(st, 'star', null, 'Najstarija')}<th class="num">Uplaćeno</th>${sth(st, 'kol', null, 'Preostalo (m³)', 'num')}</tr></thead><tbody>${body}</tbody></table></div>` : '<div class="ot-empty">Nema kupaca s ovim sortimentom.</div>'}</section>`;
    }).join('') + '</div>';
  }

  function render(box, data) {
    const st = box._st || (box._st = loadState());
    const rows = buildBalances(data.disp, data.otp);
    const fs = fieldsOf(st.fil);
    box._rows = rows; box._data = data;
    box.querySelector('#disp-kpi').innerHTML = renderKpi(rows, fs);
    box.querySelector('#disp-toolbox').innerHTML = renderTools(st);
    paint(box);
    const when = new Date(data.ts).toLocaleString('bs-BA', { dateStyle: 'short', timeStyle: 'short' });
    box.querySelector('#disp-meta').textContent = `Stanje na ${when}${data.stale ? ' (keš — nema veze)' : ''} · minus = prekoračena dispozicija`;
  }

  function paint(box) {
    const st = box._st, fs = fieldsOf(st.fil), rows = box._rows;
    const out = box.querySelector('#disp-out');
    if (st.group === 'sortiment') out.innerHTML = renderBySortiment(st, rows, fs);
    else {
      const list = rowsFor(st, rows, fs);
      out.innerHTML = list.length ? renderByKupac(st, list, fs) : '<div class="ot-empty">Nema dispozicija sa preostalom količinom.</div>';
      out._list = list;
    }
    box.querySelector('#disp-kpi').innerHTML = renderKpi(rows, fs);
  }

  function bind(box) {
    if (box._bound) return;
    box._bound = true;
    const upd = (rerenderTools) => { saveState(box._st); if (rerenderTools) box.querySelector('#disp-toolbox').innerHTML = renderTools(box._st); paint(box); };
    box.addEventListener('click', e => {
      const t = e.target;
      const th = t.closest('.disp-th');
      if (th) {
        const key = th.dataset.sort, col = th.dataset.col || null, S = box._st;
        if (S.sort === key && (key !== 'kol' || (S.col || null) === col)) S.dir = S.dir === 'asc' ? 'desc' : 'asc';
        else { S.sort = key; S.col = key === 'kol' ? col : null; S.dir = key === 'naziv' ? 'asc' : 'desc'; }
        return upd(true);
      }
      const g = t.closest('[data-group]'); if (g) { box._st.group = g.dataset.group; return upd(true); }
      const c = t.closest('[data-fil]'); if (c) { box._st.fil = c.dataset.fil; if (box._st.col && !fieldsOf(box._st.fil).includes(box._st.col)) box._st.col = null; return upd(true); }
      if (t.closest('#disp-dir')) { box._st.dir = box._st.dir === 'asc' ? 'desc' : 'asc'; return upd(true); }
      const tr = t.closest('.disp-row');
      if (tr) {
        const key = tr.dataset.g ? `${tr.dataset.g}-${tr.dataset.i}` : tr.dataset.i;
        const det = box.querySelector(`.disp-det[data-for="${key}"]`);
        if (!det) return;
        const open = det.classList.toggle('hidden') === false;
        tr.querySelector('.disp-arr').textContent = open ? '▾' : '▸';
      }
    });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('disp-row')) e.target.click(); });
    box.addEventListener('change', e => {
      if (e.target.id === 'disp-sort') { box._st.sort = e.target.value; box._st.col = null; upd(true); }
      if (e.target.id === 'disp-all') { box._st.all = e.target.checked; upd(false); }
    });
    box.addEventListener('input', e => { if (e.target.id === 'disp-q') { box._st.q = e.target.value; paint(box); } });
  }

  window.dispozicijeInit = async function (force) {
    const box = document.getElementById('disp-panel');
    if (!box) return;
    const out = box.querySelector('#disp-out');
    out.innerHTML = '<div class="ot-empty">⏳ Učitavam dispozicije...</div>';
    try {
      const data = await loadData(!!force);
      render(box, data);
      bind(box);
      try { localStorage.setItem('disp_open', '1'); } catch (_) {}
    } catch (e) {
      console.warn('[Dispozicije]', e);
      out.innerHTML = `<div class="ot-empty err">Dispozicije trenutno nisu dostupne (${esc(e.message)}). Ostatak aplikacije radi normalno.</div>`;
    }
  };

  window._dispBuildBalances = buildBalances;
  window._dispLoadData = loadData; // početna (pocetna-v2.js) čita stanje bez otvaranja panela
})();
