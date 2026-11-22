// StayDesk · aviso al huésped cuando Housekeeping encuentra un objeto en su habitación.
//
// La app (equipo vinculado) llama aquí con su token de equipo, la habitación y la descripción del objeto.
// Con la clave de servicio, sd_lf_queue anota el aviso y devuelve el contacto que Recepción guardó para esa habitación.
// Se envía por correo (Resend) y, si el huésped aceptó mensajes de texto, por SMS (Twilio) cuando esté configurado.
// A la app solo le vuelve el resultado: nunca el correo ni el teléfono del huésped.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   obligatorio para enviar correos
//   AVISO_FROM       opcional, remitente; por defecto «StayDesk <onboarding@resend.dev>» (sirve solo para pruebas)
//   AVISO_REPLY_TO   opcional, correo al que responde el huésped (por ejemplo, el de recepción)
//   TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM   opcionales: activan el SMS
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
// la descripción la escribe el personal y va al huésped: sin enlaces, correos ni números de teléfono (evita usarla para estafas)
function cleanItem(s: string) {
  // lista de lo permitido: letras, números, espacios y poca puntuación; se normaliza primero para que no pasen trucos
  // como «pago[.]xyz», letras de ancho completo o caracteres invisibles, y se repite hasta que el texto ya no cambie
  let t = s.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');
  for (let i = 0; i < 4; i++) {
    const before = t;
    t = t.replace(/[^\p{L}\p{N}\s,.'()-]/gu, ' ')               // fuera @ / : [ ] { } < > \\ y demás símbolos
      .replace(/\b(https?|www)\b/gi, ' ')
      .replace(/\S*[\p{L}\p{N}]\.\p{L}{2,}\S*/gu, ' ')              // cualquier cosa con forma de dominio pegada (palabra.palabra), que un celular volvería enlace
      .replace(/(?:\d[\s().,-]*){7,}/g, ' ')                       // 7 o más dígitos: un teléfono
      .replace(/\s+/g, ' ').trim();
    if (t === before) break;
  }
  t = t.slice(0, 80).trim();
  return /\p{L}{3,}/u.test(t) ? t : 'un objeto personal';
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

async function sendEmail(to: string, guest: string, hotel: string, room: number, item: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return 'falta la clave RESEND_API_KEY en el servidor';
  const first = (guest || '').trim().split(/\s+/)[0] || '';
  const subject = `${hotel}: encontramos un objeto en su habitación / We found an item in your room`;
  const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:16px;line-height:1.5;color:#0F1C30;max-width:560px">
<p>Hola${first ? ' ' + esc(first) : ''}:</p>
<p>Al preparar la habitación ${room} de <b>${esc(hotel)}</b> encontramos un objeto que pudo haber dejado: <b>${esc(item)}</b>.</p>
<p>Lo guardamos con cuidado. Responda este correo o llame a recepción para coordinar cómo se lo hacemos llegar.</p>
<hr style="border:0;border-top:1px solid #DCE3EE;margin:20px 0">
<p>Hello${first ? ' ' + esc(first) : ''},</p>
<p>While preparing room ${room} at <b>${esc(hotel)}</b> we found an item you may have left behind: <b>${esc(item)}</b>.</p>
<p>We are keeping it safe. Reply to this email or call the front desk to arrange its return.</p>
</div>`;
  const body: Record<string, unknown> = {
    from: Deno.env.get('AVISO_FROM') || 'StayDesk <onboarding@resend.dev>',
    to: [to], subject, html,
  };
  const reply = Deno.env.get('AVISO_REPLY_TO');
  if (reply) body.reply_to = reply;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (r.ok) return null;
  const t = await r.text().catch(() => '');
  return `Resend ${r.status}: ${t.slice(0, 200)}`;
}

async function sendSms(to: string, hotel: string, room: number, item: string) {
  const sid = Deno.env.get('TWILIO_SID'), tok = Deno.env.get('TWILIO_TOKEN'), from = Deno.env.get('TWILIO_FROM');
  if (!sid || !tok || !from) return 'SMS aún no configurado';
  const msg = `${hotel}: encontramos en la habitación ${room} un objeto que pudo dejar (${item}). Llame a recepción para recuperarlo. / We found an item you may have left in room ${room}. Please call the front desk. Responda STOP para no recibir mensajes.`;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(`${sid}:${tok}`), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ From: from, To: to, Body: msg.slice(0, 600) }),
  });
  if (r.ok) return null;
  const t = await r.text().catch(() => '');
  return `Twilio ${r.status}: ${t.slice(0, 200)}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const b = await req.json().catch(() => null) as { device?: string; room?: number; item?: string; day?: string } | null;
  const room = Number(b?.room), raw = String(b?.item ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!b?.device || !Number.isInteger(room) || room < 1 || raw.length < 2) return json({ error: 'invalid' }, 400);
  const item = cleanItem(raw);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.day ?? '')) ? b.day : null;

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: q, error } = await sb.rpc('sd_lf_queue', { p_device: b.device, p_room: room, p_item: item, p_day: day });
  if (error) return json({ error: 'server' }, 500);
  if (q?.error) return json(q.error === 'rate' ? { status: 'error', reason: 'ya se enviaron varios avisos a esta habitación hoy' } : { error: q.error }, q.error === 'device' ? 401 : q.error === 'rate' ? 200 : 400);
  if (q.status === 'sin_contacto') return json({ status: 'sin_contacto' });

  const hotel = q.hotel || 'StayDesk';
  const done: string[] = [], errs: string[] = [];
  if (q.email) { const e = await sendEmail(q.email, q.guest, hotel, room, item); e ? errs.push(e) : done.push('correo'); }
  if (q.phone && q.sms_ok) { const e = await sendSms(q.phone, hotel, room, item); e ? errs.push(e) : done.push('sms'); }
  if (!q.email && !(q.phone && q.sms_ok)) errs.push('solo hay teléfono y el huésped no aceptó mensajes de texto');

  const channel = done.length ? done.join('+') : null;
  const status = done.length ? 'enviado' : 'error';
  await sb.rpc('sd_lf_mark', { p_id: q.id, p_status: status, p_channel: channel, p_error: errs.join(' · ') || null });
  // a la app solo vuelve el resultado y el medio, sin el contacto
  // el motivo detallado queda en sd_lf_notices; a la app va uno general (el del proveedor podría incluir el correo del huésped)
  const why = !errs.length ? undefined : errs[0].startsWith('falta la clave') ? 'falta configurar el envío de correos en el servidor'
    : errs[0].startsWith('solo hay teléfono') ? 'el huésped solo dejó teléfono y no aceptó mensajes de texto' : 'no se pudo enviar';
  return json({ status, channel, reason: status === 'error' ? why : undefined });
});
