/* StayDesk · el huésped entra por su propio lado (v30).
   - La pantalla de entrada del personal ya no ofrece «Chat con el hotel»: el huésped entra con el QR de su habitación,
     con el QR que le muestra Recepción o con el enlace que le llega por correo al hacer el check-in.
   - El QR lleva la habitación (?huesped&r=214): el huésped solo escribe su apellido.
   - Recepción y Gerencia imprimen los QR de todas las habitaciones, muestran el QR de una habitación en su ventana,
     mandan el enlace por correo o SMS y guardan la información para huéspedes (salida, wifi, desayuno, teléfono).
   - En el chat el huésped tiene además «No molestar», «Salida tarde» e «Información». */
(function () {
  'use strict';
  const D = document;
  const en = () => { try { return L10.en(); } catch (_) { return D.documentElement.lang === 'en'; } };
  const T = (es, e) => (en() ? e : es);
  const h = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const staff = () => { try { return !!me && /^(fd|sup)$/.test(me.k); } catch (_) { return false; } };
  const online = () => { try { return typeof syOn === 'function' && syOn() && SY && SY.dev; } catch (_) { return false; } };
  const say = (m, keep) => { try { toast(m, keep); } catch (_) {} };
  const note = m => { try { logit(m); } catch (_) {} };
  const qr = (t, px) => { try { return sdQRsvg(t, px); } catch (_) { return ''; } };
  const ROOMQ = (() => { const m = (location.search + '&' + location.hash).match(/[?&#]r=(\d{1,5})(?=&|#|$)/); return m ? +m[1] : 0; })();
  const IK = 'staydesk.ginfo';
  const FIELDS = [['checkout', 'Hora de salida', 'Check-out time', '11:00 a. m.'], ['wifi', 'Red wifi', 'Wi-Fi network', 'Hotel-Guest'],
    ['wifi_pass', 'Contraseña del wifi', 'Wi-Fi password', ''], ['breakfast', 'Desayuno', 'Breakfast', '6:30 – 9:30 a. m., lobby'],
    ['phone', 'Teléfono de recepción', 'Front desk phone', 'Marque 0 desde la habitación'], ['note', 'Otra información', 'Other information', 'Piscina abierta de 8 a. m. a 10 p. m.']];

  async function rpc(fn, args) {
    const base = String(SY.url).replace(/\/+$/, ''), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(base + '/rest/v1/rpc/' + fn, { method: 'POST', cache: 'no-store', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', apikey: SY.key || '', Authorization: 'Bearer ' + (SY.key || '') }, body: JSON.stringify(args) });
      if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json();
    } finally { clearTimeout(t); }
  }
  const infoLocal = () => { try { const o = JSON.parse(localStorage.getItem(IK) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } };
  const infoKeep = o => { try { localStorage.setItem(IK, JSON.stringify(o)); } catch (_) {} };

  /* ---------- enlace del huésped para una habitación ---------- */
  function guestUrl(room) {
    let base = '';
    try { base = pubBase(); } catch (_) { base = location.href.split('#')[0].split('?')[0]; }
    let sl = ''; try { sl = grLink(); } catch (_) {}
    return base + '?huesped' + (room ? '&r=' + room : '') + (sl ? '#s=' + sl : '');
  }

  /* ---------- 1. pantalla de entrada del huésped: si el QR trae la habitación, solo se pide el apellido ---------- */
  function prefill() {
    if (!ROOMQ) return;
    const i = D.getElementById('gc-room'); if (!i || i._hq) return; i._hq = 1;
    i.value = String(ROOMQ); i.hidden = true;
    const lb = D.querySelector('#gc-sif .lp'); if (lb) lb.textContent = T('Escriba su apellido para entrar.', 'Enter your last name to sign in.');
    const tag = D.createElement('div'); tag.className = 'hq-room'; tag.setAttribute('translate', 'no');
    tag.innerHTML = `<span>${T('Habitación', 'Room')}</span> <b>${ROOMQ}</b>`;
    i.before(tag);
    const n = D.getElementById('gc-name'); if (n) setTimeout(() => n.focus({ preventScroll: true }), 0);
  }
  if (typeof window.gcSignInView === 'function') {
    const si = window.gcSignInView;
    window.gcSignInView = function () { const r = si.apply(this, arguments); try { prefill(); } catch (_) {} return r; };
  }

  /* ---------- 2. chat del huésped: No molestar, Salida tarde e Información ---------- */
  function addChips() {
    const a = D.getElementById('gc-act'); if (!a || a.querySelector('[data-hq]')) return;
    a.insertAdjacentHTML('beforeend', `<button type="button" class="chip" data-hq="dnd"><span aria-hidden="true">🌙</span> <span>${T('No molestar', 'Do not disturb')}</span></button>`
      + `<button type="button" class="chip" data-hq="late"><span aria-hidden="true">⏰</span> <span>${T('Salida tarde', 'Late check-out')}</span></button>`
      + `<button type="button" class="chip" data-hq="info"><span aria-hidden="true">ℹ️</span> <span>${T('Información', 'Hotel info')}</span></button>`);
  }
  if (typeof window.gcChatView === 'function') {
    const cv = window.gcChatView;
    window.gcChatView = function () { const r = cv.apply(this, arguments); try { addChips(); } catch (_) {} return r; };
  }
  function sheet(html) {
    let s = D.getElementById('hq-sh'); const p = D.getElementById('gp'); if (!p) return;
    if (!s) { s = D.createElement('div'); s.id = 'hq-sh'; p.appendChild(s); }
    s.innerHTML = html ? `<div class="gsh"><div class="gsp" role="dialog" aria-modal="true">${html}</div></div>` : '';
    const b = s.querySelector('button'); if (b) b.focus({ preventScroll: true });
  }
  function gsend(text) {
    try { if (gcGuestSend({ k: 't', x: text.slice(0, 500) }, 'ack')) { try { gcThreadPaint(true); } catch (_) {} return true; } } catch (_) {}
    return false;
  }
  async function guestInfo() {
    let cfg = null; try { cfg = grCfg(); } catch (_) {}
    if (cfg && cfg.h) { try { const r = await grRpc('sd_hotel_info_get', { p_hotel: cfg.h }); if (r && r.info) return r.info; } catch (_) {} }
    return infoLocal();
  }
  async function showInfo() {
    sheet(`<div class="mh"><h2>${T('Información del hotel', 'Hotel information')}</h2><button type="button" class="btn alt" data-hq-x="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div><p class="hint">${T('Cargando…', 'Loading…')}</p>`);
    const i = await guestInfo();
    const rows = FIELDS.filter(f => i[f[0]]).map(f => `<div class="hq-ir"><span>${T(f[1], f[2])}</span><b translate="no">${h(i[f[0]])}</b></div>`).join('');
    if (!D.getElementById('hq-sh')) return;
    sheet(`<div class="mh"><h2>${T('Información del hotel', 'Hotel information')}</h2><button type="button" class="btn alt" data-hq-x="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>`
      + (rows ? `<div class="hq-info">${rows}</div>` : `<p class="hint">${T('El hotel todavía no cargó esta información. Escríbanos por el chat y le respondemos.', 'The hotel has not added this information yet. Message us in the chat and we will answer.')}</p>`)
      + `<div class="acts"><button type="button" class="btn alt" data-hq-x="1">${T('Cerrar', 'Close')}</button></div>`);
  }
  function showLate() {
    const opts = ['12:00 p. m.', '1:00 p. m.', '2:00 p. m.'];
    sheet(`<div class="mh"><h2>${T('Salida tarde', 'Late check-out')}</h2><button type="button" class="btn alt" data-hq-x="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>
<p class="hint" style="margin:0">${T('¿Hasta qué hora le gustaría quedarse? Recepción le confirma por este chat si hay disponibilidad.', 'Until what time would you like to stay? The front desk will confirm in this chat if it is available.')}</p>
<div class="hq-opts">${opts.map(o => `<button type="button" class="btn alt" data-hq-late="${o}" translate="no">${o}</button>`).join('')}</div>
<div class="acts"><button type="button" class="btn alt" data-hq-x="1">${T('Cancelar', 'Cancel')}</button></div>`);
  }
  function showDnd() {
    sheet(`<div class="mh"><h2>${T('No molestar', 'Do not disturb')}</h2><button type="button" class="btn alt" data-hq-x="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>
<p class="hint" style="margin:0">${T('Le avisamos a Housekeeping que hoy no entre a limpiar su habitación. Si después necesita toallas o limpieza, pídalas aquí.', 'We will tell Housekeeping not to clean your room today. If you need towels or cleaning later, ask here.')}</p>
<div class="acts"><button type="button" class="btn" data-hq-dnd="1">${T('Avisar: no molestar hoy', 'Send: do not disturb today')}</button><button type="button" class="btn alt" data-hq-x="1">${T('Cancelar', 'Cancel')}</button></div>`);
  }

  /* ---------- 3. Recepción y Gerencia: QR, impresión e información para huéspedes ---------- */
  function linkExtras() {
    const p = D.querySelector('#mdl .panel'); if (!p || !staff() || p.querySelector('#hq-lx')) return;
    const web = /^https?:/.test(location.href);
    const box = D.createElement('div'); box.id = 'hq-lx'; box.className = 'hq-sec';
    const loc = infoLocal();
    box.innerHTML = (web ? `<h3>${T('Código QR para huéspedes', 'Guest QR code')}</h3>
<div class="hq-qrrow"><div class="hq-qr">${qr(guestUrl(0), 132)}</div><p class="hint" style="margin:0">${T('Este QR sirve para cualquier habitación (el huésped escribe su número y su apellido). Para que solo pida el apellido, imprima un QR por habitación: cada uno ya lleva su número.', 'This QR works for any room (the guest types the room and last name). To ask only for the last name, print one QR per room: each one already has its number.')}</p></div>
<label class="lp" for="hq-rng">${T('Habitaciones a imprimir (vacío = todas). Ej.: 101-120, 214', 'Rooms to print (empty = all). E.g. 101-120, 214')}</label>
<input id="hq-rng" maxlength="120" autocomplete="off" placeholder="${T('Todas las habitaciones', 'All rooms')}">
<div class="acts"><button type="button" class="btn" data-hq-print="1">${T('Imprimir QR por habitación', 'Print a QR per room')}</button></div>` : '')
      + `<h3>${T('Información para huéspedes', 'Guest information')}</h3>
<p class="hint" style="margin:0 0 6px">${T('La ve el huésped en su chat con el botón «Información». No ponga datos privados.', 'Guests see it in their chat with the «Hotel info» button. Do not add private data.')}</p>
<div class="hq-form">${FIELDS.map(f => `<label><span>${T(f[1], f[2])}</span><input data-hq-f="${f[0]}" maxlength="120" autocomplete="off" placeholder="${h(f[3])}" value="${h(loc[f[0]] || '')}"></label>`).join('')}</div>
<p class="merr" id="hq-ierr" role="alert"></p>
<div class="acts"><button type="button" class="btn" data-hq-isave="1">${T('Guardar información', 'Save information')}</button></div>`;
    const acts = p.querySelector('.acts:last-of-type');
    if (acts && acts.parentNode === p) p.insertBefore(box, acts); else p.appendChild(box);
    if (online()) rpc('sd_hotel_info_get', { p_hotel: SY.hotel }).then(r => {
      if (!r || !r.info) return; infoKeep(r.info);
      box.querySelectorAll('[data-hq-f]').forEach(i => { if (!i.value && r.info[i.dataset.hqF]) i.value = r.info[i.dataset.hqF]; });
    }).catch(() => {});
  }
  if (typeof window.gcLinkOpen === 'function') {
    const lo = window.gcLinkOpen;
    window.gcLinkOpen = function () { const r = lo.apply(this, arguments); try { linkExtras(); } catch (_) {} return r; };
  }
  async function saveInfo(btn) {
    const o = {}; D.querySelectorAll('[data-hq-f]').forEach(i => { const v = i.value.trim(); if (v) o[i.dataset.hqF] = v.slice(0, 120); });
    infoKeep(o);
    const er = D.getElementById('hq-ierr'); if (er) er.textContent = '';
    if (!online()) { say(T('Información guardada en este equipo. Conéctelo al servidor del hotel para que la vean los huéspedes desde su celular.', 'Saved on this device. Connect it to the hotel server so guests can see it on their phones.'), true); return; }
    btn.disabled = true;
    try {
      const r = await rpc('sd_hotel_info_set', { p_device: SY.dev, p_info: o });
      if (!r || r.error) throw new Error(r && r.error || 'x');
      infoKeep(r.info || o); say(T('Información para huéspedes guardada.', 'Guest information saved.')); note('Información para huéspedes actualizada.');
    } catch (_) { if (er) er.textContent = T('No se pudo guardar en el servidor. Inténtelo otra vez.', 'Could not save on the server. Try again.'); }
    finally { btn.disabled = false; }
  }
  function parseRange(s) {
    const set = new Set(); String(s || '').split(/[,\s]+/).forEach(p => {
      const m = p.match(/^(\d{1,5})(?:-(\d{1,5}))?$/); if (!m) return;
      const a = +m[1], b = m[2] ? +m[2] : a; for (let x = Math.min(a, b); x <= Math.max(a, b) && set.size < 2000; x++) set.add(x);
    });
    return set;
  }
  function printQRs() {
    let list = []; try { list = rooms.map(r => r.id).sort((a, b) => a - b); } catch (_) {}
    const want = parseRange((D.getElementById('hq-rng') || {}).value);
    if (want.size) list = list.filter(id => want.has(id));
    if (!list.length) { say(T('No hay habitaciones con esos números.', 'No rooms match those numbers.'), true); return; }
    let hn = ''; try { hn = (SY && SY.hname) || (HP && HP.n) || ((D.querySelector('#login .lprop') || {}).textContent || '').trim(); } catch (_) {}
    const cards = list.map(id => `<div class="hq-card"><div class="hq-hn" translate="no">${h(hn)}</div><div class="hq-rm"><span>Habitación · Room</span> <b translate="no">${id}</b></div>
<div class="hq-cq">${qr(guestUrl(id), 190)}</div><p><b>Escanee para escribirle al hotel</b><br>Scan to chat with the hotel</p><small>Toallas, sábanas, problemas en la habitación… Solo le pedimos su apellido.<br>Towels, sheets, room issues… We only ask for your last name.</small></div>`).join('');
    mdl(`<div class="mh no-print"><h2>${T('QR por habitación', 'QR per room')} · ${list.length}</h2><button class="btn alt" data-cx="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>
<p class="hint no-print" style="margin:0">${T('Recórtelos y póngalos en cada habitación (mesa de noche, puerta o tarjeta de bienvenida).', 'Cut them out and place one in each room (nightstand, door or welcome card).')}</p>
<div class="acts no-print"><button class="btn" data-hq-doprint="1">${T('Imprimir', 'Print')}</button><button class="btn alt" data-cx="1">${T('Cerrar', 'Close')}</button></div>
<div class="hq-sheet">${cards}</div>`, { cls: 'hq-wide' });
    setTimeout(() => { try { window.print(); } catch (_) {} }, 120);
    note(`QR para huéspedes impresos (${list.length} habitaciones).`);
  }

  /* ---------- 4. ventana de la habitación: mostrar el QR y mandar el enlace ---------- */
  function roomOf(m) { const t = m.querySelector('.mh h2'); const x = t && t.textContent.match(/(\d{1,5})/); return x ? +x[1] : 0; }
  function paintRoom(m) {
    if (!m || m.hidden || !staff() || m.querySelector('#hq-rm')) return;
    const room = roomOf(m), tbl = m.querySelector('table.ut'); if (!room || !tbl) return;
    let occ = false; try { const r = get(room); occ = !!r && r.status === 'ocupada'; } catch (_) {}
    if (!occ) return;
    const box = D.createElement('div'); box.className = 'mg'; box.id = 'hq-rm'; box.setAttribute('translate', 'no');
    box.innerHTML = `<h3>${T('Chat del huésped', 'Guest chat')}</h3><p class="hint" style="margin:0 0 8px">${T('Muéstrele el QR al huésped o mándele el enlace a su correo: entra solo con su apellido y no ve nada del personal.', 'Show the guest the QR or email them the link: they sign in with their last name only and see nothing of the staff app.')}</p>
<div class="acts"><button type="button" class="btn alt" data-hq-qr="${room}">${T('Mostrar QR', 'Show QR')}</button>${online() ? `<button type="button" class="btn alt" data-hq-send="${room}">${T('Enviar enlace por correo', 'Email the link')}</button>` : ''}</div>`;
    const after = m.querySelector('#gx') || tbl; after.after(box);
  }
  function hookModal() {
    const m = D.getElementById('mdl'); if (!m || m._hq) return; m._hq = 1;
    new MutationObserver(() => { try { paintRoom(m); } catch (_) {} }).observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    paintRoom(m);
  }
  new MutationObserver(hookModal).observe(D.body, { childList: true }); hookModal();
  function showRoomQR(room) {
    let gn = ''; try { const r = get(room); gn = r && r.guest ? String(r.guest).trim().split(/\s+/).pop() : ''; } catch (_) {}
    mdl(`<div class="mh"><h2>${T('QR del huésped', 'Guest QR')} · <span translate="no">${room}</span></h2><button class="btn alt" data-cx="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>
<div class="hq-big">${qr(guestUrl(room), 260)}</div>
<p class="hint" style="text-align:center;margin:0">${T('El huésped lo escanea con la cámara de su celular y escribe su apellido', 'The guest scans it with their phone camera and types their last name')}${gn ? ` (<b translate="no">${h(gn)}</b>)` : ''}.</p>
<div class="acts"><button class="btn alt" data-cx="1">${T('Cerrar', 'Close')}</button></div>`);
  }
  async function sendLink(room, auto) {
    if (!online()) return;
    let j = null;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
      let base = ''; try { base = pubBase(); } catch (_) {}
      const r = await fetch(String(SY.url).replace(/\/+$/, '') + '/functions/v1/enlace-huesped', { method: 'POST', cache: 'no-store', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', apikey: SY.key || '', Authorization: 'Bearer ' + (SY.key || '') },
        body: JSON.stringify({ device: SY.dev, room, base, key: SY.key || '' }) });
      clearTimeout(t); j = await r.json().catch(() => null);
    } catch (_) { j = null; }
    if (j && j.status === 'enviado') { say(T(`Le mandamos al huésped de la ${room} el enlace a su chat.`, `We sent the guest in room ${room} the link to their chat.`)); note(`Enlace del chat enviado al huésped de la ${room}.`); }
    else if (j && j.status === 'sin_contacto') { if (!auto) say(T(`La ${room} no tiene correo guardado hoy. Guárdelo en «Contacto para avisos» y vuelva a enviar, o muéstrele el QR.`, `Room ${room} has no email saved today. Save it in «Contact for notices» and send again, or show the QR.`), true); }
    else if (!auto || j) say(T(`No se pudo mandar el enlace a la ${room}: ${(j && j.reason) || 'sin conexión con el servidor'}.`, `Could not send the link to room ${room}: ${(j && j.reason) || 'no connection to the server'}.`), true);
  }

  /* al hacer el check-in: se guarda el contacto y, si hay correo, se manda el enlace del chat */
  window.sdContacto = async function (room, g) {
    if (!online() || !g || !(g.em || g.ph)) return;
    try {
      const r = await rpc('sd_guest_contact_set', { p_device: SY.dev, p_room: room, p_guest: g.n || '', p_email: g.em || null, p_phone: g.ph || null, p_sms_ok: false });
      if (r && r.ok) { note(`Contacto para avisos guardado en el servidor (habitación ${room}).`); if (g.em) sendLink(room, true); }
    } catch (_) {}
  };

  /* ---------- clics ---------- */
  D.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hq],[data-hq-x],[data-hq-late],[data-hq-dnd],[data-hq-print],[data-hq-doprint],[data-hq-isave],[data-hq-qr],[data-hq-send]');
    if (!b) return;
    const d = b.dataset;
    if (d.hq === 'info') showInfo();
    else if (d.hq === 'late') showLate();
    else if (d.hq === 'dnd') showDnd();
    else if (d.hqX !== undefined) sheet('');
    else if (d.hqLate) { if (gsend(T(`Solicito salida tarde hasta las ${d.hqLate} ¿Es posible?`, `I'd like a late check-out until ${d.hqLate} Is that possible?`))) sheet(''); }
    else if (d.hqDnd !== undefined) { if (gsend(T('No molestar: por favor no entren a limpiar mi habitación hoy.', 'Do not disturb: please do not clean my room today.'))) sheet(''); }
    else if (d.hqPrint !== undefined && staff()) printQRs();
    else if (d.hqDoprint !== undefined) { try { window.print(); } catch (_) {} }
    else if (d.hqIsave !== undefined && staff()) saveInfo(b);
    else if (d.hqQr && staff()) showRoomQR(+d.hqQr);
    else if (d.hqSend && staff()) { b.disabled = true; sendLink(+d.hqSend, false).finally(() => { b.disabled = false; }); }
  });

  /* la página ya pudo haber pintado la entrada o el chat del huésped antes de cargar este módulo */
  try { prefill(); addChips(); } catch (_) {}
})();
