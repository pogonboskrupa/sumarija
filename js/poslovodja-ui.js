// ========== POSLOVOĐA: zajednički elementi prikaza ==========
// "Vaša radilišta": kod svuda postavlja tekst odvojen zarezima u span.posl-rad-v; ovdje se on
// prikazuje kao oznake (chips), pa traka zauzima jedan red umjesto velike kutije.
(function () {
    'use strict';
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    function uChips(el) {
        var txt = el.textContent.trim();
        if (!txt || el.querySelector('.posl-chip')) return;
        obs.disconnect();
        el.innerHTML = txt.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
            .map(function (s) { return '<span class="posl-chip">' + esc(s) + '</span>'; }).join('');
        watch();
    }
    function sve() { document.querySelectorAll('.posl-rad-v').forEach(uChips); }

    var obs = new MutationObserver(function (list) {
        list.forEach(function (m) {
            var el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
            var v = el && el.closest && el.closest('.posl-rad-v');
            if (v) uChips(v);
        });
    });
    function watch() {
        document.querySelectorAll('.posl-rad-v').forEach(function (el) {
            obs.observe(el, { childList: true, characterData: true, subtree: true });
        });
    }
    document.addEventListener('DOMContentLoaded', function () { watch(); sve(); });
})();
