-- EcuaNews · Histórico de riesgo país (36 meses) para la gráfica "Ver evolución".
-- Último dato publicado de cada mes por el Banco Central del Ecuador (EMBI), compilado por Tagline Soluciones.
-- Es un punto por mes, no la serie diaria. Ejecutar en Supabase → SQL Editor. Se puede repetir sin duplicar.
insert into public.indicadores_historial (clave, valor, unidad, fuente, registrado_en)
select v.clave, v.valor, v.unidad, v.fuente, v.registrado_en::timestamptz
from (values
('riesgo_pais',1776,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-01-31T17:00:00Z'),
('riesgo_pais',1420,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-02-29T17:00:00Z'),
('riesgo_pais',1237,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-03-31T17:00:00Z'),
('riesgo_pais',1129,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-04-30T17:00:00Z'),
('riesgo_pais',1281,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-05-31T17:00:00Z'),
('riesgo_pais',1391,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-06-30T17:00:00Z'),
('riesgo_pais',1310,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-07-31T17:00:00Z'),
('riesgo_pais',1247,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-08-31T17:00:00Z'),
('riesgo_pais',1218,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-09-30T17:00:00Z'),
('riesgo_pais',1254,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-10-31T17:00:00Z'),
('riesgo_pais',1287,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-11-30T17:00:00Z'),
('riesgo_pais',1206,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2024-12-31T17:00:00Z'),
('riesgo_pais',947,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-01-31T17:00:00Z'),
('riesgo_pais',1373,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-02-28T17:00:00Z'),
('riesgo_pais',1607,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-03-31T17:00:00Z'),
('riesgo_pais',1194,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-04-30T17:00:00Z'),
('riesgo_pais',1106,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-05-31T17:00:00Z'),
('riesgo_pais',824,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-06-30T17:00:00Z'),
('riesgo_pais',796,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-07-31T17:00:00Z'),
('riesgo_pais',766,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-08-31T17:00:00Z'),
('riesgo_pais',787,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-09-30T17:00:00Z'),
('riesgo_pais',744,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-10-31T17:00:00Z'),
('riesgo_pais',560,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-11-30T17:00:00Z'),
('riesgo_pais',500,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2025-12-31T17:00:00Z'),
('riesgo_pais',444,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-01-31T17:00:00Z'),
('riesgo_pais',489,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-02-28T17:00:00Z'),
('riesgo_pais',510,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-03-31T17:00:00Z'),
('riesgo_pais',415,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-04-30T17:00:00Z'),
('riesgo_pais',420,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-05-31T17:00:00Z'),
('riesgo_pais',420,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-06-30T17:00:00Z'),
('riesgo_pais',440,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-07-31T17:00:00Z'),
('riesgo_pais',414,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-08-31T17:00:00Z'),
('riesgo_pais',488,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-09-30T17:00:00Z'),
('riesgo_pais',576,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-10-31T17:00:00Z'),
('riesgo_pais',587,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-11-30T17:00:00Z'),
('riesgo_pais',590,'puntos','Banco Central del Ecuador · último dato de cada mes (compilado por Tagline Soluciones)','2026-12-09T17:00:00Z')
) as v(clave, valor, unidad, fuente, registrado_en)
where not exists (select 1 from public.indicadores_historial h where h.clave = v.clave and h.registrado_en = v.registrado_en::timestamptz);
