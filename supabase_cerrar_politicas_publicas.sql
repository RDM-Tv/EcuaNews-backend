-- EcuaNews — cierre de políticas públicas peligrosas.
-- EJECUTAR SOLO DESPUÉS de configurar SUPABASE_SERVICE_KEY (service_role/secret key) en Render
-- y confirmar en los logs que el backend escribe con esa clave.
-- Recomendado: respaldo previo y ejecución en Supabase SQL Editor.

begin;

-- Noticias: el público solo necesita lectura. El servidor usa service_role para insertar/actualizar.
alter table public.noticias enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='noticias' and cmd in ('INSERT','UPDATE','DELETE','ALL') loop
    execute format('drop policy %I on public.noticias', p.policyname);
  end loop;
end $$;
drop policy if exists "lectura_publica_noticias" on public.noticias;
create policy "lectura_publica_noticias" on public.noticias for select to anon, authenticated using (true);

-- Suscripciones push: quitar todas las políticas públicas. Solo service_role debe leer/escribir.
do $$
declare p record;
begin
  if to_regclass('public.push_subs') is not null then
    execute 'alter table public.push_subs enable row level security';
    for p in select policyname from pg_policies where schemaname='public' and tablename='push_subs' loop
      execute format('drop policy %I on public.push_subs', p.policyname);
    end loop;
  end if;
end $$;

-- Reportes, eventos, ciclos de fuentes y auditoría: el backend los gestiona con service_role.
-- No crear políticas para anon/authenticated.
DO $$
BEGIN
  IF to_regclass('public.reportes') IS NOT NULL THEN ALTER TABLE public.reportes ENABLE ROW LEVEL SECURITY; END IF;
  IF to_regclass('public.eventos') IS NOT NULL THEN ALTER TABLE public.eventos ENABLE ROW LEVEL SECURITY; END IF;
  IF to_regclass('public.fuentes_ciclos') IS NOT NULL THEN ALTER TABLE public.fuentes_ciclos ENABLE ROW LEVEL SECURITY; END IF;
  IF to_regclass('public.auditoria') IS NOT NULL THEN ALTER TABLE public.auditoria ENABLE ROW LEVEL SECURITY; END IF;
END $$;

-- Indicadores: lectura pública, escritura solo por service_role.
DO $$ BEGIN IF to_regclass('public.indicadores') IS NULL THEN RAISE NOTICE 'La tabla indicadores no existe; ejecuta primero supabase_indicadores.sql'; ELSE ALTER TABLE public.indicadores ENABLE ROW LEVEL SECURITY; DROP POLICY IF EXISTS "lectura_publica_indicadores" ON public.indicadores; CREATE POLICY "lectura_publica_indicadores" ON public.indicadores FOR SELECT TO anon, authenticated USING (true); END IF; END $$;

commit;
