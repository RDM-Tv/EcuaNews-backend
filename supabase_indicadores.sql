-- EcuaNews · Migración de indicadores económicos públicos y actualizables
-- Ejecutar en Supabase SQL Editor. Idempotente: no reemplaza valores ya guardados.
create table if not exists public.indicadores (
  clave text primary key,
  etiqueta text not null,
  valor text,
  unidad text,
  nota text,
  orden integer not null default 100,
  actualizado_en timestamptz not null default now()
);
alter table public.indicadores enable row level security;
drop policy if exists "lectura_publica_indicadores" on public.indicadores;
create policy "lectura_publica_indicadores"
  on public.indicadores for select to anon, authenticated using (true);

insert into public.indicadores (clave, etiqueta, unidad, orden) values
  ('riesgo_pais','Riesgo país','puntos',10),
  ('gasolina_extra','Gasolina Extra','USD/galón',20),
  ('gasolina_ecopais','Gasolina Ecopaís','USD/galón',30),
  ('gasolina_super','Gasolina Súper (referencial)','USD/galón',40),
  ('diesel','Diésel Premium','USD/galón',50),
  ('sbu','Salario básico unificado','USD',60),
  ('canasta_basica','Canasta familiar básica','USD',70),
  ('petroleo_wti','Petróleo WTI','USD/barril',80),
  ('inflacion','Inflación anual','%',90)
on conflict (clave) do update set
  etiqueta = excluded.etiqueta,
  unidad = excluded.unidad,
  orden = excluded.orden;
