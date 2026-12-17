-- ═══════════════════════════════════════════════════════════════════════════════
-- EcuaNews 4.5 — migración de Supabase (se puede ejecutar más de una vez sin riesgo)
-- Supabase → SQL Editor → pegar todo → Run.
-- No borra ni modifica noticias.
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1) Alertas inteligentes: preferencias por dispositivo (tipos, provincias, palabras clave, magnitud mínima)
do $$ begin
  if to_regclass('public.push_subs') is not null then alter table public.push_subs add column if not exists prefs jsonb;
  else raise notice 'No existe push_subs: ejecuta primero push_subs.sql'; end if;
end $$;

-- 2) Mi EcuaNews: preferencias que se sincronizan entre dispositivos (ciudades, temas, seguimientos)
do $$ begin
  if to_regclass('public.perfiles') is not null then alter table public.perfiles add column if not exists prefs jsonb;
  else raise notice 'No existe perfiles: Mi EcuaNews se guardará solo en cada dispositivo'; end if;
end $$;

-- 3) Archivo histórico rápido: índices para consultar por fecha, ciudad y categoría aunque haya cientos de miles de noticias
create index if not exists noticias_publicado_idx      on public.noticias (publicado_en desc);
create index if not exists noticias_cat_publicado_idx  on public.noticias (categoria, publicado_en desc);
create index if not exists noticias_ciu_publicado_idx  on public.noticias (ciudad, publicado_en desc);
create index if not exists noticias_fuente_publicado_idx on public.noticias (fuente_id, publicado_en desc);

-- 4) RETENCIÓN: que ninguna tarea programada borre noticias a los 7 días.
--    El código de EcuaNews 4.5 ya no borra nada solo. Pero si en algún momento programaste una tarea en Supabase
--    (pg_cron) o una función que limpia noticias viejas, seguiría borrando. Este bloque la busca y la desprograma.
do $$
declare j record;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    for j in select jobid, jobname, command from cron.job where command ilike '%noticias%' and command ilike '%delete%' loop
      raise notice 'Desprogramando tarea que borra noticias: % (%) → %', j.jobid, coalesce(j.jobname,'sin nombre'), left(j.command, 200);
      perform cron.unschedule(j.jobid);
    end loop;
  else
    raise notice 'pg_cron no está activado: no hay tareas programadas que revisar.';
  end if;
exception when others then
  raise notice 'No se pudo revisar pg_cron (%). Revisa a mano en Database → Extensions / Integrations → Cron.', sqlerrm;
end $$;

-- 5) Verificación: cuántas noticias hay por antigüedad (si ves filas de hace más de 7 días, el archivo se está conservando)
select
  count(*)                                                        as total,
  count(*) filter (where publicado_en <  now() - interval '7 days')  as mas_de_7_dias,
  count(*) filter (where publicado_en <  now() - interval '30 days') as mas_de_30_dias,
  min(publicado_en)                                               as la_mas_antigua
from public.noticias;

-- 6) (Opcional, recomendado) Seguro anti-borrado: impide borrar noticias de más de 7 días, salvo que se active a propósito.
--    Si luego necesitas borrar algo antiguo a mano:  select set_config('ecuanews.permitir_borrado','si', true);  y luego tu delete, en la misma consulta.
--    Descomenta las líneas siguientes para activarlo.
-- create or replace function public.proteger_archivo() returns trigger language plpgsql as $f$
-- begin
--   if old.publicado_en < now() - interval '7 days' and coalesce(current_setting('ecuanews.permitir_borrado', true), '') <> 'si' then
--     raise exception 'Archivo protegido: no se borran noticias de más de 7 días (ver supabase_v45.sql)';
--   end if;
--   return old;
-- end $f$;
-- drop trigger if exists proteger_archivo_trg on public.noticias;
-- create trigger proteger_archivo_trg before delete on public.noticias for each row execute function public.proteger_archivo();


-- 7) Tablas de posiciones (LigaPro Ecuador y Copa Libertadores): copia de respaldo por si ESPN no responde.
create table if not exists public.tablas_posiciones (
  liga text primary key,
  temporada text,
  datos jsonb not null,
  actualizado_en timestamptz not null default now()
);
alter table public.tablas_posiciones enable row level security;   -- solo la lee/escribe el backend con la clave de servicio


-- 8) (Opcional) Limpieza de lecturas viejas de combustibles. El código ya las ignora al dibujar la gráfica, así que NO es necesario.
--    Si quieres quitarlas de la base: borra las lecturas diarias del actualizador anterior (las válidas se guardan siempre el día 12 a las 05:00 UTC).
-- delete from public.indicadores_historial
--  where clave in ('gasolina_extra','gasolina_ecopais','gasolina_super','diesel')
--    and not (extract(day from registrado_en at time zone 'UTC') = 12 and extract(hour from registrado_en at time zone 'UTC') = 5
--             and extract(minute from registrado_en at time zone 'UTC') = 0);
