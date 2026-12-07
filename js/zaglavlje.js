// js/zaglavlje.js — status osvježavanja podataka u zaglavlju ("Osvježeno 07:38").
// Samo čita vrijeme zadnjeg punog osvježavanja; sam klik (ažuriranje) radi checkForNewData.
(function () {
  'use strict';
  function update() {
    const el = document.getElementById('cloud-sync-label');
    const btn = document.getElementById('check-data-btn');
    if (!el) return;
    let ts = 0;
    try { ts = parseInt(localStorage.getItem('sumarija_last_full_refresh') || '0', 10); } catch (_) {}
    if (!ts) { el.textContent = 'Ažuriraj'; return; }
    const d = new Date(ts);
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const same = d.toDateString() === new Date().toDateString();
    el.textContent = 'Osvježeno ' + (same ? hm : String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '. ' + hm);
    if (btn) btn.title = 'Klik: ažuriraj podatke. Zadnje osvježavanje: ' + d.toLocaleString('bs-BA');
  }
  document.addEventListener('DOMContentLoaded', () => { update(); setInterval(update, 20000); });
  window.addEventListener('focus', update);
  window.updateZaglavljeStatus = update;
})();
