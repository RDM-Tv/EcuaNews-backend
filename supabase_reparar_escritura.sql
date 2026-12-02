-- ════════════════════════════════════════════════════════════════════════════
-- RESCATE: el servidor no puede guardar noticias ("violates row-level security policy")
-- Pasa cuando se ejecutó el PASO 4 de supabase_seguridad.sql pero Render todavía NO escribe con la
-- clave service_role. Esto devuelve el permiso TEMPORALMENTE para que el sitio vuelva a funcionar.
-- Ejecútalo en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists "tmp_escritura_noticias" on public.noticias;
create policy "tmp_escritura_noticias" on public.noticias for all to anon using (true) with check (true);
drop policy if exists "tmp_escritura_push" on public.push_subs;
create policy "tmp_escritura_push" on public.push_subs for all to anon using (true) with check (true);

-- ── Cuando https://ecual-backend.onrender.com/api/health muestre  "escritura":"service_role"  ──
-- vuelve a cerrar el acceso público quitando estas dos políticas (quita los /* y */):
/*
drop policy if exists "tmp_escritura_noticias" on public.noticias;
drop policy if exists "tmp_escritura_push" on public.push_subs;
*/
