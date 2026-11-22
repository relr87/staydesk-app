/* StayDesk · fondo por departamento (v28).
   Dentro de la app, las siluetas que cruzan el fondo son solo las del departamento de quien entró:
   Recepción ve el mostrador, las maletas y las llaves; Housekeeping, carritos, toallas y camas; Ingeniería, herramientas;
   Gerencia, la oficina. Usa las mismas siluetas y el mismo motor del fondo (BGS, BGL, bgBuild); solo cambia qué piezas salen. */
(function () {
  'use strict';
  const D = document, H = D.documentElement;
  const SETS = {
    rec: ['fd', 'bh', 'gs', 'bl', 'kc', 'rk', 'ph', 'pt', 'sc'],
    hk: ['hk', 'tw', 'br', 'tl', 'b1', 'dh', 'b2'],
    ing: ['en', 'wr', 'gr', 'lb', 'ld', 'fa', 'ac'],
    ger: ['pc', 'ck', 'mn', 'sp']
  };
  const BYGROUP = { 'Gerencia': 'ger', 'Recepción': 'rec', 'Housekeeping': 'hk', 'Ingeniería': 'ing' };
  const BYROLE = { sup: 'ger', fd: 'rec', hk: 'hk', hkm: 'hk', hm: 'hk', rn: 'hk', eng: 'ing' };

  function dept() {
    try { if (typeof me === 'undefined' || !me) return null; } catch (_) { return null; }
    try { for (const [g, us] of GROUPS) if (us.some(u => u.id === me.id) && BYGROUP[g]) return BYGROUP[g]; } catch (_) {}
    return BYROLE[me.k] || null;
  }
  const appHost = () => { const a = D.getElementById('app'); let n = a && a.nextElementSibling; while (n && !(n.classList && n.classList.contains('bgfx'))) n = n.nextElementSibling; return n || D.querySelector('body>.bgfx'); };

  /* arma el fondo de la app con las piezas del departamento: cada carril empieza en una pieza distinta del juego */
  function build(dp) {
    const host = appHost();
    if (!host || typeof bgBuild !== 'function' || typeof BGL === 'undefined' || typeof BGS === 'undefined') return;
    const set = (SETS[dp] || []).filter(id => BGS[id]);
    const saved = BGL.map(L => [L[5], L[6]]);
    try {
      if (set.length) BGL.forEach((L, i) => { L[5] = set.slice(i % set.length).concat(set.slice(0, i % set.length)); L[6] = 0; });
      bgBuild(host);
    } finally { BGL.forEach((L, i) => { L[5] = saved[i][0]; L[6] = saved[i][1]; }); }
  }

  let cur = null;
  function sync(force) {
    const a = D.getElementById('app'), inside = !!(a && !a.hidden);
    const dp = inside ? dept() : null;
    if (!force && dp === cur) return;
    cur = dp;
    if (dp) H.dataset.dept = dp; else delete H.dataset.dept;
    build(dp);   /* sin departamento (fuera de la app) vuelve la mezcla de siempre */
  }
  /* el fondo se rehace al cambiar el ancho de la pantalla: después de eso se vuelve a poner el del departamento */
  let rT = 0;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (cur) sync(true); }, 900); });
  function watch() {
    const a = D.getElementById('app');
    if (a) new MutationObserver(() => setTimeout(() => sync(), 50)).observe(a, { attributes: true, attributeFilter: ['hidden'] });
    sync(true);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', watch); else watch();
})();
