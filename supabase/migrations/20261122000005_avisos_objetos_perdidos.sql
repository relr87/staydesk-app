-- StayDesk · aviso al huésped cuando se encuentra un objeto (Objetos perdidos)
--
-- Recepción guarda el contacto del huésped de cada habitación (correo y/o teléfono). Ese contacto vive en una tabla
-- aparte que NUNCA viaja a los equipos (no está en sd_entities ni en sd_pull): la housekeeper registra el objeto y el
-- servidor le avisa al huésped sin que ella vea el contacto.
--
-- Cómo fluye:
--   1. Recepción/Gerencia: sd_guest_contact_set (o el check-in de la app) guarda el contacto de la habitación.
--   2. Housekeeping registra un objeto → la app llama a la función del servidor «aviso-objeto-perdido» (Edge Function).
--   3. Esa función (con la clave de servicio) llama a sd_lf_queue: anota el aviso y recibe el contacto; envía el correo
--      (Resend) o el SMS (Twilio, cuando esté activo) y anota el resultado con sd_lf_mark.
-- A la app solo le vuelve «enviado», «sin contacto» o «error»; nunca el correo ni el teléfono.
--
-- Límite conocido: el servidor no sabe qué puesto usa cada equipo (eso llega con los roles de equipo). Cualquier equipo
-- vinculado puede guardar un contacto; leerlo solo dice si hay correo/teléfono, sin datos del huésped.
--
-- El contacto NO se borra en el check-out (el objeto casi siempre aparece al limpiar después de la salida): se reemplaza
-- en el siguiente check-in de la habitación y no se usa si tiene más de 30 días.

create table public.sd_guest_contacts (
  hotel_id   uuid not null references public.sd_hotels(id) on delete cascade,
  room       integer not null check (room between 1 and 99999),
  guest      text not null default '' check (length(guest) <= 80),
  email      text check (email is null or (length(email) <= 120 and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
  phone      text check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  sms_ok     boolean not null default false,          -- el huésped aceptó recibir mensajes de texto
  updated_at timestamptz not null default now(),
  device_id  uuid,
  primary key (hotel_id, room),
  check (email is not null or phone is not null)
);

create table public.sd_lf_notices (
  id         bigint generated always as identity primary key,
  hotel_id   uuid not null references public.sd_hotels(id) on delete cascade,
  room       integer not null,
  item       text not null check (length(item) between 1 and 200),
  found_day  date,
  channel    text check (channel in ('correo', 'sms', 'correo+sms')),
  status     text not null default 'pendiente' check (status in ('pendiente', 'enviado', 'sin_contacto', 'error')),
  error      text check (length(error) <= 300),
  device_id  uuid,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index sd_lf_notices_hotel on public.sd_lf_notices (hotel_id, created_at desc);
create index sd_lf_notices_device on public.sd_lf_notices (device_id, created_at desc);
create index sd_lf_notices_room   on public.sd_lf_notices (hotel_id, room, created_at desc);

alter table public.sd_guest_contacts enable row level security;
alter table public.sd_lf_notices     enable row level security;
revoke all on public.sd_guest_contacts, public.sd_lf_notices from anon, authenticated;

-- ─── ayudas ─────────────────────────────────────────────────────────────────
create or replace function public.sd_mask_email(p text) returns text
language sql immutable set search_path to '' as $$
  select case when p is null then null else left(split_part(p, '@', 1), 1) || '•••@' || split_part(p, '@', 2) end
$$;
create or replace function public.sd_mask_phone(p text) returns text
language sql immutable set search_path to '' as $$
  select case when p is null then null else '•••' || right(p, 4) end
$$;

-- ─── Recepción: guardar, ver (enmascarado) y borrar el contacto de una habitación ─
create or replace function public.sd_guest_contact_set(p_device text, p_room integer, p_guest text, p_email text, p_phone text, p_sms_ok boolean)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; e text; ph text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if p_room is null or p_room < 1 or p_room > 99999 then return json_build_object('error', 'invalid', 'reason', 'habitación inválida'); end if;
  e  := nullif(lower(trim(coalesce(p_email, ''))), '');
  ph := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  if ph is not null and ph !~ '^\+' and length(ph) = 10 then ph := '+1' || ph; end if;   -- número de EE. UU. sin código de país
  if e is null and ph is null then
    delete from public.sd_guest_contacts where hotel_id = dv.hotel_id and room = p_room;
    return json_build_object('ok', true, 'cleared', true);
  end if;
  begin
    insert into public.sd_guest_contacts (hotel_id, room, guest, email, phone, sms_ok, updated_at, device_id)
         values (dv.hotel_id, p_room, left(trim(coalesce(p_guest, '')), 80), e, ph, coalesce(p_sms_ok, false) and ph is not null, now(), dv.id)
    on conflict (hotel_id, room) do update
      set guest = excluded.guest, email = excluded.email, phone = excluded.phone, sms_ok = excluded.sms_ok,
          updated_at = excluded.updated_at, device_id = excluded.device_id;
  exception when check_violation then
    return json_build_object('error', 'invalid', 'reason', 'correo o teléfono con formato inválido');
  end;
  return json_build_object('ok', true, 'has_email', e is not null, 'has_phone', ph is not null);
end $$;

create or replace function public.sd_guest_contact_get(p_device text, p_room integer)
returns json language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; c public.sd_guest_contacts;
begin
  -- el servidor no sabe qué puesto usa cada equipo: por eso esta lectura no devuelve nada que identifique al huésped
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  select * into c from public.sd_guest_contacts where hotel_id = dv.hotel_id and room = p_room;
  if c.room is null then return json_build_object('ok', true, 'none', true); end if;
  return json_build_object('ok', true, 'has_email', c.email is not null, 'has_phone', c.phone is not null,
                           'sms_ok', c.sms_ok, 'updated_at', c.updated_at, 'old', c.updated_at < now() - interval '30 days');
end $$;

-- ─── solo la función del servidor (clave de servicio): anotar el aviso, leer el contacto y marcar el resultado ─
create or replace function public.sd_lf_queue(p_device text, p_room integer, p_item text, p_day date)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; c public.sd_guest_contacts; nid bigint; hn text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if p_room is null or length(trim(coalesce(p_item, ''))) = 0 then return json_build_object('error', 'invalid'); end if;
  -- límites: por hotel, por equipo y por habitación (que nadie pueda inundar de mensajes a un huésped)
  -- candado por hotel: el conteo y el registro van juntos, así varios avisos al mismo tiempo no se saltan los límites
  perform pg_advisory_xact_lock(hashtext('lf:' || dv.hotel_id::text));
  if (select count(*) from public.sd_lf_notices where hotel_id = dv.hotel_id and created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.sd_lf_notices where device_id = dv.id and created_at > now() - interval '1 hour') >= 20
     or (select count(*) from public.sd_lf_notices where hotel_id = dv.hotel_id and room = p_room and created_at > now() - interval '24 hours') >= 3 then
    return json_build_object('error', 'rate');
  end if;
  select * into c from public.sd_guest_contacts
   where hotel_id = dv.hotel_id and room = p_room and updated_at > now() - interval '30 days';
  insert into public.sd_lf_notices (hotel_id, room, item, found_day, status, device_id)
       values (dv.hotel_id, p_room, left(trim(p_item), 200), p_day, case when c.room is null then 'sin_contacto' else 'pendiente' end, dv.id)
    returning id into nid;
  select name into hn from public.sd_hotels where id = dv.hotel_id;
  if c.room is null then return json_build_object('id', nid, 'status', 'sin_contacto', 'hotel', hn); end if;
  return json_build_object('id', nid, 'status', 'pendiente', 'hotel', hn, 'guest', c.guest, 'email', c.email, 'phone', c.phone, 'sms_ok', c.sms_ok);
end $$;

create or replace function public.sd_lf_mark(p_id bigint, p_status text, p_channel text, p_error text)
returns void language sql security definer set search_path to 'public' as $$
  update public.sd_lf_notices
     set status = p_status, channel = p_channel, error = left(p_error, 300), sent_at = case when p_status = 'enviado' then now() end
   where id = p_id;
$$;

revoke execute on function public.sd_mask_email(text), public.sd_mask_phone(text),
  public.sd_guest_contact_set(text, integer, text, text, text, boolean), public.sd_guest_contact_get(text, integer),
  public.sd_lf_queue(text, integer, text, date), public.sd_lf_mark(bigint, text, text, text)
  from public, anon, authenticated;
grant execute on function public.sd_guest_contact_set(text, integer, text, text, text, boolean) to anon, authenticated;
grant execute on function public.sd_guest_contact_get(text, integer)                             to anon, authenticated;
grant execute on function public.sd_lf_queue(text, integer, text, date)                          to service_role;
grant execute on function public.sd_lf_mark(bigint, text, text, text)                            to service_role;
