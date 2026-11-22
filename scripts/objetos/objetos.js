/* StayDesk · aviso al huésped por Objetos perdidos (v29).
   - Housekeeping registra un objeto → el servidor avisa al huésped de esa habitación por correo (o SMS cuando esté
     activo). La app solo recibe «enviado», «sin contacto» o «error»: nunca el correo ni el teléfono.
   - Recepción y Gerencia guardan el contacto para avisos en la ventana de la habitación; el check-in también lo guarda.
   El contacto vive en una tabla aparte del servidor (sd_guest_contacts) que no viaja a los equipos.
   Solo funciona con el equipo conectado al servidor del hotel. */
(function () {
  'use strict';
  const D = document;
  const en = () => D.documentElement.lang === 'en';
  const T = (es, e) => (en() ? e : es);
  const h = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const online = () => { try { return typeof syOn === 'function' && syOn() && SY && SY.dev; } catch (_) { return false; } };
  const base = () => String(SY.url).replace(/\/+$/, '');
  const hdr = () => ({ 'Content-Type': 'application/json', apikey: SY.key || '', Authorization: 'Bearer ' + (SY.key || '') });
  async function rpc(fn, args) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(base() + '/rest/v1/rpc/' + fn, { method: 'POST', headers: hdr(), body: JSON.stringify(args), signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }
  const say = (m, keep) => { try { toast(m, keep); } catch (_) {} };
  const note = m => { try { logit(m); } catch (_) {} };
  const canContact = () => { try { return !!me && /^(fd|sup)$/.test(me.k); } catch (_) { return false; } };

  /* ---------- Housekeeping registró un objeto: avisar al huésped ---------- */
  window.lfAviso = async function (it) {
    if (!it || !it.room) return;
    if (!online()) { it.av = 'sin servidor'; return; }
    it.av = 'enviando';
    let j = null;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(base() + '/functions/v1/aviso-objeto-perdido', { method: 'POST', headers: hdr(), signal: ctl.signal, cache: 'no-store',
        body: JSON.stringify({ device: SY.dev, room: it.room, item: it.t, day: it.d }) });
      clearTimeout(t);
      j = await r.json().catch(() => null);
    } catch (_) { j = null; }
    const via = c => c === 'correo' ? T('por correo', 'by email') : c === 'sms' ? T('por mensaje de texto', 'by text message') : T('por correo y mensaje de texto', 'by email and text');
    if (j && j.status === 'enviado') {
      it.av = 'enviado';
      say(T(`Avisamos al huésped de la ${it.room} ${via(j.channel)}.`, `We notified the guest of room ${it.room} ${via(j.channel)}.`));
      note(`Objetos perdidos: aviso al huésped de la ${it.room} por «${it.t}» enviado ${via(j.channel)}.`);
    } else if (j && j.status === 'sin_contacto') {
      it.av = 'sin contacto';
      say(T(`La ${it.room} no tiene contacto registrado. Recepción verá el objeto en Objetos perdidos.`, `Room ${it.room} has no contact on file. The front desk will see the item in Lost & Found.`), true);
      note(`Objetos perdidos: la ${it.room} no tiene contacto registrado; no se avisó al huésped por «${it.t}».`);
    } else {
      it.av = 'error';
      const why = (j && j.reason) || T('sin conexión con el servidor', 'no connection to the server');
      say(T(`No se pudo avisar al huésped de la ${it.room}: ${why}.`, `Could not notify the guest of room ${it.room}: ${why}.`), true);
      note(`Objetos perdidos: no se pudo avisar al huésped de la ${it.room} por «${it.t}» (${why}).`);
    }
    try { scheduleSave(); } catch (_) {}
  };

  /* ---------- check-in: el contacto que se pidió se guarda en el servidor ---------- */
  window.sdContacto = function (room, g) {
    if (!online() || !g || !(g.em || g.ph)) return;
    rpc('sd_guest_contact_set', { p_device: SY.dev, p_room: room, p_guest: g.n || '', p_email: g.em || null, p_phone: g.ph || null, p_sms_ok: false })
      .then(r => { if (r && r.ok) note(`Contacto para avisos guardado en el servidor (habitación ${room}).`); }).catch(() => {});
  };

  /* ---------- ventana de la habitación: «Contacto para avisos» (solo Recepción y Gerencia) ---------- */
  const draft = {};
  function roomOf(m) { const t = m.querySelector('.mh h2'); const x = t && t.textContent.match(/(\d{1,5})/); return x ? +x[1] : 0; }
  function paint(m) {
    if (!m || m.hidden || !canContact()) return;
    const room = roomOf(m), tbl = m.querySelector('table.ut');
    if (!room || !tbl || m.querySelector('#gx')) return;
    const d = draft[room] || { e: '', p: '', s: false };
    const box = D.createElement('div'); box.className = 'mg'; box.id = 'gx'; box.setAttribute('translate', 'no');
    if (!online()) {
      box.innerHTML = `<h3>${T('Contacto para avisos', 'Contact for notices')}</h3><p class="hint">${T('Conecta este equipo al servidor del hotel para guardar el contacto del huésped (Usuarios → Mi hotel → Servidor del hotel).', 'Connect this device to the hotel server to save the guest contact (Users → My hotel → Hotel server).')}</p>`;
      tbl.after(box); return;
    }
    box.innerHTML = `<h3>${T('Contacto para avisos', 'Contact for notices')}</h3>
      <p class="hint" style="margin:0 0 8px">${T('Si Housekeeping encuentra un objeto en esta habitación, el servidor le avisa al huésped. Housekeeping nunca ve este contacto.', 'If Housekeeping finds an item in this room, the server notifies the guest. Housekeeping never sees this contact.')}</p>
      <p class="hint" id="gx-cur" style="margin:0 0 8px">${T('Buscando el contacto guardado…', 'Looking up the saved contact…')}</p>
      <div class="acts"><input id="gx-e" type="email" maxlength="120" autocomplete="off" placeholder="${T('Correo del huésped', 'Guest email')}" value="${h(d.e)}" aria-label="${T('Correo del huésped', 'Guest email')}">
      <input id="gx-p" type="tel" maxlength="20" autocomplete="off" placeholder="${T('Teléfono (con código de área)', 'Phone (with area code)')}" value="${h(d.p)}" aria-label="${T('Teléfono del huésped', 'Guest phone')}"></div>
      <label class="chk"><input type="checkbox" id="gx-s" style="flex:none"${d.s ? ' checked' : ''}> ${T('El huésped acepta mensajes de texto', 'The guest agrees to text messages')}</label>
      <div class="acts"><button class="btn" type="button" data-gxs="${room}">${T('Guardar contacto', 'Save contact')}</button><button class="btn alt" type="button" data-gxd="${room}">${T('Borrar contacto', 'Delete contact')}</button></div>
      <p class="merr" id="gx-err" role="alert" style="margin:4px 0 0"></p>`;
    tbl.after(box);
    rpc('sd_guest_contact_get', { p_device: SY.dev, p_room: room }).then(r => {
      const c = D.getElementById('gx-cur'); if (!c) return;
      if (!r || r.error) { c.textContent = T('No pude leer el contacto guardado.', 'Could not read the saved contact.'); return; }
      if (r.none) { c.textContent = T('Sin contacto guardado: no se podrá avisar al huésped.', 'No contact saved: the guest cannot be notified.'); return; }
      const parts = [r.has_email && T('correo ✓', 'email ✓'), r.has_phone && (T('teléfono ✓', 'phone ✓') + (r.sms_ok ? T(' (acepta SMS)', ' (accepts texts)') : ''))].filter(Boolean).join(' · ');
      c.textContent = T('Contacto guardado: ', 'Contact saved: ') + parts + (r.old ? T(' · tiene más de 30 días: ya no se usa', ' · older than 30 days: no longer used') : '') + T('. Por privacidad no se muestra; para cambiarlo, escribe el nuevo y guarda.', '. Hidden for privacy; to change it, type the new one and save.');
    }).catch(() => { const c = D.getElementById('gx-cur'); if (c) c.textContent = T('Sin conexión con el servidor.', 'No connection to the server.'); });
  }
  D.addEventListener('input', e => {
    const t = e.target; if (!t || !/^gx-[eps]$/.test(t.id || '')) return;
    const m = D.getElementById('mdl'), room = m && roomOf(m); if (!room) return;
    const d = draft[room] || (draft[room] = { e: '', p: '', s: false });
    if (t.id === 'gx-e') d.e = t.value; else if (t.id === 'gx-p') d.p = t.value; else d.s = t.checked;
  });
  D.addEventListener('change', e => { if (e.target && e.target.id === 'gx-s') { const m = D.getElementById('mdl'), room = m && roomOf(m); if (room) (draft[room] || (draft[room] = { e: '', p: '', s: false })).s = e.target.checked; } });
  D.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-gxs],[data-gxd]'); if (!b || !canContact() || !online()) return;
    const room = +(b.dataset.gxs || b.dataset.gxd), err = D.getElementById('gx-err'), E = m => { if (err) err.textContent = m; };
    const del = !!b.dataset.gxd;
    const em = del ? '' : (D.getElementById('gx-e') || {}).value || '', ph = del ? '' : (D.getElementById('gx-p') || {}).value || '', sm = !del && !!(D.getElementById('gx-s') || {}).checked;
    if (!del) {
      if (!em.trim() && !ph.trim()) return E(T('Escribe el correo o el teléfono del huésped.', 'Enter the guest email or phone.'));
      if (em.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.trim())) return E(T('El correo no es válido.', 'The email is not valid.'));
      if (ph.trim() && ph.replace(/\D/g, '').length < 10) return E(T('El teléfono debe tener al menos 10 dígitos.', 'The phone must have at least 10 digits.'));
    }
    b.disabled = true; E('');
    let g = ''; try { const r = rooms.find(x => x.id === room); g = r && r.guest || ''; } catch (_) {}
    try {
      const r = await rpc('sd_guest_contact_set', { p_device: SY.dev, p_room: room, p_guest: g, p_email: em.trim() || null, p_phone: ph.trim() || null, p_sms_ok: sm });
      if (!r || r.error) { E(r && r.reason ? r.reason : T('El servidor no aceptó el contacto.', 'The server did not accept the contact.')); return; }
      delete draft[room];
      say(del ? T(`Contacto de la ${room} borrado.`, `Contact for room ${room} deleted.`) : T(`Contacto de la ${room} guardado para avisos.`, `Contact for room ${room} saved for notices.`));
      note(del ? `Contacto para avisos borrado (habitación ${room}).` : `Contacto para avisos guardado (habitación ${room}).`);
      const box = D.getElementById('gx'); if (box) { box.remove(); paint(D.getElementById('mdl')); }
    } catch (_) { E(T('Sin conexión con el servidor. Inténtalo otra vez.', 'No connection to the server. Try again.')); }
    finally { b.disabled = false; }
  });

  /* la ventana de la habitación se vuelve a dibujar a menudo: la sección se agrega cada vez, con lo que se estaba escribiendo */
  let mo = null;
  function hookModal() {
    const m = D.getElementById('mdl'); if (!m || m._gx) return; m._gx = 1;
    mo = new MutationObserver(() => paint(m)); mo.observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    paint(m);
  }
  new MutationObserver(hookModal).observe(D.body, { childList: true });
  hookModal();
})();
