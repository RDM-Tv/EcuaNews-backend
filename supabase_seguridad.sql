-- ════════════════════════════════════════════════════════════════════════════
-- EcuaNews 3.0 — Supabase: índices, reportes, temas de alerta y permisos seguros
-- Ejecutar en Supabase → SQL Editor → New query → Run.
-- Es seguro repetirlo (usa "if not exists"). Haz los pasos EN ORDEN.
-- ════════════════════════════════════════════════════════════════════════════

-- ── PASO 1 · Rendimiento: índices para las consultas de la app ───────────────
create index if not exists noticias_publicado_idx   on public.noticias (publicado_en desc, id);
create index if not exists noticias_ciudad_idx      on public.noticias (ciudad, publicado_en desc);
create index if not exists noticias_categoria_idx   on public.noticias (categoria, publicado_en desc);
create index if not exists noticias_fuente_idx      on public.noticias (fuente_id, publicado_en desc);
create index if not exists noticias_url_idx         on public.noticias (url);

-- ── PASO 2 · Reportes de lectores (duplicadas, enlace roto, mala clasificación) ─
create table if not exists public.reportes (
  id          bigint generated always as identity primary key,
  noticia_id  text        not null,
  motivo      text        not null check (motivo in ('duplicada','enlace_roto','categoria_incorrecta','ciudad_incorrecta','otro')),
  nota        text,
  creado_en   timestamptz not null default now()
);
alter table public.reportes enable row level security;     -- solo el servidor (service_role) lee y escribe
create index if not exists reportes_creado_idx on public.reportes (creado_en desc);

-- ── PASO 3 · Alertas por tema (además de por ciudad) ──────────────────────────
alter table public.push_subs add column if not exists categorias text[] not null default '{}';

-- ── PASO 3b · Indicadores económicos (los llenas TÚ, a mano, en Table Editor) ──
-- EcuaNews NO inventa cifras: solo muestra las filas que tengan "valor". Déjalas vacías hasta tener el dato oficial.
create table if not exists public.indicadores (
  clave          text primary key,
  etiqueta       text not null,
  valor          text,                       -- ej. '1.050' · '2,45' · '470'
  unidad         text,                       -- ej. 'puntos' · 'USD/galón' · 'USD'
  nota           text,                       -- ej. 'Fuente: BCE, noviembre 2026'
  orden          int  not null default 100,
  actualizado_en timestamptz not null default now()
);
alter table public.indicadores enable row level security;
drop policy if exists "lectura_publica_indicadores" on public.indicadores;
create policy "lectura_publica_indicadores" on public.indicadores for select to anon, authenticated using (true);
insert into public.indicadores (clave, etiqueta, unidad, orden) values
  ('riesgo_pais',      'Riesgo país',                 'puntos',     10),
  ('gasolina_extra',   'Gasolina Extra',              'USD/galón',  20),
  ('gasolina_ecopais', 'Gasolina Ecopaís',            'USD/galón',  30),
  ('gasolina_super',   'Gasolina Súper',              'USD/galón',  40),
  ('diesel',           'Diésel',                      'USD/galón',  50),
  ('sbu',              'Salario básico unificado',    'USD',        60),
  ('canasta_basica',   'Canasta familiar básica',     'USD',        70),
  ('petroleo_wti',     'Petróleo WTI',                'USD/barril', 80),
  ('inflacion',        'Inflación anual',             '%',          90)
on conflict (clave) do nothing;

-- ── PASO 3c · Panel administrativo: atención de reportes y registro de auditoría ──
alter table public.reportes add column if not exists estado       text not null default 'pendiente' check (estado in ('pendiente','resuelto','descartado'));
alter table public.reportes add column if not exists resuelto_por text;
alter table public.reportes add column if not exists resuelto_en  timestamptz;
create index if not exists reportes_estado_idx on public.reportes (estado, creado_en desc);

create table if not exists public.auditoria (            -- quién hizo qué en el panel (solo lo lee/escribe el servidor)
  id        bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  rol       text not null,
  accion    text not null,
  objetivo  text,
  detalle   text,
  ip        text
);
alter table public.auditoria enable row level security;
create index if not exists auditoria_creado_idx on public.auditoria (creado_en desc);

-- ════════════════════════════════════════════════════════════════════════════
-- PASO 4 · PERMISOS SEGUROS  (hazlo SOLO cuando el paso previo esté confirmado)
--
-- Antes: el servidor escribía con la clave pública "anon", así que CUALQUIERA que la viera
-- (está en /api/config) podía borrar o falsificar noticias y leer las suscripciones push.
--
-- Condición: en Render debe estar SUPABASE_SERVICE_KEY con la clave "service_role" (secreta).
-- Compruébalo: en los registros de Render debe aparecer
--     🔐 Supabase: el servidor escribe con la clave service_role
-- Si aparece el aviso ⚠️ NO ejecutes este paso: el sitio dejaría de guardar noticias.
--
-- Para ejecutarlo, quita los "/*" y "*/" de abajo.
-- ════════════════════════════════════════════════════════════════════════════
/*
do $$
declare p record;
begin
  -- noticias: el público solo puede LEER
  for p in select policyname from pg_policies where schemaname='public' and tablename='noticias' and cmd in ('INSERT','UPDATE','DELETE','ALL') loop
    execute format('drop policy %I on public.noticias', p.policyname);
  end loop;
  -- push_subs: nadie con la clave pública puede ver ni tocar las suscripciones
  for p in select policyname from pg_policies where schemaname='public' and tablename='push_subs' loop
    execute format('drop policy %I on public.push_subs', p.policyname);
  end loop;
end $$;

alter table public.noticias enable row level security;
drop policy if exists "lectura_publica_noticias" on public.noticias;
create policy "lectura_publica_noticias" on public.noticias for select to anon, authenticated using (true);
alter table public.push_subs enable row level security;   -- sin políticas = solo service_role
*/
