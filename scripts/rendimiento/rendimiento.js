/* StayDesk · rendimiento (v34).
   - Mientras hay una ventana abierta se detienen el fondo animado y las líneas de luz (usa la misma pausa que ya
     existía por inactividad), así la ventana abre y se mueve sin tirones.
   - Al abrir una habitación ya no se voltea la tarjeta en 3D: la ventana aparece con un fundido corto. */
(function () {
  'use strict';
  const D = document, H = D.documentElement;
  let mine = false;
  function sync() {
    const m = D.getElementById('mdl'), open = !!m && !m.hidden;
    if (open) { H.dataset.mdl = '1'; if (H.dataset.bgidle !== '1') { H.dataset.bgidle = '1'; mine = true; } }
    else { delete H.dataset.mdl; if (mine) { mine = false; delete H.dataset.bgidle; } }
  }
  function hook() {
    const m = D.getElementById('mdl'); if (!m || m._rd) return; m._rd = 1;
    new MutationObserver(() => { const was = H.dataset.mdl === '1'; sync(); if (!was && !m.hidden) { m.classList.remove('rd-in'); void m.offsetWidth; m.classList.add('rd-in'); } })
      .observe(m, { attributes: true, attributeFilter: ['hidden'], childList: true });
    sync();
  }
  new MutationObserver(hook).observe(D.body, { childList: true }); hook();
  /* sin la vuelta de carta al abrir ni al cerrar la ventana de una habitación */
  if (typeof window.rmFx === 'function') window.rmFx = function () { try { RMF = null; } catch (_) {} };
  if (typeof window.rmFxBack === 'function') window.rmFxBack = function () { try { RMF = null; } catch (_) {} };
})();
