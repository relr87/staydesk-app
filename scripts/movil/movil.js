/* StayDesk en el celular (v27). Solo en pantallas de hasta 760 px y con alguien adentro:
   - barra de pestañas abajo (las 4 pestañas principales del puesto y «Más» con el resto);
   - panel inferior (bottom sheet) para los filtros de Habitaciones;
   - botón flotante (FAB) para crear una orden de mantenimiento;
   - aviso con «Deshacer» (snackbar) al crear una orden o al cambiar el estado de una habitación.
   No cambia la lógica de la app: usa sus mismas pestañas, filtros y funciones (addTicket, all). */
(function () {
  'use strict';
  const D = document, MQ = matchMedia('(max-width: 760px)');
  const en = () => D.documentElement.lang === 'en';
  const T = (es, e) => (en() ? e : es);
  const byId = id => D.getElementById(id);
  const h = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    't-dash': '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    't-hab': '<path d="M3 20V9l9-6 9 6v11"/><path d="M9 20v-6h6v6"/>',
    't-hk': '<path d="M19 3 11 11"/><path d="M10 10c-3 0-5 2-6 5l-1 6 6-1c3-1 5-3 5-6z"/>',
    't-eng': '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    't-ped': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    't-lle': '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    't-gc': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    't-log': '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    filter: '<path d="M3 5h18M6 12h12M10 19h4"/>'
  };
  const PRIMARY = ['t-dash', 't-hab', 't-hk', 't-eng', 't-ped', 't-lle', 't-gc', 't-log'];

  let on = false, bar = null, fab = null, snack = null, fbtn = null, sheet = null, scrim = null, snT = 0;

  /* ---------- pestañas ---------- */
  const tabBtn = id => byId(id);
  const allowed = () => {
    try { if (typeof me !== 'undefined' && me && typeof TABS !== 'undefined' && TABS[me.k]) return TABS[me.k].filter(id => tabBtn(id) && !tabBtn(id).hidden); } catch (_) {}
    return [];
  };
  const labelOf = id => { const b = tabBtn(id); const n = b && Array.from(b.childNodes).find(x => x.nodeType === 3 && x.data.trim()); return n ? n.data.trim() : (b ? b.textContent.trim() : id); };
  const badgeOf = id => { const e = tabBtn(id) && tabBtn(id).querySelector('em.nbd'); return e && !e.hidden ? e.textContent.trim() : ''; };
  function split() {
    const a = allowed();
    const main = PRIMARY.filter(id => a.includes(id)).slice(0, 4);
    for (const id of a) { if (main.length >= 4) break; if (!main.includes(id)) main.push(id); }
    return { main, rest: a.filter(id => !main.includes(id)) };
  }
  function paintBar() {
    if (!bar) return;
    const { main, rest } = split(), cur = (D.querySelector('nav[role=tablist] [role=tab][aria-selected=true]') || {}).id;
    bar.innerHTML = main.map(id => { const bd = badgeOf(id);
      return `<button type="button" class="mv-tab" data-mvt="${id}"${cur === id ? ' aria-current="page"' : ''}><i class="mv-pill"></i>${svg(IC[id] || IC['t-log'])}<span>${h(labelOf(id))}</span><em class="mv-badge"${bd ? '' : ' hidden'}>${h(bd)}</em></button>`; }).join('') +
      (rest.length ? `<button type="button" class="mv-tab" data-mvt="more"${rest.includes(cur) ? ' aria-current="page"' : ''} aria-haspopup="dialog"><i class="mv-pill"></i>${svg(IC.more)}<span>${T('Más', 'More')}</span><em class="mv-badge"${rest.some(badgeOf) ? '' : ' hidden'}>•</em></button>` : '');
  }
  function go(id) { const b = tabBtn(id); if (b) { b.click(); try { scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { scrollTo(0, 0); } } }
  function openMore() {
    const { rest } = split(), cur = (D.querySelector('nav[role=tablist] [role=tab][aria-selected=true]') || {}).id;
    const box = D.createElement('div'); box.className = 'mv-body-list';
    box.innerHTML = rest.map(id => { const bd = badgeOf(id);
      return `<button type="button" class="btn alt" data-mvgo="${id}" style="justify-content:flex-start;min-height:48px;width:100%"${cur === id ? ' aria-current="page"' : ''}>${h(labelOf(id))}${bd ? ` <em class="nbd">${h(bd)}</em>` : ''}</button>`; }).join('');
    box.style.cssText = 'display:flex;flex-direction:column;gap:8px';
    openSheet(T('Más secciones', 'More sections'), box);
  }

  /* ---------- panel inferior ---------- */
  let back = null, lastFocus = null;
  function openSheet(title, content, foot, onClose) {
    closeSheet(true);
    lastFocus = D.activeElement;
    scrim = D.createElement('div'); scrim.className = 'mv-scrim';
    sheet = D.createElement('div'); sheet.className = 'mv-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'mv-sh-t');
    sheet.innerHTML = `<button type="button" class="mv-grab" aria-label="${T('Cerrar', 'Close')}"></button><div class="mv-sh"><h2 id="mv-sh-t"></h2><button type="button" class="mv-x" aria-label="${T('Cerrar', 'Close')}">✕</button></div><div class="mv-body"></div>`;
    sheet.querySelector('h2').textContent = title;
    sheet.querySelector('.mv-body').appendChild(content);
    if (foot) { const f = D.createElement('div'); f.className = 'mv-foot'; f.appendChild(foot); sheet.appendChild(f); }
    back = onClose || null;
    D.body.append(scrim, sheet);
    if (fab) fab.hidden = true;
    requestAnimationFrame(() => { scrim.classList.add('on'); sheet.classList.add('on'); });
    scrim.addEventListener('click', () => closeSheet());
    sheet.querySelector('.mv-x').addEventListener('click', () => closeSheet());
    dragToClose(sheet.querySelector('.mv-grab'));
    setTimeout(() => { const f = sheet && sheet.querySelector('select,input,button.btn,.chip'); if (f) try { f.focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  function closeSheet(now) {
    if (!sheet) return;
    const s = sheet, sc = scrim, cb = back; sheet = scrim = back = null;
    if (cb) try { cb(); } catch (_) {}
    if (now) { s.remove(); sc.remove(); } else { s.classList.remove('on'); sc.classList.remove('on'); setTimeout(() => { s.remove(); sc.remove(); }, 260); }
    if (fab) fab.hidden = !wantFab();
    if (lastFocus && lastFocus.isConnected) try { lastFocus.focus({ preventScroll: true }); } catch (_) {}
  }
  function dragToClose(h) {
    let y0 = null, dy = 0;
    h.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; h.setPointerCapture(e.pointerId); if (sheet) sheet.style.transition = 'none'; });
    h.addEventListener('pointermove', e => { if (y0 == null || !sheet) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
    const up = () => { if (y0 == null) return; y0 = null; if (!sheet) return; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) closeSheet(); else if (dy < 6) closeSheet(); };
    h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }
  D.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { e.preventDefault(); closeSheet(); } });

  /* ---------- filtros de Habitaciones ---------- */
  function filterCount() {
    const s = byId('sum'); if (!s) return 0;
    let n = s.querySelectorAll('.chip[aria-pressed="true"]:not([data-reset])').length;
    const tf = s.querySelector('#tfs'); if (tf && tf.value) n++;
    return n;
  }
  function paintFbtn() { if (!fbtn) return; const b = fbtn.querySelector('b'), n = filterCount(); b.textContent = n; b.hidden = !n; fbtn.querySelector('span').textContent = T('Filtros', 'Filters'); }
  function ensureFbtn() {
    const bar = D.querySelector('#p-hab .fbar'), srch = byId('srch');
    if (!bar || !srch) return;
    if (!fbtn) {
      fbtn = D.createElement('button'); fbtn.type = 'button'; fbtn.className = 'mv-fbtn'; fbtn.setAttribute('aria-haspopup', 'dialog');
      fbtn.innerHTML = `${svg(IC.filter)}<span></span><b hidden></b>`;
      fbtn.addEventListener('click', openFilters);
    }
    if (fbtn.parentNode !== bar) srch.after(fbtn);
    fbtn.hidden = !on; paintFbtn();
  }
  function openFilters() {
    const sum = byId('sum'); if (!sum) return;
    const home = sum.parentNode, next = sum.nextSibling;
    const box = D.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;gap:10px';
    const lbl = D.createElement('p'); lbl.className = 'mv-lbl'; lbl.textContent = T('Estado y tipo', 'Status and type');
    box.append(lbl, sum);
    const foot = D.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
    foot.innerHTML = `<button type="button" class="btn alt" data-mvclr="1">${T('Quitar filtros', 'Clear filters')}</button><button type="button" class="btn" data-mvok="1">${T('Ver habitaciones', 'Show rooms')}</button>`;
    openSheet(T('Filtrar habitaciones', 'Filter rooms'), box, foot, () => { home.insertBefore(sum, next && next.parentNode === home ? next : null); paintFbtn(); });
  }

  /* ---------- crear una orden (FAB) ---------- */
  /* el «+» solo para los puestos que ya pueden crear órdenes en la app: los que ven Habitaciones (ventana de la habitación) o Ingeniería */
  const canCreate = () => { const a = allowed(); return a.includes('t-hab') || a.includes('t-eng'); };
  const wantFab = () => on && !sheet && typeof addTicket === 'function' && canCreate();
  function openCreate() {
    const R = (typeof rooms !== 'undefined' ? rooms : []).slice().sort((a, b) => a.id - b.id), I = typeof ISS !== 'undefined' ? ISS : ['Otro'];
    const f = D.createElement('form'); f.className = 'mv-form'; f.noValidate = true;
    f.innerHTML = `<label>${T('Habitación', 'Room')}<select id="mv-room" required><option value="">${T('Elige la habitación', 'Choose the room')}</option>${R.map(r => `<option value="${h(r.id)}">${h(r.id)}</option>`).join('')}</select></label>
      <label>${T('Problema', 'Problem')}<select id="mv-iss">${I.map(x => `<option>${h(x)}</option>`).join('')}</select></label>
      <label>${T('Detalle (opcional)', 'Details (optional)')}<input type="text" id="mv-det" maxlength="500" autocomplete="off" placeholder="${T('Ej.: el aire no enfría', 'E.g. the A/C is not cooling')}"></label><span class="mv-count" id="mv-cnt">0/500</span>
      <label class="mv-chk"><input type="checkbox" id="mv-oos"> ${T('Fuera de servicio (no se puede vender)', 'Out of order (cannot be sold)')}</label>
      <p class="merr" id="mv-err" role="alert" style="margin:0"></p>`;
    const foot = D.createElement('div'); foot.style.cssText = 'display:flex;gap:10px;width:100%';
    foot.innerHTML = `<button type="button" class="btn alt" data-mvcancel="1">${T('Cancelar', 'Cancel')}</button><button type="submit" class="btn" form="mv-new">${T('Crear orden', 'Create order')}</button>`;
    f.id = 'mv-new';
    const sel = D.querySelector('.room.sel,[data-room].sel'); /* si hay una habitación abierta, se propone esa */
    openSheet(T('Nueva orden de mantenimiento', 'New maintenance order'), f, foot);
    if (sel) { const v = sel.dataset.room; const o = f.querySelector(`#mv-room option[value="${v}"]`); if (o) o.selected = true; }
    const det = f.querySelector('#mv-det'), cnt = f.querySelector('#mv-cnt');
    det.addEventListener('input', () => { cnt.textContent = det.value.length + '/500'; });
    f.addEventListener('submit', e => { e.preventDefault(); create(f); });
  }
  function create(f) {
    const room = +f.querySelector('#mv-room').value, iss = f.querySelector('#mv-iss').value, oos = f.querySelector('#mv-oos').checked, det = f.querySelector('#mv-det').value.trim().slice(0, 500);
    const err = f.querySelector('#mv-err');
    if (!room) { err.textContent = T('Elige la habitación.', 'Choose the room.'); f.querySelector('#mv-room').focus(); return; }
    if (!canCreate()) { closeSheet(); return; }
    const r = rooms.find(x => x.id === room); if (!r) { err.textContent = T('Esa habitación no existe.', 'That room does not exist.'); return; }
    /* las mismas reglas que la ventana de la habitación */
    if (iss === 'Otro' && det.length < 3) { err.textContent = T('Describe el problema en «Detalle» para el motivo «Otro».', 'Describe the problem in "Details" for the reason "Other".'); f.querySelector('#mv-det').focus(); return; }
    const out = oos && r.status !== 'ocupada', arr = typeof arrOf === 'function' ? arrOf(r) : null, pre = arr ? arr.pre : undefined;
    const before = JSON.stringify(r), ids = new Set(tickets.map(t => t.id));
    quiet(() => { addTicket(room, iss, out, { det }); if (out && arr && typeof reassign === 'function') reassign(arrivals.indexOf(arr)); });
    const t = tickets.find(x => !ids.has(x.id));
    closeSheet();
    showSnack(T(`Orden creada para la ${room}.`, `Order created for room ${room}.`), () => {
      const i = t ? tickets.indexOf(t) : -1; if (i >= 0) tickets.splice(i, 1);
      restoreRoom(r, before);
      if (arr && arr.pre !== pre) arr.pre = pre;   /* si se reasignó la llegada, vuelve a su habitación */
      quiet(() => all());
      showSnack(T('Orden eliminada.', 'Order removed.'));
    });
  }

  /* ---------- Deshacer ---------- */
  /* si la app acaba de mostrar su propio aviso, se usa ese texto (trae detalles como «afecta la llegada de…») y se oculta para no encimarlos */
  function appToast() { const t = byId('toast'); if (!t || !t.classList.contains('on')) return ''; const s = t.textContent.trim(); t.classList.remove('on'); return s; }
  function showSnack(text, undo) {
    if (!snack) return;
    clearTimeout(snT);
    const at = appToast(); if (at) text = at;
    snack.innerHTML = '<span></span>' + (undo ? `<button type="button">${T('Deshacer', 'Undo')}</button>` : '');
    snack.querySelector('span').textContent = text;
    if (undo) snack.querySelector('button').addEventListener('click', () => { hideSnack(); undo(); }, { once: true });
    snack.classList.add('on');
    snT = setTimeout(hideSnack, undo ? 7000 : 3000);
  }
  function hideSnack() { if (snack) snack.classList.remove('on'); clearTimeout(snT); }
  function restoreRoom(r, json) { const o = JSON.parse(json); Object.keys(r).forEach(k => { if (!(k in o)) delete r[k]; }); Object.assign(r, o); }

  /* cambios de estado de una habitación hechos con un toque: se ofrece deshacer.
     Lo que llega de otros equipos (sincronización) o de la propia app sola no se ofrece. */
  let snap = new Map(), muted = 0, syncing = 0, touched = 0;
  const quiet = fn => { muted++; try { return fn(); } finally { muted--; takeSnap(); } };
  function takeSnap() { try { snap = new Map(rooms.map(r => [r.id, JSON.stringify(r)])); } catch (_) {} }
  D.addEventListener('pointerdown', () => { touched = Date.now(); }, true);
  D.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') touched = Date.now(); }, true);
  function afterAll() {
    if (!on || muted || syncing || Date.now() - touched > 2500) { takeSnap(); return; }
    const ch = [];
    for (const r of rooms) { const was = snap.get(r.id); if (!was) continue; const w = JSON.parse(was); if (w.status !== r.status) ch.push([r, was, w.status]); }
    takeSnap();
    if (ch.length !== 1) return;
    const [r, was, old] = ch[0], ST_ = typeof ST !== 'undefined' ? ST : {};
    const nm = s => en() ? ({ limpia: 'Clean', sucia: 'Dirty', ocupada: 'Occupied', inspeccion: 'Inspection', mant: 'Maintenance' }[s] || s) : (ST_[s] || s);
    showSnack(T(`La ${r.id} pasó de ${nm(old)} a ${nm(r.status)}.`, `Room ${r.id} went from ${nm(old)} to ${nm(r.status)}.`), () => {
      restoreRoom(r, was); quiet(() => all());
      showSnack(T(`La ${r.id} volvió a ${nm(old)}.`, `Room ${r.id} is back to ${nm(old)}.`));
    });
  }
  function hook() {
    if (typeof all === 'function' && !all.mv) {
      const o = all; all = function () { const v = o.apply(this, arguments); try { afterAll(); paintBar(); paintFbtn(); } catch (_) {} return v; }; all.mv = 1;
    }
    if (typeof syAfter === 'function' && !syAfter.mv) {
      const o = syAfter; syAfter = function () { syncing++; try { return o.apply(this, arguments); } finally { syncing--; takeSnap(); } }; syAfter.mv = 1;
    }
  }

  /* ---------- encendido / apagado ---------- */
  const loggedIn = () => { const a = byId('app'); return !!(a && !a.hidden && typeof me !== 'undefined' && me); };
  function build() {
    if (!bar) {
      bar = D.createElement('div'); bar.className = 'mv-tabs'; bar.setAttribute('role', 'navigation'); bar.setAttribute('aria-label', 'Secciones'); bar.setAttribute('translate', 'no');
      bar.addEventListener('click', e => { const b = e.target.closest('[data-mvt]'); if (!b) return; if (b.dataset.mvt === 'more') openMore(); else go(b.dataset.mvt); });
      fab = D.createElement('button'); fab.type = 'button'; fab.className = 'mv-fab'; fab.setAttribute('translate', 'no');
      fab.addEventListener('click', openCreate);
      snack = D.createElement('div'); snack.className = 'mv-snack'; snack.setAttribute('role', 'status'); snack.setAttribute('aria-live', 'polite'); snack.setAttribute('translate', 'no');
      D.body.append(bar, fab, snack);
      D.addEventListener('click', e => {
        const t = e.target.closest('[data-mvgo],[data-mvok],[data-mvclr],[data-mvcancel]'); if (!t) return;
        if (t.dataset.mvgo) { closeSheet(); go(t.dataset.mvgo); }
        else if (t.dataset.mvclr) { const r = byId('sum') && byId('sum').querySelector('[data-reset]'); if (r) r.click(); paintFbtn(); }
        else closeSheet();
      });
    }
    fab.innerHTML = svg(IC.plus); fab.setAttribute('aria-label', T('Nueva orden de mantenimiento', 'New maintenance order'));
  }
  function sync() {
    const want = MQ.matches && loggedIn();
    if (want !== on) {
      on = want; D.body.classList.toggle('mv-on', on);
      if (on) { build(); hook(); takeSnap(); } else { closeSheet(true); hideSnack(); }
    }
    if (bar) bar.hidden = !on;
    if (fab) fab.hidden = !wantFab();
    if (on) { paintBar(); ensureFbtn(); } else if (fbtn) fbtn.hidden = true;
  }
  MQ.addEventListener ? MQ.addEventListener('change', sync) : MQ.addListener(sync);
  const mo = new MutationObserver(() => { if (on) paintBar(); });
  function watch() {
    const nav = D.querySelector('nav[role=tablist]'), app = byId('app');
    if (nav) mo.observe(nav, { attributes: true, subtree: true, childList: true, characterData: true, attributeFilter: ['aria-selected', 'hidden'] });
    if (app) new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => { if (on) { build(); paintBar(); paintFbtn(); } }).observe(D.documentElement, { attributes: true, attributeFilter: ['lang'] });
    sync();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', watch); else watch();
})();
