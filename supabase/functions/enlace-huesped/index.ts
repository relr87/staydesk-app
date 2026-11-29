// StayDesk · enlace de bienvenida para el huésped (v30).
//
// Al hacer el check-in (o desde la ventana de la habitación), la app pide aquí que se le mande al huésped el enlace
// a su chat. Con la clave de servicio, sd_welcome_queue anota el envío y devuelve el contacto que Recepción guardó.
// El enlace lo arma el servidor: solo con direcciones de la app permitidas (APP_BASES), así nadie puede usar esta
// función para mandar enlaces a otro sitio. A la app solo le vuelve «enviado», «sin contacto» o «error».
//
// Secretos (Supabase → Edge Functions → Secrets): los mismos de aviso-objeto-perdido
//   RESEND_API_KEY, AVISO_FROM, AVISO_REPLY_TO, TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM
//   APP_BASES  opcional: direcciones permitidas separadas por coma (por defecto las de StayDesk)
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const b64u = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const BASES = (Deno.env.get('APP_BASES') || 'https://app.staydeskhotel.com/,https://staydesk-hotel.netlify.app/,https://staydesk-mejoras.netlify.app/,https://staydesk-app.vercel.app/')
  .split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.endsWith('/') ? s : s + '/');

async function sendEmail(to: string, guest: string, hotel: string, room: number, link: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return 'falta la clave RESEND_API_KEY en el servidor';
  const first = (guest || '').trim().split(/\s+/)[0] || '';
  const btn = (t: string) => `<p style="margin:22px 0"><a href="${esc(link)}" style="background:#F7941D;color:#0A1F3D;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;display:inline-block">${t}</a></p>`;
  const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:16px;line-height:1.5;color:#0F1C30;max-width:560px">
<p>Hola${first ? ' ' + esc(first) : ''}:</p>
<p>¡Bienvenido a <b>${esc(hotel)}</b>! Si necesita toallas, sábanas o algo más en la habitación ${room}, o si algo no funciona, escríbanos desde su celular:</p>
${btn('Abrir el chat con el hotel')}
<hr style="border:0;border-top:1px solid #DCE3EE;margin:20px 0">
<p>Hello${first ? ' ' + esc(first) : ''},</p>
<p>Welcome to <b>${esc(hotel)}</b>! If you need towels, sheets or anything else in room ${room}, or if something isn't working, message us from your phone:</p>
${btn('Chat with the hotel')}
<p style="color:#56657A;font-size:13px">Para entrar solo se pide su apellido. / You'll only be asked for your last name.</p>
</div>`;
  const body: Record<string, unknown> = {
    from: Deno.env.get('AVISO_FROM') || 'StayDesk <onboarding@resend.dev>',
    to: [to], subject: `${hotel}: bienvenido / welcome`, html,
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

async function sendSms(to: string, hotel: string, link: string) {
  const sid = Deno.env.get('TWILIO_SID'), tok = Deno.env.get('TWILIO_TOKEN'), from = Deno.env.get('TWILIO_FROM');
  if (!sid || !tok || !from) return 'SMS aún no configurado';
  const msg = `${hotel}: bienvenido. Escríbanos aquí si necesita algo / Welcome, chat with us here: ${link} Responda STOP para no recibir mensajes.`;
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
  const b = await req.json().catch(() => null) as { device?: string; room?: number; base?: string; key?: string } | null;
  const room = Number(b?.room);
  if (!b?.device || !Number.isInteger(room) || room < 1) return json({ error: 'invalid' }, 400);
  const base = BASES.find((x) => x === String(b.base || '')) || BASES[0];
  const pub = /^sb_publishable_[A-Za-z0-9_-]{10,80}$/.test(String(b.key || '')) ? String(b.key) : '';
  if (!pub) return json({ error: 'invalid' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: q, error } = await sb.rpc('sd_welcome_queue', { p_device: b.device, p_room: room });
  if (error) return json({ error: 'server' }, 500);
  if (q?.error) return json(q.error === 'rate' ? { status: 'error', reason: 'ya se mandaron varios enlaces a esta habitación hoy' } : { error: q.error }, q.error === 'device' ? 401 : q.error === 'rate' ? 200 : 400);
  if (q.status === 'sin_contacto') return json({ status: 'sin_contacto' });

  const hotel = q.hotel || 'StayDesk';
  const link = `${base}?huesped&r=${room}#s=${b64u({ u: Deno.env.get('SUPABASE_URL'), k: pub, h: q.hotel_id, n: hotel })}`;
  const done: string[] = [], errs: string[] = [];
  if (q.email) { const e = await sendEmail(q.email, q.guest, hotel, room, link); e ? errs.push(e) : done.push('correo'); }
  if (q.phone && q.sms_ok) { const e = await sendSms(q.phone, hotel, link); e ? errs.push(e) : done.push('sms'); }
  if (!q.email && !(q.phone && q.sms_ok)) errs.push('solo hay teléfono y el huésped no aceptó mensajes de texto');

  const channel = done.length ? done.join('+') : null;
  const status = done.length ? 'enviado' : 'error';
  await sb.rpc('sd_welcome_mark', { p_id: q.id, p_status: status, p_channel: channel, p_error: errs.join(' · ') || null });
  const why = !errs.length ? undefined : errs[0].startsWith('falta la clave') ? 'falta configurar el envío de correos en el servidor'
    : errs[0].startsWith('solo hay teléfono') ? 'el huésped solo dejó teléfono y no aceptó mensajes de texto' : 'no se pudo enviar';
  return json({ status, channel, reason: status === 'error' ? why : undefined });
});
