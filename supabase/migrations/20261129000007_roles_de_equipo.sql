-- StayDesk · el servidor sabe para qué es cada equipo (v31)
--
-- Hasta ahora cualquier equipo vinculado al hotel podía hacer todo en el servidor: crear invitaciones, desvincular otros
-- equipos (también el de Gerencia), guardar el contacto de un huésped o cambiar la información para huéspedes.
-- Ahora cada equipo tiene un uso:
--   gestion    Recepción y Gerencia: todo lo anterior.
--   operacion  Housekeeping, Ingeniería, runners: sincronizan el trabajo y registran objetos perdidos, pero no crean
--              invitaciones, no ven ni quitan otros equipos y no tocan contactos de huéspedes ni la información del hotel.
-- La invitación lleva el uso; solo un equipo de gestión crea invitaciones. Los equipos que ya estaban vinculados quedan
-- como «gestion» para no cortar a nadie: Gerencia puede desvincular los celulares de housekeeping y volver a invitarlos.

alter table public.sd_devices add column if not exists role text not null default 'gestion' check (role in ('gestion', 'operacion'));
alter table public.sd_codes   add column if not exists role text not null default 'gestion' check (role in ('gestion', 'operacion'));

-- invitaciones: ahora con el uso del equipo nuevo
drop function if exists public.sd_device_code(text);
create or replace function public.sd_device_code(p_device text, p_role text default 'gestion')
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; c text; r text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  r := case when p_role = 'operacion' then 'operacion' else 'gestion' end;
  c := public.sd_newcode();
  insert into public.sd_codes(code, hotel_id, expires_at, created_by, role) values (c, dv.hotel_id, now() + interval '15 minutes', dv.id, r);
  return json_build_object('code', c, 'expires_at', now() + interval '15 minutes', 'role', r);
end $$;
revoke execute on function public.sd_device_code(text, text) from public;
grant execute on function public.sd_device_code(text, text) to anon, authenticated;

create or replace function public.sd_register(p_code text, p_name text)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare r public.sd_codes; t text; d uuid; hn text;
begin
  select * into r from public.sd_codes
   where code = upper(trim(coalesce(p_code, ''))) and used_at is null and expires_at > now()
   for update;
  if not found then perform pg_sleep(0.4); return json_build_object('error', 'code'); end if;
  update public.sd_codes set used_at = now() where code = r.code;
  t := encode(gen_random_bytes(32), 'hex');
  insert into public.sd_devices(hotel_id, name, token_hash, role)
       values (r.hotel_id, left(coalesce(p_name, ''), 60), digest(t, 'sha256'), r.role) returning id into d;
  select name into hn from public.sd_hotels where id = r.hotel_id;
  return json_build_object('device_token', t, 'device_id', d, 'hotel_id', r.hotel_id, 'hotel_name', hn, 'role', r.role);
end $$;

-- cada equipo puede preguntar cuál es su uso (para que la app esconda lo que no le toca)
create or replace function public.sd_device_role(p_device text)
returns json language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  return json_build_object('ok', true, 'role', dv.role);
end $$;
revoke execute on function public.sd_device_role(text) from public;
grant execute on function public.sd_device_role(text) to anon, authenticated;

create or replace function public.sd_devices_list(p_device text)
returns json language plpgsql stable security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  return json_build_object('devices', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'created_at', created_at, 'last_seen', last_seen, 'me', id = dv.id, 'role', role) order by created_at), '[]'::json)
                                        from public.sd_devices where hotel_id = dv.hotel_id and revoked_at is null));
end $$;

create or replace function public.sd_revoke(p_device text, p_target uuid)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  update public.sd_devices set revoked_at = now() where id = p_target and hotel_id = dv.hotel_id and revoked_at is null;
  return json_build_object('ok', found);
end $$;

-- contacto del huésped e información del hotel: solo gestión
create or replace function public.sd_guest_contact_set(p_device text, p_room integer, p_guest text, p_email text, p_phone text, p_sms_ok boolean)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; e text; ph text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  if p_room is null or p_room < 1 or p_room > 99999 then return json_build_object('error', 'invalid', 'reason', 'habitación inválida'); end if;
  e  := nullif(lower(trim(coalesce(p_email, ''))), '');
  ph := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  if ph is not null and ph !~ '^\+' and length(ph) = 10 then ph := '+1' || ph; end if;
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
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  select * into c from public.sd_guest_contacts where hotel_id = dv.hotel_id and room = p_room;
  if c.room is null then return json_build_object('ok', true, 'none', true); end if;
  return json_build_object('ok', true, 'has_email', c.email is not null, 'has_phone', c.phone is not null,
                           'sms_ok', c.sms_ok, 'updated_at', c.updated_at, 'old', c.updated_at < now() - interval '30 days');
end $$;

create or replace function public.sd_hotel_info_set(p_device text, p_info jsonb)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; v jsonb;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  if p_info is null or jsonb_typeof(p_info) <> 'object' then return json_build_object('error', 'invalid'); end if;
  v := public.sd_info_clean(p_info);
  insert into public.sd_hotel_info (hotel_id, info, updated_at, device_id) values (dv.hotel_id, v, now(), dv.id)
  on conflict (hotel_id) do update set info = excluded.info, updated_at = excluded.updated_at, device_id = excluded.device_id;
  return json_build_object('ok', true, 'info', v);
end $$;

create or replace function public.sd_welcome_queue(p_device text, p_room integer)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; c public.sd_guest_contacts; nid bigint; hn text;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if dv.role <> 'gestion' then return json_build_object('error', 'role'); end if;
  if p_room is null or p_room < 1 or p_room > 99999 then return json_build_object('error', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtext('wl:' || dv.hotel_id::text));
  if (select count(*) from public.sd_welcome_notices where hotel_id = dv.hotel_id and created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.sd_welcome_notices where device_id = dv.id and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.sd_welcome_notices where hotel_id = dv.hotel_id and room = p_room and created_at > now() - interval '24 hours') >= 3 then
    return json_build_object('error', 'rate');
  end if;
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
