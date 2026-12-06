-- EcuaNews: tabla de suscripciones push con RLS seguro.
-- El backend debe usar SUPABASE_SERVICE_KEY (service_role/secret key).
-- NO crear políticas para anon/authenticated: las suscripciones contienen endpoints y secretos push.
create table if not exists public.push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  ciudades text[] not null default '{}',
  creado_en timestamptz not null default now()
);
alter table public.push_subs enable row level security;
-- Sin políticas para anon/authenticated: solo service_role (bypass RLS) accede a la tabla.
