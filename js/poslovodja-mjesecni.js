// js/poslovodja-mjesecni.js — Poslovođa → Mjesečni izvještaj (primači / otpremači).
// Tabele se uklapaju u širinu ekrana (font se smanjuje do 9px); na telefonu se
// umjesto tabele prikazuju kartice po radniku sa sortimentima koji imaju količinu.
(function () {
  'use strict';
  const MJ = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Juni', 'Juli', 'August', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
  const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(s) : String(s));
  const f2 = v => (v > 0 ? v.toFixed(2) : '-');

  function classify(names) {
    const info = names.map(n => {
      const c = typeof sortimentColClass === 'function' ? sortimentColClass(n) : '';
      return { n, c, total: /is-total/.test(c), grand: /col-sveukupno/.test(c), cet: /col-cetinari/.test(c), lis: /col-liscari/.test(c) };
    });
    return {
      info,
      iC: info.findIndex(i => i.cet && i.total),
      iL: info.findIndex(i => i.lis && i.total),
      iG: info.findIndex(i => i.grand),
    };
  }

  // Font tabele raste/opada s dostupnom širinom (17px → 12px). Ako ni pri 12px ne stane,
  // cijeli prikaz prelazi u mrežu kartica po radniku (a ne smanjivanje tabele).
  function fitTables(root) {
    root.classList.remove('pm-cards-mode');
    let fail = false, measured = 0;
    root.querySelectorAll('.pm-table').forEach(t => {
      const wrap = t.parentElement;
      if (!wrap || !t.offsetParent) return;
      measured++;
      let fs = 17;
      t.style.fontSize = fs + 'px';
      while (t.scrollWidth > wrap.clientWidth + 1 && fs > 12) { fs -= 0.5; t.style.fontSize = fs + 'px'; }
      if (t.scrollWidth > wrap.clientWidth + 1) fail = true;
    });
    if (fail && measured) root.classList.add('pm-cards-mode');
  }
  let _rt = null;
  window.addEventListener('resize', () => {
    clearTimeout(_rt);
    _rt = setTimeout(() => { const c = document.getElementById('poslovodja-mjesecni-content'); if (c && !c.classList.contains('hidden')) ['posl-mj-primaci-container', 'posl-mj-otpremaci-container'].forEach(id => { const b = document.getElementById(id); if (b && b.offsetParent) fitTables(b); }); }, 120);
  });

  function worker(w, cls) {
    const v = w.sortimentiVrijednosti || [];
    const tot = cls.iG >= 0 ? v[cls.iG] || 0 : (v[v.length - 1] || 0);
    return { naziv: w.naziv, v, tot, c: cls.iC >= 0 ? v[cls.iC] || 0 : 0, l: cls.iL >= 0 ? v[cls.iL] || 0 : 0 };
  }

  // kind: 'primaci' | 'otpremaci'
  window.renderPoslovodjaMjesecni = function (data, month, year, boxId, kind) {
    const box = document.getElementById(boxId);
    if (!box) return;
    const radilista = (data && data.radilista) || [];
    if (!radilista.length) {
      box.innerHTML = `<div class="ot-empty">Nema podataka za ${MJ[month]} ${year} na vašim radilištima.</div>`;
      return;
    }
    const names = data.sortimentiNazivi || [];
    const cls = classify(names);
    const label = kind === 'primaci' ? 'Primač' : 'Otpremač';
    const groups = radilista.map(r => {
      const ws = (r[kind] || []).map(w => worker(w, cls)).sort((a, b) => b.tot - a.tot);
      return { naziv: r.naziv, ws, tot: ws.reduce((s, w) => s + w.tot, 0), c: ws.reduce((s, w) => s + w.c, 0), l: ws.reduce((s, w) => s + w.l, 0) };
    });
    const T = groups.reduce((s, g) => s + g.tot, 0), C = groups.reduce((s, g) => s + g.c, 0), L = groups.reduce((s, g) => s + g.l, 0);
    const all = groups.flatMap(g => g.ws.map(w => ({ ...w, rad: g.naziv })));
    const top = all.slice().sort((a, b) => b.tot - a.tot)[0];
    const kpi = (l, v, c, s) => `<div class="pm-kpi ${c || ''}"><div class="pm-kpi-l">${l}</div><div class="pm-kpi-v">${v}</div>${s ? `<div class="pm-kpi-s">${s}</div>` : ''}</div>`;
    let html = `<div class="pm-kpis">${kpi('Ukupno', T.toFixed(2) + ' m³', 'main', MJ[month] + ' ' + year)}${kpi('Četinari', C.toFixed(2), 'c', T ? Math.round(C / T * 100) + '%' : '')}${kpi('Lišćari', L.toFixed(2), 'l', T ? Math.round(L / T * 100) + '%' : '')}${kpi(kind === 'primaci' ? 'Primača' : 'Otpremača', all.length, '', groups.length + ' radilišta')}${top ? kpi('Najjači', esc(top.naziv), '', top.tot.toFixed(2) + ' m³') : ''}</div>`;

    html += groups.map((g, gi) => {
      const pc = g.tot ? Math.round(g.c / g.tot * 100) : 0;
      const rows = g.ws.map(w => `<tr><td class="ot-first">${esc(w.naziv)}</td>${w.v.map((x, j) => `<td class="num ${cls.info[j].c} ${x > 0 ? '' : 'zero'}">${f2(x)}</td>`).join('')}</tr>`).join('');
      const sums = names.map((_, j) => g.ws.reduce((s, w) => s + (w.v[j] || 0), 0));
      const cards = g.ws.map(w => {
        const chips = w.v.map((x, j) => (x > 0 && !cls.info[j].total && !cls.info[j].grand) ? `<span class="pm-chip ${cls.info[j].cet ? 'c' : 'l'}">${esc(names[j])} <b>${x.toFixed(2)}</b></span>` : '').join('');
        const wp = w.tot ? Math.round(w.c / w.tot * 100) : 0;
        return `<div class="pm-wk"><div class="pm-wk-h"><span class="pm-wk-n">${esc(w.naziv)}</span><b>${w.tot.toFixed(2)} m³</b></div>
          <div class="pm-split" title="Četinari ${w.c.toFixed(2)} · Lišćari ${w.l.toFixed(2)}"><i class="c" style="width:${wp}%"></i><i class="l" style="width:${100 - wp}%"></i></div>
          <div class="pm-chips">${chips || '<span class="pm-none">bez količine</span>'}</div></div>`;
      }).join('');
      return `<details class="pm-rad" ${gi === 0 ? 'open' : ''}>
        <summary><span class="sz-arrow">▶</span><span class="pm-rad-n">🏗️ ${esc(g.naziv)}</span><span class="pm-rad-s">${g.ws.length} ${kind === 'primaci' ? 'primača' : 'otpremača'}</span>
          <span class="pm-split pm-split-s" title="Četinari ${pc}%"><i class="c" style="width:${pc}%"></i><i class="l" style="width:${100 - pc}%"></i></span><b>${g.tot.toFixed(2)} m³</b></summary>
        <div class="pm-body">
          <div class="pm-wrap"><table class="ot-table pm-table"><thead><tr><th class="ot-first">${label}</th>${names.map((n, j) => `<th class="num ${cls.info[j].c}">${esc(n)}</th>`).join('')}</tr></thead>
            <tbody>${rows}<tr class="sum-row"><td class="ot-first">UKUPNO</td>${sums.map((x, j) => `<td class="num ${cls.info[j].c} ${x > 0 ? '' : 'zero'}">${f2(x)}</td>`).join('')}</tr></tbody></table></div>
          <div class="pm-cards">${cards}</div>
        </div></details>`;
    }).join('');
    box.innerHTML = html;
    box.querySelectorAll('table.pm-table').forEach(t => { if (typeof otSortimentiTabela === 'function') otSortimentiTabela(t); });
    box.querySelectorAll('details.pm-rad').forEach(d => d.addEventListener('toggle', () => d.open && fitTables(box)));
    box.onclick = e => { if (e.target.closest('.sz-allcols')) setTimeout(() => fitTables(box), 30); };
    requestAnimationFrame(() => fitTables(box));
  };
})();
