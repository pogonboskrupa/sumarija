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

  const cell = v => `<td class="num ${v < -EPS ? 'disp-neg' : Math.abs(v) < EPS ? 'zero' : ''}">${fmt(v)}</td>`;

  function render(box, data) {
    const rows = buildBalances(data.disp, data.otp);
    const showAll = box.querySelector('#disp-all') && box.querySelector('#disp-all').checked;
    const list = rows.filter(k => showAll || FIELDS.some(f => Math.abs(k.bal[f]) > EPS));
    const tot = {};
    FIELDS.forEach(f => { tot[f] = list.reduce((s, k) => s + k.bal[f], 0); });
    const when = new Date(data.ts).toLocaleString('bs-BA', { dateStyle: 'short', timeStyle: 'short' });
    const head = `<tr><th class="ot-first">Kupac</th>${FIELDS.map(f => `<th class="num">${LABELS[f]}</th>`).join('')}<th class="num ot-total">Ukupno (m³)</th></tr>`;
    const body = list.map((k, i) => `
      <tr class="disp-row" data-i="${i}" tabindex="0">
        <td class="ot-first"><span class="disp-arr">▸</span> ${esc(k.kupac)} <span class="disp-n">${k.items.length}</span></td>
        ${FIELDS.map(f => cell(k.bal[f])).join('')}
        <td class="num ot-total ${k.total < -EPS ? 'disp-neg' : ''}">${fmt(k.total)}</td>
      </tr>
      <tr class="disp-det hidden" data-for="${i}"><td colspan="${FIELDS.length + 2}">
        <table class="disp-sub"><thead><tr><th>Dispozicija</th><th>Datum</th><th>Ugovor</th>${FIELDS.map(f => `<th class="num">${LABELS[f]}</th>`).join('')}</tr></thead><tbody>
        ${k.items.map(it => `<tr><td>${esc(it.broj || '')}</td><td>${esc(it.datum || '')}</td><td>${esc(it.ugovor || '')}</td>${FIELDS.map(f => it.orig[f] > 0 || Math.abs(it.bal[f]) > EPS
          ? `<td class="num ${it.bal[f] < -EPS ? 'disp-neg' : ''}" title="uplaćeno ${it.orig[f].toFixed(2)}">${fmt(it.bal[f])}<small> / ${it.orig[f].toFixed(2)}</small></td>` : '<td class="num zero">-</td>').join('')}</tr>`).join('')}
        </tbody></table></td></tr>`).join('');
    const sum = `<tr class="sum-row"><td class="ot-first">UKUPNO PREOSTALO</td>${FIELDS.map(f => cell(tot[f])).join('')}<td class="num ot-total">${fmt(FIELDS.reduce((s, f) => s + tot[f], 0))}</td></tr>`;
    box.querySelector('#disp-out').innerHTML = list.length
      ? `<div class="ot-scroll"><table class="ot-table disp-table"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${sum}</tfoot></table></div>`
      : '<div class="ot-empty">Nema dispozicija sa preostalom količinom.</div>';
    box.querySelector('#disp-meta').textContent = `Stanje na ${when}${data.stale ? ' (keš — nema veze)' : ''} · minus = prekoračena dispozicija`;
    box._lastData = data;
  }

  window.dispozicijeInit = async function (force) {
    const box = document.getElementById('disp-panel');
    if (!box) return;
    const out = box.querySelector('#disp-out');
    out.innerHTML = '<div class="ot-empty">⏳ Učitavam dispozicije...</div>';
    try {
      const data = await loadData(!!force);
      render(box, data);
      try { localStorage.setItem('disp_open', '1'); } catch (_) {}
      if (!box._bound) {
        box._bound = true;
        const toggle = e => {
          const tr = e.target.closest('.disp-row');
          if (!tr) return;
          const det = box.querySelector(`.disp-det[data-for="${tr.dataset.i}"]`);
          const open = det.classList.toggle('hidden') === false;
          tr.querySelector('.disp-arr').textContent = open ? '▾' : '▸';
        };
        box.addEventListener('click', toggle);
        box.addEventListener('keydown', e => { if (e.key === 'Enter') toggle(e); });
        box.querySelector('#disp-all').addEventListener('change', () => box._lastData && render(box, box._lastData));
      }
    } catch (e) {
      console.warn('[Dispozicije]', e);
      out.innerHTML = `<div class="ot-empty err">Dispozicije trenutno nisu dostupne (${esc(e.message)}). Ostatak aplikacije radi normalno.</div>`;
    }
  };

  window._dispBuildBalances = buildBalances; // za testove
})();
