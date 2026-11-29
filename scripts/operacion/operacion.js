/* StayDesk · roles de equipo, pedidos del huésped que cambian la habitación e informe del piloto (v31).
   - Al generar una invitación se elige para qué es el equipo: «Recepción o Gerencia» o «Housekeeping o Ingeniería».
     El servidor guarda ese uso y no deja que un equipo de operación cree invitaciones, quite equipos, toque contactos de
     huéspedes ni la información del hotel. En un equipo de operación la app esconde esas secciones.
   - En el chat de huéspedes, «No molestar» y «Salida tarde» se resuelven con un toque: DND marca la habitación (sale de la
     lista de limpieza) y la salida tarde aprobada queda en la habitación, avisa a Housekeeping y le responde al huésped.
   - Informe del piloto: resumen de todos los días guardados (hasta 60) para mostrarle al dueño del hotel. */
(function () {
  'use strict';
  const D = document;
  const en = () => { try { return L10.en(); } catch (_) { return D.documentElement.lang === 'en'; } };
  const T = (es, e) => (en() ? e : es);
  const h = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = (m, keep) => { try { toast(m, keep); } catch (_) {} };
  const note = m => { try { logit(m); } catch (_) {} };
  const linked = () => { try { return !!(SY && SY.dev && SY.url && !SY.revoked); } catch (_) { return false; } };

  /* ---------- 1. uso del equipo ---------- */
  let ROLE = '';
  function applyRole(r) { ROLE = r || ''; D.documentElement.classList.toggle('sd-op', ROLE === 'operacion'); }
  async function loadRole() {
    if (!linked()) return applyRole('');
    try { const r = await syRpc('sd_device_role', { p_device: SY.dev }); if (r && r.ok) applyRole(r.role); } catch (_) {}
  }
  setTimeout(loadRole, 1500); setInterval(loadRole, 10 * 60 * 1000);
  function roleSelect() {
    const b = D.querySelector('[data-sycode]'); if (!b || D.getElementById('op-role')) return;
    const w = D.createElement('label'); w.className = 'op-rl';
    w.innerHTML = `<span>${T('El otro equipo será para', 'The other device is for')}</span><select id="op-role" aria-label="${T('Uso del equipo', 'Device use')}">
<option value="gestion">${T('Recepción o Gerencia', 'Front desk or management')}</option><option value="operacion">${T('Housekeeping, Ingeniería o runners', 'Housekeeping, engineering or runners')}</option></select>
<small>${T('Los equipos de Housekeeping e Ingeniería no ven contactos de huéspedes, no crean invitaciones ni quitan otros equipos.', 'Housekeeping and engineering devices cannot see guest contacts, create invitations or remove other devices.')}</small>`;
    b.before(w);
  }
  new MutationObserver(() => { try { roleSelect(); } catch (_) {} }).observe(D.body, { childList: true, subtree: true });
  if (typeof window.syCode === 'function') {
    window.syCode = async function () {
      const e = D.getElementById('sy-e'); const role = (D.getElementById('op-role') || {}).value === 'operacion' ? 'operacion' : 'gestion';
      let r = null; try { r = await syRpc('sd_device_code', { p_device: SY.dev, p_role: role }); } catch (_) {}
      if (!r || r.error) { if (e) e.textContent = r && r.error === 'role' ? T('Este equipo es de Housekeeping o Ingeniería: las invitaciones las crea Recepción o Gerencia.', 'This is a housekeeping or engineering device: invitations are created by the front desk or management.') : T('No pude pedir el código al servidor. Revisa la conexión.', 'Could not get a code from the server. Check the connection.'); return; }
      const o = D.getElementById('sy-cd'), ln = syInvLink(r.code), lab = role === 'operacion' ? T('Housekeeping / Ingeniería', 'Housekeeping / Engineering') : T('Recepción / Gerencia', 'Front desk / Management');
      if (o) {
        o.hidden = false;
        o.innerHTML = `<span>${T('Código para el otro equipo (vale 15 minutos)', 'Code for the other device (valid 15 minutes)')}</span>: <b translate="no" class="mono">${h(r.code)}</b> · <span class="op-tag">${lab}</span>`
          + (ln ? `<div class="syinl"><span>${T('O mándale este enlace: lo abre en su celular o computadora, escribe un nombre para su equipo y queda conectado. Sirve una sola vez y vale 15 minutos.', 'Or send this link: they open it on their phone or computer, name the device and it is connected. It works once and lasts 15 minutes.')}</span><div class="gkl" translate="no" id="sy-ln">${h(ln)}</div><div class="acts" style="margin:0"><button class="btn sm" data-sycp="1">${T('Copiar enlace', 'Copy link')}</button>${navigator.share ? `<button class="btn alt sm" data-sysh="1">${T('Compartir', 'Share')}</button>` : ''}</div></div>` : '');
      }
      note(`Invitación creada para un equipo de ${lab}.`);
    };
  }

  /* ---------- 2. chat de huéspedes: No molestar y Salida tarde con un toque ---------- */
  const RX_DND = /^(no molestar:|do not disturb:)/i;
  const RX_LATE = /(salida tarde|late check-?out)/i;
  const RX_T = /(\d{1,2}:\d{2}\s*[ap]\.?\s*m\.?)/i;
  const staffChat = () => { try { return !!me && /^(fd|sup)$/.test(me.k); } catch (_) { return false; } };
  function convSel() { try { return GC.c.find(x => x.id === GCS.sel) || null; } catch (_) { return null; } }
  function pending(c) {
    const out = { dnd: null, late: null }; if (!c || c.end) return out;
    c.m.forEach((m, i) => {
      if (m.by !== 'g' || m.k !== 't' || typeof m.x !== 'string') return;
      const after = c.m.slice(i + 1).filter(x => x.by === 's' && typeof x.x === 'string');
      if (RX_DND.test(m.x) && !after.some(x => /no entraremos|won't come in|DND/i.test(x.x))) out.dnd = m;
      if (RX_LATE.test(m.x) && !after.some(x => /salida tarde|late check-?out/i.test(x.x))) out.late = m;
    });
    return out;
  }
  function paintActs() {
    const hd = D.getElementById('gc-hd'); if (!hd) return;
    let bar = D.getElementById('op-acts');
    const c = convSel(), p = pending(c);
    let r = null; try { r = c && get(c.room); } catch (_) {}
    const dndOn = (() => { try { return r && dnsOf(r) === 'dnd'; } catch (_) { return false; } })();
    const lt = p.late && (p.late.x.match(RX_T) || [])[1];
    const html = !staffChat() || !c || (!p.dnd && !p.late) ? '' : `<div class="op-acts" role="group" aria-label="${T('Pedidos del huésped', 'Guest requests')}">`
      + (p.dnd ? `<span>🌙 ${T('Pide no molestar', 'Asks not to be disturbed')}</span><button type="button" class="btn sm" data-op-dnd="${c.room}">${dndOn ? T('Confirmar al huésped', 'Confirm to guest') : T(`Marcar la ${c.room} en DND`, `Set ${c.room} to DND`)}</button>` : '')
      + (p.late ? `<span>⏰ ${T('Pide salida tarde', 'Asks for late check-out')}${lt ? ` · <b translate="no">${h(lt)}</b>` : ''}</span><button type="button" class="btn sm" data-op-late="${c.room}" data-t="${h(lt || '')}">${T('Aprobar', 'Approve')}</button><button type="button" class="btn alt sm" data-op-lateno="${c.room}">${T('No se puede', 'Not possible')}</button>` : '')
      + '</div>';
    if (!html) { if (bar) bar.remove(); return; }
    if (!bar) { bar = D.createElement('div'); bar.id = 'op-acts'; hd.after(bar); }
    if (bar._h !== html) { bar._h = html; bar.innerHTML = html; }
  }
  setInterval(() => { try { paintActs(); } catch (_) {} }, 1200);
  const GL = (es, e) => { const c = convSel(); return c && c.lg === 'en' ? e : c && c.lg === 'es' ? es : T(es, e); };
  function reply(text) { const c = convSel(); if (!c) return false; try { return gcStaffSend(c.id, { k: 't', x: text.slice(0, 500) }); } catch (_) { return false; } }
  function doDnd(room) {
    let r = null; try { r = get(room); } catch (_) {}
    if (!r || r.status !== 'ocupada') return say(T('Esa habitación ya no está ocupada.', 'That room is no longer occupied.'), true);
    try { if (dnsOf(r) !== 'dnd') dnsSet(room, 'dnd'); } catch (_) {}
    try { if (dnsOf(r) !== 'dnd') return; } catch (_) {}
    reply(GL('Listo: hoy no entraremos a limpiar su habitación (DND). Si después necesita toallas o limpieza, escríbanos aquí.', "Done: we won't come in to clean your room today (DND). If you need towels or cleaning later, message us here."));
    paintActs();
  }
  function doLate(room, t, ok) {
    let r = null; try { r = get(room); } catch (_) {}
    if (!r) return;
    if (ok) {
      const hr = t || T('la hora acordada', 'the agreed time');
      r.lco = { t: hr, by: (me && me.n) || '', at: Date.now() };
      try { all(); } catch (_) { try { scheduleSave(); } catch (__) {} }
      try { notify(`Salida tarde aprobada en la ${room} hasta las ${hr}: no limpiar antes.`, ['hkm', 'sup'], { k: 'lco', room }); } catch (_) {}
      note(`Salida tarde aprobada en la ${room} hasta las ${hr}.`);
      reply(GL(`Su salida tarde está aprobada hasta las ${hr} ¡Disfrute su estadía!`, `Your late check-out is approved until ${hr} Enjoy your stay!`));
      say(T(`Salida tarde de la ${room} aprobada y avisada a Housekeeping.`, `Late check-out for ${room} approved and Housekeeping notified.`));
    } else {
      reply(GL('Lo sentimos, hoy no podemos darle salida tarde porque la habitación ya está reservada. Si necesita guardar maletas, con gusto se las cuidamos en recepción.', "We're sorry, we can't offer a late check-out today because the room is already booked. If you need to store your bags, the front desk will gladly keep them."));
    }
    paintActs();
  }
  /* la salida tarde aprobada se ve en la ventana de la habitación */
  function paintLco(m) {
    if (!m || m.hidden || m.querySelector('#op-lco')) return;
    const t = m.querySelector('.mh h2'), x = t && t.textContent.match(/(\d{1,5})/), tbl = m.querySelector('table.ut'); if (!x || !tbl) return;
    let r = null; try { r = get(+x[1]); } catch (_) {}
    if (!r || !r.lco || r.status !== 'ocupada') return;
    const d = D.createElement('p'); d.id = 'op-lco'; d.className = 'op-lco';
    d.innerHTML = `⏰ ${T('Salida tarde aprobada hasta las', 'Late check-out approved until')} <b translate="no">${h(r.lco.t)}</b>${r.lco.by ? ` · ${h(r.lco.by)}` : ''}`;
    tbl.before(d);
  }
  function hookModal() { const m = D.getElementById('mdl'); if (!m || m._op) return; m._op = 1; new MutationObserver(() => { try { paintLco(m); } catch (_) {} }).observe(m, { childList: true, subtree: true }); paintLco(m); }
  new MutationObserver(hookModal).observe(D.body, { childList: true }); hookModal();

  /* ---------- 3. informe del piloto ---------- */
  const avg = (a, f) => { const v = a.map(f).filter(n => typeof n === 'number' && isFinite(n)); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) / v.length * 10) / 10 : null; };
  function pilotReport() {
    let H = {}; try { H = CWH || {}; } catch (_) {}
    const ks = Object.keys(H).sort(), days = ks.map(k => Object.assign({ k }, H[k]));
    if (!days.length) { say(T('Todavía no hay días cerrados para el informe.', 'There are no closed days for the report yet.'), true); return; }
    const sample = days.some(d => d.s), tot = days.reduce((s, d) => s + (d.ap || 0), 0);
    const arrOk = days.reduce((s, d) => s + ((d.ar && d.ar.ok) || 0), 0), arrT = days.reduce((s, d) => s + ((d.ar && (d.ar.tot || (d.ar.ok || 0) + (d.ar.late || 0))) || 0), 0);
    const first = days.slice(0, Math.min(7, days.length)), last = days.slice(-Math.min(7, days.length));
    const d1 = avg(first, d => d.d), d2 = avg(last, d => d.d), f1 = avg(first, d => d.fp), f2 = avg(last, d => d.fp);
    let tk = { all: 0, done: 0 }; try { tickets.forEach(t => { tk.all++; if (t.state === 'resuelto') tk.done++; }); } catch (_) {}
    let gc = 0; try { gc = GC.c.length; } catch (_) {}
    const fmtD = k => { try { return new Date(k + 'T12:00:00').toLocaleDateString(en() ? 'en-US' : 'es', { day: 'numeric', month: 'short' }); } catch (_) { return k; } };
    const trend = (a, b, lowerIsBetter) => a == null || b == null || a === b ? '' : ((b < a) === lowerIsBetter ? ` <span class="op-up">▲ ${T('mejor', 'better')}</span>` : ` <span class="op-dn">▼ ${T('peor', 'worse')}</span>`);
    let prop = ''; try { prop = PROP; } catch (_) {}
    const rows = days.map(d => `<tr><td>${h(fmtD(d.k))}</td><td class="n">${d.ap ?? '—'}</td><td class="n">${d.fp == null ? '—' : d.fp + '%'}</td><td class="n">${d.d == null ? '—' : d.d + ' min'}</td><td class="n">${d.iw == null ? '—' : d.iw + ' min'}</td></tr>`).join('');
    mdl(`<div id="prt" class="clp cwrep"><div class="mh no-print"><h2>${T('Informe del piloto', 'Pilot report')}</h2><button class="btn alt" data-cx="1" aria-label="${T('Cerrar', 'Close')}">✕</button></div>
<div class="cwrh"><h2>${T('Informe del piloto', 'Pilot report')} · StayDesk</h2><b translate="no">${h(fmtD(ks[0]))} – ${h(fmtD(ks[ks.length - 1]))} · ${days.length} ${T('días', 'days')}</b><small translate="no">${h(prop)}</small></div>
<div class="cwkp"><div class="cwt ap"><span>${T('Habitaciones listas', 'Rooms made ready')}</span><b>${tot}</b></div>
<div class="cwt run"><span>${T('Min. por habitación', 'Min. per room')}</span><b>${avg(days, d => d.d) ?? '—'}</b><em>${d1 != null && d2 != null && days.length > 7 ? `${T('1.ª semana', 'Week 1')} ${d1} → ${T('última', 'last')} ${d2}${trend(d1, d2, true)}` : ''}</em></div>
<div class="cwt qa"><span>${T('Primera pasada', 'First-pass rate')}</span><b>${avg(days, d => d.fp) == null ? '—' : avg(days, d => d.fp) + '%'}</b><em>${f1 != null && f2 != null && days.length > 7 ? `${f1}% → ${f2}%${trend(f1, f2, false)}` : ''}</em></div>
<div class="cwt ins"><span>${T('Espera de inspección', 'Inspection wait')}</span><b>${avg(days, d => d.iw) == null ? '—' : avg(days, d => d.iw) + ' min'}</b></div>
<div class="cwt ap"><span>${T('Llegadas con habitación lista', 'Arrivals with room ready')}</span><b>${arrT ? Math.round(arrOk / arrT * 100) + '%' : '—'}</b></div>
<div class="cwt pen"><span>${T('Órdenes de mantenimiento', 'Maintenance orders')}</span><b>${tk.done}<small>/${tk.all}</small></b><em>${T('resueltas', 'resolved')}</em></div></div>
<p style="margin:6px 0 0">${T(`Conversaciones con huéspedes en el chat: <b>${gc}</b>.`, `Guest chat conversations: <b>${gc}</b>.`)}</p>
<h3>${T('Día por día', 'Day by day')}</h3>
<div style="overflow-x:auto"><table><thead><tr><th>${T('Día', 'Day')}</th><th class="n">${T('Listas', 'Ready')}</th><th class="n">${T('Primera pasada', 'First pass')}</th><th class="n">${T('Min. por hab.', 'Min. per room')}</th><th class="n">${T('Espera de inspección', 'Inspection wait')}</th></tr></thead><tbody>${rows}</tbody></table></div>
${sample ? `<p class="cwnote">${T('Incluye días de ejemplo: en un hotel real solo aparecen los días trabajados con StayDesk.', 'Includes sample days: in a real hotel only days worked with StayDesk appear.')}</p>` : ''}
<p class="cwnote">${T('Un día entra al informe cuando se cierra el resumen de limpieza. Se guardan hasta 60 días.', 'A day enters the report when the cleaning summary closes. Up to 60 days are kept.')}</p>
<div class="acts no-print"><button class="btn" data-dopr="1">${T('Imprimir o guardar en PDF', 'Print or save as PDF')}</button><button class="btn alt" data-cx="1">${T('Cerrar', 'Close')}</button></div></div>`, { room: true });
  }
  /* botón en el resumen del día (Gerencia y supervisión de housekeeping) */
  function addPilotBtn(m) {
    if (!m || m.hidden || m.querySelector('[data-op-pilot]')) return;
    const p = m.querySelector('#prt.cwrep .acts.no-print'); if (!p || m.querySelector('#prt .cwrh h2') && /piloto|Pilot/.test(m.querySelector('#prt .cwrh h2').textContent)) return;
    p.insertAdjacentHTML('beforeend', `<button class="btn alt" data-op-pilot="1">${T('Informe del piloto', 'Pilot report')}</button>`);
  }
  function hookModal2() { const m = D.getElementById('mdl'); if (!m || m._op2) return; m._op2 = 1; new MutationObserver(() => { try { addPilotBtn(m); } catch (_) {} }).observe(m, { childList: true, subtree: true }); addPilotBtn(m); }
  new MutationObserver(hookModal2).observe(D.body, { childList: true }); hookModal2();

  D.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-op-dnd],[data-op-late],[data-op-lateno],[data-op-pilot]'); if (!b) return;
    const d = b.dataset;
    if (d.opDnd && staffChat()) doDnd(+d.opDnd);
    else if (d.opLate && staffChat()) doLate(+d.opLate, d.t || '', true);
    else if (d.opLateno && staffChat()) doLate(+d.opLateno, '', false);
    else if (d.opPilot !== undefined) pilotReport();
  });
  window.sdPilotReport = pilotReport;
})();
