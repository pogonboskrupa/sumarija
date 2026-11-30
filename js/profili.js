// ========== PREBACIVANJE PROFILA (zajednički desktop) ==========
// Samo korisnici iz SUMARIJA_CONFIG.PROFILI_PREBACIVANJE, samo na desktop ekranu. Profil (korisničko ime,
// šifra, podaci o korisniku) pamti se lokalno nakon prve uspješne prijave; kasnije je prebacivanje jedan klik.
(function () {
    'use strict';
    var KEY = 'sumarija_profili';
    var PENDING = 'sumarija_prijavi_profil';

    function dozvoljeni() {
        var c = (window.SUMARIJA_CONFIG && window.SUMARIJA_CONFIG.PROFILI_PREBACIVANJE) || [];
        return c.map(function (x) { return String(x).toLowerCase(); });
    }
    function jeDozvoljen(username) { return dozvoljeni().indexOf(String(username || '').toLowerCase()) > -1; }
    function jeDesktop() {
        return document.body.classList.contains('is-desktop-screen') || ((window.screen && window.screen.width) || 0) >= 1024;
    }
    function ucitaj() {
        try { var l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; }
    }
    function snimi(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (_) {} }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    window.saveProfil = function (user, pass) {
        if (!user || !jeDesktop() || !jeDozvoljen(user.username)) return;
        var l = ucitaj().filter(function (p) { return p.username.toLowerCase() !== String(user.username).toLowerCase(); });
        l.push({ username: user.username, fullName: user.fullName || user.username, pass: pass, user: user });
        snimi(l);
    };
    window.findProfil = function (username, pass) {
        var u = String(username || '').toLowerCase();
        var p = ucitaj().filter(function (x) { return x.username.toLowerCase() === u && x.pass === pass; })[0];
        return p || null;
    };
    function profili() { return jeDesktop() ? ucitaj().filter(function (p) { return jeDozvoljen(p.username); }) : []; }

    // Brza prijava na ekranu za prijavu: veliko dugme po sačuvanom profilu
    window.renderBrzaPrijava = function () {
        var form = document.getElementById('login-form');
        if (!form) return;
        var box = document.getElementById('brza-prijava');
        var l = profili();
        if (!l.length) { if (box) box.remove(); return; }
        if (!box) { box = document.createElement('div'); box.id = 'brza-prijava'; form.parentNode.insertBefore(box, form); }
        box.innerHTML = '<div class="pf-label">Brza prijava</div>' + l.map(function (p) {
            return '<button type="button" class="pf-btn" data-u="' + esc(p.username) + '">👤 ' + esc(p.fullName) + '</button>';
        }).join('') + '<div class="pf-ili">ili se prijavite ručno</div>';
        box.querySelectorAll('.pf-btn').forEach(function (b) { b.onclick = function () { prijavi(b.dataset.u); }; });
    };

    function prijavi(username, pass) {
        var l = ucitaj();
        var p = l.filter(function (x) { return x.username.toLowerCase() === String(username).toLowerCase(); })[0];
        var sifra = pass || (p && p.pass) || '';
        document.getElementById('username').value = username;
        document.getElementById('password').value = sifra;
        var f = document.getElementById('login-form');
        if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event('submit', { cancelable: true }));
    }

    // Prebacivanje iz aplikacije: čista odjava + ponovno učitavanje (bez ostataka prikaza prethodnog korisnika);
    // keš se ne briše jer poslovođe dijele vlasnika keša.
    function prebaci(username, pass) {
        try { sessionStorage.setItem(PENDING, JSON.stringify({ u: username, p: pass || '' })); } catch (_) {}
        localStorage.removeItem('sumarija_user');
        localStorage.removeItem('sumarija_pass');
        location.reload();
    }

    window.osvjeziMeniProfila = function () {
        var b = document.getElementById('switch-profile-btn');
        if (!b) return;
        var u = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.username : '';
        b.style.display = (jeDesktop() && jeDozvoljen(u)) ? '' : 'none';
    };

    window.otvoriPromjenuProfila = function () {
        var dd = document.getElementById('user-menu-dropdown'); if (dd) dd.classList.remove('show');
        var m = document.getElementById('pf-modal');
        if (!m) {
            m = document.createElement('div'); m.id = 'pf-modal'; m.className = 'pf-modal';
            m.addEventListener('click', function (e) { if (e.target === m) m.classList.remove('show'); });
            document.body.appendChild(m);
        }
        var trenutni = (typeof currentUser !== 'undefined' && currentUser) ? String(currentUser.username).toLowerCase() : '';
        var l = profili();
        m.innerHTML = '<div class="pf-card"><div class="pf-head"><b>👥 Promijeni profil</b><button type="button" class="pf-x" aria-label="Zatvori">✕</button></div>' +
            (l.length ? l.map(function (p) {
                var on = p.username.toLowerCase() === trenutni;
                return '<div class="pf-red"><button type="button" class="pf-btn' + (on ? ' on' : '') + '" data-u="' + esc(p.username) + '"' + (on ? ' disabled' : '') + '>' +
                    (on ? '✅ ' : '👤 ') + esc(p.fullName) + (on ? ' (prijavljen)' : '') + '</button>' +
                    (on ? '' : '<button type="button" class="pf-rm" data-rm="' + esc(p.username) + '" title="Ukloni profil s ovog računara">✕</button>') + '</div>';
            }).join('') : '<p class="pf-prazno">Nema sačuvanih profila.</p>') +
            '<details class="pf-dodaj"><summary>➕ Dodaj profil</summary>' +
            '<input type="text" id="pf-user" placeholder="Korisničko ime" autocomplete="off">' +
            '<input type="password" id="pf-pass" placeholder="Šifra" autocomplete="off">' +
            '<div id="pf-err" class="pf-err" style="display:none"></div>' +
            '<button type="button" id="pf-add" class="pf-btn">Dodaj i prebaci</button></details></div>';
        m.querySelector('.pf-x').onclick = function () { m.classList.remove('show'); };
        m.querySelectorAll('.pf-btn[data-u]').forEach(function (b) { b.onclick = function () { prebaci(b.dataset.u); }; });
        m.querySelectorAll('.pf-rm').forEach(function (b) {
            b.onclick = function () {
                snimi(ucitaj().filter(function (p) { return p.username.toLowerCase() !== b.dataset.rm.toLowerCase(); }));
                window.otvoriPromjenuProfila();
            };
        });
        m.querySelector('#pf-add').onclick = function () {
            var u = m.querySelector('#pf-user').value.trim(), p = m.querySelector('#pf-pass').value.trim(), err = m.querySelector('#pf-err');
            if (!u || !p) { err.textContent = 'Unesite korisničko ime i šifru.'; err.style.display = 'block'; return; }
            if (!jeDozvoljen(u)) { err.textContent = 'Ovaj nalog nema pravo prebacivanja profila.'; err.style.display = 'block'; return; }
            prebaci(u, p);
        };
        m.classList.add('show');
    };

    // Poslije prebacivanja (reload): automatski prijavi izabrani profil
    document.addEventListener('DOMContentLoaded', function () {
        setTimeout(function () {
            var raw = null;
            try { raw = sessionStorage.getItem(PENDING); sessionStorage.removeItem(PENDING); } catch (_) {}
            window.renderBrzaPrijava();
            if (!raw) return;
            try {
                var d = JSON.parse(raw);
                var login = document.getElementById('login-screen');
                if (d && d.u && login && !login.classList.contains('hidden')) prijavi(d.u, d.p);
            } catch (_) {}
        }, 0);
    });
})();
