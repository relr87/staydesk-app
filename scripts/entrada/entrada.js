/* StayDesk · pantalla de entrada del personal, versión sobria (v33).
   Pone el hotel como protagonista (nombre, dirección, fecha y si el equipo está conectado al servidor del hotel)
   y deja un pie de página serio; «Configurar mi hotel» pasa al pie. No toca la lógica del ID ni del PIN. */
(function () {
  'use strict';
  const D = document, L = D.getElementById('login'); if (!L) return;
  const en = () => { try { return L10.en(); } catch (_) { return D.documentElement.lang === 'en'; } };
  const T = (es, e) => (en() ? e : es);
  const linked = () => { try { return !!(SY && SY.dev && SY.url && !SY.revoked); } catch (_) { return false; } };
  const hero = L.querySelector('.lhero'); if (!hero) return;
  const prop = (L.querySelector('.lprop') || {}).textContent || '';
  const demo0 = /ejemplo|sample/i.test((L.querySelector('#lfoot') || {}).textContent || '');

  const box = D.createElement('div'); box.className = 'en-hotel'; box.setAttribute('translate', 'no');
  const brand = hero.querySelector('.lbrand'); (brand && brand.nextSibling ? hero.insertBefore(box, brand.nextSibling) : hero.appendChild(box));

  function hello() { const h = new Date().getHours(); return h < 12 ? T('Buenos días', 'Good morning') : h < 19 ? T('Buenas tardes', 'Good afternoon') : T('Buenas noches', 'Good evening'); }
  function paint() {
    const p = String((L.querySelector('.lprop') || {}).textContent || prop).split(' · ');
    const name = (p[0] || 'StayDesk').trim(), addr = p.slice(1).join(' · ').trim();
    let date = ''; try { date = new Date().toLocaleDateString(en() ? 'en-US' : 'es', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (_) {}
    const on = linked();
    box.innerHTML = '';
    const add = (tag, cls, txt) => { const e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; box.appendChild(e); return e; };
    add('p', 'en-hi', hello() + '. ' + T('Inicia tu turno.', 'Start your shift.'));
    add('h1', '', name);
    if (addr) add('p', 'en-addr', addr);
    if (date) add('p', 'en-date', date.charAt(0).toUpperCase() + date.slice(1));
    const st = add('span', 'en-st' + (on ? ' on' : ''));
    st.appendChild(D.createElement('i'));
    st.appendChild(D.createTextNode(on ? T('Conectado al servidor del hotel', 'Connected to the hotel server') : T('Trabajando en este equipo', 'Working on this device')));
    if (demo0) add('span', 'en-demo', T('Modo demostración', 'Demo mode'));
  }
  function foot() {
    const f = L.querySelector('#lfoot'); if (!f || f._en === (en() ? 'en' : 'es') + (D.querySelector('#who [data-hpw]') ? 1 : 0)) return;
    const hpw = !!D.querySelector('#who [data-hpw]');
    f._en = (en() ? 'en' : 'es') + (hpw ? 1 : 0);
    f.textContent = '';
    const s = D.createElement('span'); s.textContent = '© 2026 StayDesk'; f.appendChild(s);
    const a = D.createElement('a'); a.href = 'https://staydeskhotel.com/privacy.html'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = T('Privacidad', 'Privacy'); f.appendChild(a);
    const m = D.createElement('a'); m.href = 'mailto:info@staydeskhotel.com?subject=StayDesk%20ayuda'; m.textContent = T('Ayuda', 'Help'); f.appendChild(m);
    if (hpw) { const b = D.createElement('button'); b.type = 'button'; b.dataset.hpw = 'new'; b.textContent = T('Configurar hotel', 'Hotel setup'); f.appendChild(b); }
  }
  paint(); foot();
  new MutationObserver(() => { try { foot(); } catch (_) {} }).observe(L, { childList: true, subtree: true });
  D.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-lang]')) setTimeout(() => { try { paint(); const f = L.querySelector('#lfoot'); if (f) f._en = ''; foot(); } catch (_) {} }, 60); });
  setInterval(() => { try { if (!L.hidden) paint(); } catch (_) {} }, 60000);
})();
