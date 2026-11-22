-- StayDesk · sd_push más robusto
-- Antes, si una ficha traía «base» o «del» con un tipo raro (por ejemplo base: "dos"), la conversión fallaba fuera del
-- bloque que atrapa errores y se rechazaba el lote completo (hasta 150 cambios). Ahora solo se rechaza esa ficha, con
-- {error:'invalid', reason:'base o del mal formados'}, igual que cualquier ficha que no cumple las reglas.
-- Sin cambios para la app: las fichas bien formadas se guardan igual que antes.

create or replace function public.sd_push(p_device text, p_staff text, p_ops jsonb) returns json
language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare dv public.sd_devices; o jsonb; res jsonb := '[]'::jsonb; cur public.sd_entities; k text; b int; nv int; s bigint; prev jsonb; del boolean;
begin
  select * into dv from public.sd_dev(p_device);
  if dv.id is null then return json_build_object('error', 'device'); end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then return json_build_object('error', 'ops'); end if;
  perform pg_advisory_xact_lock(hashtext(dv.hotel_id::text));
  update public.sd_devices set last_seen = now() where id = dv.id and (last_seen is null or last_seen < now() - interval '1 minute');
  for o in select value from jsonb_array_elements(p_ops) loop
    k := o->>'key';
    if k is null or k !~ '^[a-z]{1,4}:[A-Za-z0-9_.-]{1,40}$' or length(coalesce(o->>'op', '')) not between 8 and 64
       or octet_length(coalesce(o->'data', 'null'::jsonb)::text) > (case when k like 'gc:%' then 400000 else 65536 end) then
      res := res || jsonb_build_array(jsonb_build_object('op', o->>'op', 'key', k, 'error', 'invalid')); continue;
    end if;
    select result into prev from public.sd_ops where hotel_id = dv.hotel_id and op_id = o->>'op';
    if found then res := res || jsonb_build_array(prev); continue; end if;
    -- base y del se leen sin conversiones que puedan fallar: un dato mal formado rechaza solo esa ficha
    b := case when o->'base' is null or jsonb_typeof(o->'base') = 'null' then 0
              when jsonb_typeof(o->'base') = 'number' and (o->>'base') ~ '^[0-9]{1,9}$' then (o->>'base')::int end;
    del := case when o->'del' is null or jsonb_typeof(o->'del') = 'null' then false
                when jsonb_typeof(o->'del') = 'boolean' then (o->>'del')::boolean end;
    if b is null or del is null then
      res := res || jsonb_build_array(jsonb_build_object('op', o->>'op', 'key', k, 'error', 'invalid', 'reason', 'base o del mal formados')); continue;
    end if;
    cur := null;
    select * into cur from public.sd_entities where hotel_id = dv.hotel_id and key = k for update;
    if del and k like 'gc:%' then
      prev := jsonb_build_object('op', o->>'op', 'key', k, 'ok', true, 'v', coalesce(cur.version, 0), 'seq', coalesce(cur.seq, 0));
    elsif (cur.key is null and b = 0) or (cur.key is not null and cur.version = b) then
      begin
        nv := coalesce(cur.version, 0) + 1; s := nextval('public.sd_seq');
        insert into public.sd_entities(hotel_id, key, version, data, deleted, seq, updated_at, device_id, staff)
             values (dv.hotel_id, k, nv, case when del then null else o->'data' end, del, s, now(), dv.id, left(coalesce(p_staff, ''), 24))
        on conflict (hotel_id, key) do update
          set version = excluded.version, data = excluded.data, deleted = excluded.deleted, seq = excluded.seq,
              updated_at = excluded.updated_at, device_id = excluded.device_id, staff = excluded.staff;
        prev := jsonb_build_object('op', o->>'op', 'key', k, 'ok', true, 'v', nv, 'seq', s);
      exception when check_violation or foreign_key_violation or not_null_violation or invalid_text_representation
                  or numeric_value_out_of_range or string_data_right_truncation or datatype_mismatch then
        prev := jsonb_build_object('op', o->>'op', 'key', k, 'error', 'invalid', 'reason', left(sqlerrm, 200));
      end;
    else
      prev := jsonb_build_object('op', o->>'op', 'key', k, 'conflict', true, 'v', coalesce(cur.version, 0), 'data', cur.data,
                                 'del', coalesce(cur.deleted, true), 'seq', coalesce(cur.seq, 0));
    end if;
    insert into public.sd_ops(hotel_id, op_id, device_id, key, result) values (dv.hotel_id, o->>'op', dv.id, k, prev);
    res := res || jsonb_build_array(prev);
  end loop;
  return json_build_object('results', res, 'seq', public.sd_last_seq(dv.hotel_id));
end $function$;
