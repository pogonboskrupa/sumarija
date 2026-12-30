// js/arhiva-mod.js — pregled arhivirane godine (faza 2 arhive).
// Učitava se SINHRONO u <head>, prije svih ostalih skripti.
//
// Mod arhive je zasebna "sesija" stranice (sessionStorage, po tabu): izbor godine
// ponovo učita aplikaciju, i tada:
//  - "danas" je zamrznut na 31.12. arhivirane godine (new Date() bez argumenata),
//    pa SVI postojeći prikazi (tekući mjesec, zadnjih 5 dana, godina u zahtjevima)
//    rade za tu godinu bez izmjena po prikazima. Date.now() ostaje stvarno vrijeme
//    (mjerenja i TTL keša).
//  - svaki API zahtjev nosi arhiva=<GODINA> (buildApiUrl), backend čita fajl arhive;
//  - keš podataka (localStorage cache_* i IDB blob_*) ide pod prefiks arh<GODINA>:,
//    da se arhiva i živa godina nikad ne pomiješaju u offline kešu;
//  - nema sinhronizacije ni auto-osvježavanja, a tabovi za unos su sakriveni.
// Povratak na živu godinu: arhivaPostavi(null).
(function () {
  'use strict';
  var KEY = 'sumarija_arhiva_godina';
  var RealDate = Date;
  var TEKUCA = new RealDate().getFullYear();
  var Y = null;
  try { Y = parseInt(sessionStorage.getItem(KEY), 10) || null; } catch (e) { /* privatni mod */ }
  // Bez sačuvane prijave (odjava u drugom tabu) arhiva se napušta: prijava ide na živu godinu
  var prijavljen = true;
  try { prijavljen = !!localStorage.getItem('sumarija_user'); } catch (e) {}
  if (Y && (Y >= TEKUCA || !prijavljen)) {
    Y = null;
    try { sessionStorage.removeItem(KEY); } catch (e) {}
  }

  window.ARHIVA_GODINA = Y;
  window.ARHIVA_TEKUCA_GODINA = TEKUCA;

  window.arhivaPostavi = function (g) {
    try {
      if (g && +g < TEKUCA) sessionStorage.setItem(KEY, String(+g));
      else sessionStorage.removeItem(KEY);
    } catch (e) {}
    location.reload();
  };

  // Tabovi koji pišu podatke ili prikazuju samo živo stanje
  var SAKRIVENI = ['add-sjeca', 'add-otprema', 'my-sjece', 'my-otpreme', 'pending-unosi', 'poslovodja-unosi', 'poslovodja-preklasiranje',
    'kubikator', 'sihtarica-primac', 'sihtarica-otpremac', 'godisnji-plan',
    'karta-odjela', 'primac-mapa', 'otpremac-mapa', 'poslovodja-mapa'];
  window.arhivaFiltrirajTabove = function (tabovi) {
    if (!window.ARHIVA_GODINA) return tabovi;
    var t = tabovi.filter(function (x) { return SAKRIVENI.indexOf(x.id) === -1; });
    if (t.length && !t.some(function (x) { return x.active; })) t[0].active = true;
    return t;
  };

  if (!Y) return;

  // 1) Zamrznut "danas": 31.12. arhivirane godine
  var zamrznuto = new RealDate(Y, 11, 31, 20, 0, 0).getTime();
  class ArhivaDate extends RealDate {
    constructor() {
      if (arguments.length === 0) super(zamrznuto);
      else super(...arguments);
    }
  }
  window.Date = ArhivaDate;

  // 2) Odvojen keš podataka u localStorage
  var P = 'arh' + Y + ':';
  var jePodatak = function (k) {
    return typeof k === 'string' && (k.indexOf('cache_') === 0 || k === 'manifest' || k.indexOf('manifest_') === 0 ||
      k === 'sumarija_last_full_refresh');
  };
  var sp = Storage.prototype, g0 = sp.getItem, s0 = sp.setItem, r0 = sp.removeItem;
  var ls = null;
  try { ls = window.localStorage; } catch (e) {}
  var kljuc = function (st, k) { return st === ls && jePodatak(k) ? P + k : k; };
  sp.getItem = function (k) { return g0.call(this, kljuc(this, k)); };
  sp.setItem = function (k, v) { return s0.call(this, kljuc(this, k), v); };
  sp.removeItem = function (k) { return r0.call(this, kljuc(this, k)); };

  document.addEventListener('DOMContentLoaded', function () {
    // 3) Odvojen IDB keš velikih lista (primke/otpreme)
    var idb = window.IDBHelper;
    if (idb && idb.getMeta && idb.setMeta) {
      var gm = idb.getMeta, sm = idb.setMeta;
      var ik = function (k) { return typeof k === 'string' && k.indexOf('blob_') === 0 ? P + k : k; };
      idb.getMeta = function (k) { return gm.call(idb, ik(k)); };
      idb.setMeta = function (k, v) { return sm.call(idb, ik(k), v); };
    }
    // 4) Traka arhive
    document.body.classList.add('arhiva-mod');
    var traka = document.createElement('div');
    traka.id = 'arhiva-traka';
    traka.className = 'arhiva-traka';
    traka.innerHTML = '<span>📦 <b>ARHIVA ' + Y + '</b> — samo pregled · prikaz kao na dan 31.12.' + Y + '.</span>' +
      '<button type="button" onclick="arhivaPostavi(null)">↩ Nazad na ' + TEKUCA + '</button>';
    var app = document.getElementById('app-screen');
    if (app) app.insertBefore(traka, app.firstChild);
    else document.body.insertBefore(traka, document.body.firstChild);
  });
})();

// ---------- Izbor godine (modal iz korisničkog menija) ----------
(function () {
  'use strict';
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var jeAdmin = function () {
    try { return typeof currentUser !== 'undefined' && currentUser && String(currentUser.type || '').toLowerCase() === 'admin'; }
    catch (e) { return false; }
  };
  var api = function (path, params) {
    return fetch(buildApiUrl(path, params || {})).then(function (r) { return r.json(); });
  };

  function zatvori() {
    var m = document.getElementById('arhiva-modal');
    if (m) m.remove();
  }

  function modal(html) {
    zatvori();
    var m = document.createElement('div');
    m.id = 'arhiva-modal';
    m.className = 'arhiva-modal';
    m.innerHTML = '<div class="arhiva-box" role="dialog" aria-label="Arhiva godina"><button type="button" class="arhiva-x" aria-label="Zatvori">✕</button><div id="arhiva-body">' + html + '</div></div>';
    m.addEventListener('click', function (e) { if (e.target === m || e.target.classList.contains('arhiva-x')) zatvori(); });
    document.body.appendChild(m);
  }

  function setBody(html) {
    var b = document.getElementById('arhiva-body');
    if (b) b.innerHTML = html;
  }

  function f0(v) { return Math.round(+v || 0).toLocaleString('de-DE'); }

  function render(lista, status) {
    var Y = window.ARHIVA_GODINA, T = window.ARHIVA_TEKUCA_GODINA;
    var h = '<h3>📦 Arhiva godina</h3><p class="arhiva-sub">Izaberite godinu za pregled. Arhiva je samo za čitanje.</p><div class="arhiva-lista">';
    h += '<div class="arhiva-red' + (!Y ? ' on' : '') + '"><div><b>' + T + '</b> <span class="arhiva-tag zivo">živa</span></div>' +
      (Y ? '<button type="button" data-g="">Otvori</button>' : '<span class="arhiva-tag">prikazano</span>') + '</div>';
    lista.forEach(function (a) {
      h += '<div class="arhiva-red' + (Y === a.godina ? ' on' : '') + '"><div><b>' + a.godina + '</b> <span class="arhiva-tag">arhiva</span>' +
        (a.provjeraOk ? '' : ' <span class="arhiva-tag upoz" title="Zbirovi se ne slažu sa INDEKS-om — vidi ARHIVA_INFO">⚠️ provjera</span>') +
        '<div class="arhiva-meta">sječa ' + f0(a.sjeca) + ' m³ · otprema ' + f0(a.otprema) + ' m³ · napravljeno ' + esc(a.datum) + '</div></div>' +
        (Y === a.godina ? '<span class="arhiva-tag">prikazano</span>' : '<button type="button" data-g="' + a.godina + '">Otvori</button>') + '</div>';
    });
    h += '</div>';
    if (!lista.length) h += '<p class="arhiva-sub">Još nema arhiviranih godina.' + (status && status.autoExport ? ' Arhiva ' + T + ' pravi se automatski ' + esc(status.autoExport) + '.' : '') + '</p>';

    if (status && jeAdmin() && !Y) {
      h += '<div class="arhiva-admin"><h4>Admin</h4>';
      if (status.radi && status.job) {
        h += '<p>⏳ Export ' + status.job.godina + ' u toku: ' + status.job.obradjeno + ' / ' + status.job.ukupno + ' fajlova odjela…</p>';
      } else {
        var prosla = T - 1;
        var ima = lista.some(function (a) { return a.godina === prosla; });
        h += '<p class="arhiva-sub">Automatski export: ' + esc(status.autoExport || '—') + '.</p>';
        h += '<button type="button" class="arhiva-exp" data-exp="' + prosla + '">' + (ima ? '🔁 Ponovi export ' : '📦 Napravi arhivu ') + prosla + '</button>';
      }
      h += '</div>';
    }
    setBody(h);
    var b = document.getElementById('arhiva-body');
    b.querySelectorAll('button[data-g]').forEach(function (btn) {
      btn.addEventListener('click', function () { window.arhivaPostavi(btn.getAttribute('data-g') || null); });
    });
    var ex = b.querySelector('button[data-exp]');
    if (ex) ex.addEventListener('click', function () {
      var g = ex.getAttribute('data-exp');
      if (!confirm('Pokrenuti export arhive ' + g + '? Traje nekoliko minuta i radi u pozadini; rezultat stiže emailom.')) return;
      ex.disabled = true;
      ex.textContent = '⏳ Pokrećem…';
      api('arhiva-export', { year: g }).then(function (r) {
        if (r && r.success) otvori();
        else { ex.disabled = false; ex.textContent = 'Greška: ' + ((r && r.error) || 'nepoznato'); }
      }).catch(function () { ex.disabled = false; ex.textContent = 'Greška veze — pokušaj ponovo'; });
    });
  }

  function otvori() {
    if (typeof closeUserMenu === 'function') { try { closeUserMenu(); } catch (e) {} }
    if (!document.getElementById('arhiva-modal')) modal('<p class="arhiva-sub">⏳ Učitavam arhive…</p>');
    var admin = jeAdmin() && !window.ARHIVA_GODINA;
    Promise.all([
      api('arhiva-godine'),
      admin ? api('arhiva-status').catch(function () { return null; }) : Promise.resolve(null)
    ]).then(function (res) {
      var l = res[0];
      if (!l || !l.success) {
        setBody('<h3>📦 Arhiva godina</h3><p class="arhiva-sub">Arhiva još nije dostupna na serveru (potreban je deploy nove verzije Apps Scripta).</p>');
        return;
      }
      render(l.arhive || [], res[1] && res[1].success ? res[1] : null);
    }).catch(function () {
      setBody('<h3>📦 Arhiva godina</h3><p class="arhiva-sub">Nema veze sa serverom.</p>');
    });
  }

  window.otvoriArhivuGodina = otvori;
})();
