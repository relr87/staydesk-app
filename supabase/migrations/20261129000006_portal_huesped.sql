-- StayDesk · portal del huésped por QR (v30)
--
-- 1. Información para huéspedes: hora de salida, wifi, desayuno y teléfono de recepción. Recepción o Gerencia la guardan
--    desde un equipo vinculado; el portal del huésped la lee con el id del hotel que trae su QR. Es la misma información
--    que el hotel pone en la tarjeta de la habitación, así que no contiene nada privado.
-- 2. Enlace de bienvenida: al hacer el check-in, el servidor le manda al huésped (al correo o teléfono que Recepción
--    guardó en sd_guest_contacts) el enlace a su chat. La app nunca recibe el contacto; la función del servidor
--    «enlace-huesped» usa la clave de servicio y estos límites.

create table public.sd_hotel_info (
  hotel_id   uuid primary key references public.sd_hotels(id) on delete cascade,
  info       jsonb not null default '{}'::jsonb check (pg_column_size(info) <= 4000),
  updated_at timestamptz not null default now(),
  device_id  uuid
);

create table public.sd_welcome_notices (
  id         bigint generated always as identity primary key,
  hotel_id   uuid not null references public.sd_hotels(id) on delete cascade,
  room       integer not null,
  channel    text check (channel in ('correo', 'sms', 'correo+sms')),
  status     text not null default 'pendiente' check (status in ('pendiente', 'enviado', 'sin_contacto', 'error')),
  error      text check (length(error) <= 300),
  device_id  uuid,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index sd_welcome_notices_hotel on public.sd_welcome_notices (hotel_id, created_at desc);
create index sd_welcome_notices_room  on public.sd_welcome_notices (hotel_id, room, created_at desc);
create index sd_welcome_notices_dev   on public.sd_welcome_notices (device_id, created_at desc);

alter table public.sd_hotel_info      enable row level security;
alter table public.sd_welcome_notices enable row level security;
revoke all on public.sd_hotel_info, public.sd_welcome_notices from anon, authenticated;

-- solo texto corto en campos conocidos: nada de HTML ni campos inventados
create or replace function public.sd_info_clean(p jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select coalesce(jsonb_object_agg(k, left(regexp_replace(trim(p ->> k), '[<>[:cntrl:]]', '', 'g'), 120)), '{}'::jsonb)
    from unnest(array['checkout', 'wifi', 'wifi_pass', 'breakfast', 'phone', 'note']) as k
   where jsonb_typeof(p -> k) = 'string' and length(trim(p ->> k)) > 0
$$;

create or replace function public.sd_hotel_info_set(p_device text, p_info jsonb)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; v jsonb;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if p_info is null or jsonb_typeof(p_info) <> 'object' then return json_build_object('error', 'invalid'); end if;
  v := public.sd_info_clean(p_info);
  insert into public.sd_hotel_info (hotel_id, info, updated_at, device_id) values (dv.hotel_id, v, now(), dv.id)
  on conflict (hotel_id) do update set info = excluded.info, updated_at = excluded.updated_at, device_id = excluded.device_id;
  return json_build_object('ok', true, 'info', v);
end $$;

-- la lee el portal del huésped (sin sesión) con el id del hotel de su QR, y también los equipos del hotel
create or replace function public.sd_hotel_info_get(p_hotel uuid)
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object('ok', true, 'info', coalesce((select info from public.sd_hotel_info where hotel_id = p_hotel), '{}'::jsonb))
$$;

-- solo la función del servidor (clave de servicio): anotar el envío del enlace y recibir el contacto
create or replace function public.sd_welcome_queue(p_device text, p_room integer)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; c public.sd_guest_contacts; nid bigint; hn text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if p_room is null or p_room < 1 or p_room > 99999 then return json_build_object('error', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtext('wl:' || dv.hotel_id::text));
  if (select count(*) from public.sd_welcome_notices where hotel_id = dv.hotel_id and created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.sd_welcome_notices where device_id = dv.id and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.sd_welcome_notices where hotel_id = dv.hotel_id and room = p_room and created_at > now() - interval '24 hours') >= 3 then
    return json_build_object('error', 'rate');
  end if;
  -- solo el contacto guardado en el check-in de hoy: el servidor no sabe cuándo cambia el huésped de una habitación,
  -- así que un contacto de más de 6 horas puede ser del huésped anterior y no se usa (para eso está el QR)
  select * into c from public.sd_guest_contacts
   where hotel_id = dv.hotel_id and room = p_room and updated_at > now() - interval '6 hours';
  insert into public.sd_welcome_notices (hotel_id, room, status, device_id)
       values (dv.hotel_id, p_room, case when c.room is null then 'sin_contacto' else 'pendiente' end, dv.id)
    returning id into nid;
  select name into hn from public.sd_hotels where id = dv.hotel_id;
  if c.room is null then return json_build_object('id', nid, 'status', 'sin_contacto'); end if;
  return json_build_object('id', nid, 'status', 'pendiente', 'hotel', hn, 'hotel_id', dv.hotel_id,
                           'guest', c.guest, 'email', c.email, 'phone', c.phone, 'sms_ok', c.sms_ok);
end $$;

create or replace function public.sd_welcome_mark(p_id bigint, p_status text, p_channel text, p_error text)
returns void language sql security definer set search_path to 'public' as $$
  update public.sd_welcome_notices
     set status = p_status, channel = p_channel, error = left(p_error, 300), sent_at = case when p_status = 'enviado' then now() end
   where id = p_id;
$$;

revoke execute on function public.sd_info_clean(jsonb), public.sd_hotel_info_set(text, jsonb), public.sd_hotel_info_get(uuid),
  public.sd_welcome_queue(text, integer), public.sd_welcome_mark(bigint, text, text, text)
  from public, anon, authenticated;
grant execute on function public.sd_hotel_info_set(text, jsonb) to anon, authenticated;
grant execute on function public.sd_hotel_info_get(uuid)        to anon, authenticated;
grant execute on function public.sd_welcome_queue(text, integer) to service_role;
grant execute on function public.sd_welcome_mark(bigint, text, text, text) to service_role;
