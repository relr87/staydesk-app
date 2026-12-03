-- StayDesk · cada equipo recibe y cambia solo los datos de su trabajo (v32)
--
-- Funciones NUEVAS al lado de sd_pull / sd_push (que no cambian): la app que ya está publicada sigue igual; la versión
-- de prueba usa estas. Para un equipo de gestión (Recepción, Gerencia) hacen exactamente lo mismo que las de siempre.
-- Para un equipo de operación (Housekeeping, Ingeniería):
--   * al bajar datos: las habitaciones llegan sin nombre del huésped (dice «Huésped»), sin cuenta y sin datos de la estadía;
--     las llegadas solo con habitación, hora y lo necesario para priorizar la limpieza.
--   * al subir cambios: no puede tocar llegadas; en una habitación el servidor conserva el huésped, la cuenta y la estadía
--     reales, cambie lo que cambie el equipo.

-- lo que ve un equipo de operación de cada registro
create or replace function public.sd_op_view(p_key text, p_data jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case
    when p_data is null or jsonb_typeof(p_data) <> 'object' then p_data
    when p_key like 'rm:%' then
      (p_data - 'folio' - 'stay' - 'guest')
      || case when coalesce(p_data ->> 'guest', '') <> '' then jsonb_build_object('guest', 'Huésped') else '{}'::jsonb end
    when p_key like 'ar:%' then
      (select coalesce(jsonb_object_agg(k, p_data -> k), '{}'::jsonb)
         from unnest(array['id', 'room', 'hora', 'done', 'type', 'adults', 'noches', 'pre', 'warned', 'co']) as k
        where p_data ? k)
    else p_data end
$$;

create or replace function public.sd_pull2(p_device text, p_since bigint)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; ch jsonb; op boolean;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  op := dv.role = 'operacion';
  update public.sd_devices set last_seen = now() where id = dv.id and (last_seen is null or last_seen < now() - interval '1 minute');
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'v', version, 'seq', seq,
                                               'data', case when op then public.sd_op_view(key, data) else data end,
                                               'del', deleted, 'by', device_id) order by seq), '[]'::jsonb)
    into ch
    from (select * from public.sd_entities where hotel_id = dv.hotel_id and seq > coalesce(p_since, 0) order by seq limit 1000) z;
  return json_build_object('changes', ch, 'seq', public.sd_last_seq(dv.hotel_id), 'more', jsonb_array_length(ch) = 1000,
                           'hotel', (select name from public.sd_hotels where id = dv.hotel_id), 'role', dv.role);
end $$;

create or replace function public.sd_push2(p_device text, p_staff text, p_ops jsonb)
returns json language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare dv public.sd_devices; o jsonb; res jsonb := '[]'::jsonb; cur public.sd_entities; k text; b int; nv int; s bigint; prev jsonb; del boolean;
        op boolean; d jsonb;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  op := dv.role = 'operacion';
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then return json_build_object('error', 'ops'); end if;
  perform pg_advisory_xact_lock(hashtext(dv.hotel_id::text));
  update public.sd_devices set last_seen = now() where id = dv.id and (last_seen is null or last_seen < now() - interval '1 minute');
  for o in select value from jsonb_array_elements(p_ops) loop
    k := o->>'key';
    if k is null or k !~ '^[a-z]{1,4}:[A-Za-z0-9_.-]{1,40}$' or length(coalesce(o->>'op', '')) not between 8 and 64
       or octet_length(coalesce(o->'data', 'null'::jsonb)::text) > (case when k like 'gc:%' then 400000 else 65536 end) then
      res := res || jsonb_build_array(jsonb_build_object('op', o->>'op', 'key', k, 'error', 'invalid')); continue;
    end if;
    -- operación: las llegadas solo las cambian Recepción y Gerencia
    if op and k like 'ar:%' then
      res := res || jsonb_build_array(jsonb_build_object('op', o->>'op', 'key', k, 'error', 'role')); continue;
    end if;
    select result into prev from public.sd_ops where hotel_id = dv.hotel_id and op_id = o->>'op';
    if found then res := res || jsonb_build_array(prev); continue; end if;
    b := coalesce((o->>'base')::int, 0);
    del := coalesce((o->>'del')::boolean, false);
    if op and k like 'rm:%' and del then
      res := res || jsonb_build_array(jsonb_build_object('op', o->>'op', 'key', k, 'error', 'role')); continue;
    end if;
    cur := null;
    select * into cur from public.sd_entities where hotel_id = dv.hotel_id and key = k for update;
    d := o->'data';
    -- operación en una habitación: el huésped, la cuenta y la estadía son siempre los del servidor
    if op and k like 'rm:%' and jsonb_typeof(d) = 'object' then
      d := (d - 'guest' - 'folio' - 'stay')
           || coalesce(jsonb_strip_nulls(jsonb_build_object('guest', cur.data -> 'guest', 'folio', cur.data -> 'folio', 'stay', cur.data -> 'stay')), '{}'::jsonb);
    end if;
    if del and k like 'gc:%' then
      prev := jsonb_build_object('op', o->>'op', 'key', k, 'ok', true, 'v', coalesce(cur.version, 0), 'seq', coalesce(cur.seq, 0));
    elsif (cur.key is null and b = 0) or (cur.key is not null and cur.version = b) then
      begin
        nv := coalesce(cur.version, 0) + 1; s := nextval('public.sd_seq');
        insert into public.sd_entities(hotel_id, key, version, data, deleted, seq, updated_at, device_id, staff)
             values (dv.hotel_id, k, nv, case when del then null else d end, del, s, now(), dv.id, left(coalesce(p_staff, ''), 24))
        on conflict (hotel_id, key) do update
          set version = excluded.version, data = excluded.data, deleted = excluded.deleted, seq = excluded.seq,
              updated_at = excluded.updated_at, device_id = excluded.device_id, staff = excluded.staff;
        prev := jsonb_build_object('op', o->>'op', 'key', k, 'ok', true, 'v', nv, 'seq', s);
      exception when check_violation or foreign_key_violation or not_null_violation or invalid_text_representation
                  or numeric_value_out_of_range or string_data_right_truncation or datatype_mismatch then
        prev := jsonb_build_object('op', o->>'op', 'key', k, 'error', 'invalid', 'reason', left(sqlerrm, 200));
      end;
    else
      prev := jsonb_build_object('op', o->>'op', 'key', k, 'conflict', true, 'v', coalesce(cur.version, 0),
                                 'data', case when op then public.sd_op_view(k, cur.data) else cur.data end,
                                 'del', coalesce(cur.deleted, true), 'seq', coalesce(cur.seq, 0));
    end if;
    insert into public.sd_ops(hotel_id, op_id, device_id, key, result) values (dv.hotel_id, o->>'op', dv.id, k, prev);
    res := res || jsonb_build_array(prev);
  end loop;
  return json_build_object('results', res, 'seq', public.sd_last_seq(dv.hotel_id));
end $$;

revoke execute on function public.sd_op_view(text, jsonb) from public, anon, authenticated;
revoke execute on function public.sd_pull2(text, bigint), public.sd_push2(text, text, jsonb) from public;
grant execute on function public.sd_pull2(text, bigint), public.sd_push2(text, text, jsonb) to anon, authenticated;
