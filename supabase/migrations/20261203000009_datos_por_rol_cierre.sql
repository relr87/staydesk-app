-- StayDesk · cierre de los datos por rol (v32.1)
-- 1. Las funciones de sincronización de siempre (sd_pull / sd_push) rechazan los equipos de operación: así un celular
--    de Housekeeping no puede saltarse el recorte usando las funciones viejas. Hoy todos los equipos son de gestión,
--    por lo que la app publicada no cambia en nada.
-- 2. En el chat de huéspedes (gc:), un equipo de operación ve «Huésped» en lugar del nombre (igual que en la habitación,
--    así la conversación sigue cuadrando con su habitación) y, si sube una conversación, el servidor conserva el nombre real.

create or replace function public.sd_op_view(p_key text, p_data jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case
    when p_data is null or jsonb_typeof(p_data) <> 'object' then p_data
    when p_key like 'rm:%' then
      (p_data - 'folio' - 'stay' - 'guest')
      || case when coalesce(p_data ->> 'guest', '') <> '' then jsonb_build_object('guest', 'Huésped') else '{}'::jsonb end
    when p_key like 'gc:%' then
      (p_data - 'g') || case when coalesce(p_data ->> 'g', '') <> '' then jsonb_build_object('g', 'Huésped') else '{}'::jsonb end
    when p_key like 'ar:%' then
      (select coalesce(jsonb_object_agg(k, p_data -> k), '{}'::jsonb)
         from unnest(array['id', 'room', 'hora', 'done', 'type', 'adults', 'noches', 'pre', 'warned', 'co']) as k
        where p_data ? k)
    else p_data end
$$;

-- las funciones viejas: rechazan equipos de operación; sd_push2: el nombre del huésped del chat lo conserva el servidor
do $$
declare d text; n text; chk constant text := 'if dv.id is null then return json_build_object(''error'', ''device''); end if;';
begin
  d := pg_get_functiondef('public.sd_pull(text,bigint)'::regprocedure);
  if position('''role''' in d) = 0 then
    n := replace(d, chk, chk || E'\n  if dv.role is distinct from ''gestion'' then return json_build_object(''error'', ''role''); end if;');
    if n = d then raise exception 'no se pudo agregar el control de rol'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('public.sd_push(text,text,jsonb)'::regprocedure);
  if position('''role''' in d) = 0 then
    n := replace(d, chk, chk || E'\n  if dv.role is distinct from ''gestion'' then return json_build_object(''error'', ''role''); end if;');
    if n = d then raise exception 'no se pudo agregar el control de rol'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('public.sd_push2(text,text,jsonb)'::regprocedure);
  if position('k like ''gc:%'' and jsonb_typeof(d)' in d) = 0 then
    n := replace(d, E'    if del and k like ''gc:%'' then',
      E'    if op and k like ''gc:%'' and jsonb_typeof(d) = ''object'' then\n      d := (d - ''g'') || coalesce(jsonb_strip_nulls(jsonb_build_object(''g'', cur.data -> ''g'')), ''{}''::jsonb);\n    end if;\n    if del and k like ''gc:%'' then');
    if n = d then raise exception 'no se pudo agregar el control del chat'; end if;
    execute n;
  end if;
end $$;
