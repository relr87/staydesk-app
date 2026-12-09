/* StayDesk · pantalla de entrada: los tres equipos de la app (Recepción, Housekeeping, Ingeniería) donde estaba la tarjeta
   con el lector. Solo decoración informativa: no cambia nada del ID ni del PIN. */
(function () {
  'use strict';
  const D = document, L = D.getElementById('login'); if (!L) return;
  const hero = L.querySelector('.lhero'); if (!hero) return;
  const en = () => { try { return L10.en(); } catch (_) { return D.documentElement.lang === 'en'; } };
  const T = (es, e) => (en() ? e : es);
  const S = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  const ICON = {
    fd: `<svg ${S}><path d="M4 18h16"/><path d="M6 18a6 6 0 0 1 12 0"/><path d="M12 9V7"/><path d="M10 7h4"/></svg>`,
    hk: `<svg ${S}><path d="M3 14h18"/><path d="M5 14V9a2 2 0 0 1 2-2h4v7"/><path d="M5 18v-4M19 18v-4"/><path d="M15 7l2-3M17 9l3-1"/></svg>`,
    eng: `<svg ${S}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>`
  };
  const box = D.createElement('div'); box.className = 'eq'; box.setAttribute('aria-label', T('Equipos de StayDesk', 'StayDesk teams'));
  const kc = hero.querySelector('#kc');
  if (kc) kc.before(box); else hero.appendChild(box);
  function paint() {
    const items = [
      ['fd', T('Recepción', 'Front desk'), T('Llegadas, salidas y chat con huéspedes', 'Arrivals, departures and guest chat')],
      ['hk', 'Housekeeping', T('Limpieza, inspección y objetos perdidos', 'Cleaning, inspection and lost & found')],
      ['eng', T('Ingeniería', 'Engineering'), T('Órdenes de mantenimiento al instante', 'Maintenance orders in real time')]
    ];
    box.textContent = '';
    items.forEach(([k, t, d]) => {
      const it = D.createElement('div'); it.className = 'eq-i';
      const ic = D.createElement('span'); ic.className = 'eq-ic'; ic.innerHTML = ICON[k];   /* íconos fijos del propio código */
      const tx = D.createElement('span'); tx.className = 'eq-t';
      const b = D.createElement('b'); b.textContent = t; const s = D.createElement('span'); s.textContent = d;
      tx.append(b, s); it.append(ic, tx); box.appendChild(it);
    });
  }
  paint();
  D.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-lang]')) setTimeout(() => { try { paint(); } catch (_) {} }, 60); });
})();
