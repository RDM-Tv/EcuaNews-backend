-- ═══════════════════════════════════════════════════════════════════════════════
-- Corrección inmediata de los precios de combustibles del periodo 12-dic-2026 → 11-ene-2027
-- Supabase → SQL Editor → pegar todo → Run. Se puede ejecutar más de una vez.
-- Valores: Extra y Ecopaís USD 3,081 · Diésel prémium USD 3,019 · Súper (sugerido) USD 4,70.
-- (Antes: Extra/Ecopaís 3,124 · Diésel 3,063 · Súper 5,45.)
-- ═══════════════════════════════════════════════════════════════════════════════
update public.indicadores set valor = '3.081', unidad = 'USD/galón', actualizado_en = now(),
  nota = 'Serie verificada · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.124 · Corregido el 22-12-2026'
 where clave in ('gasolina_extra', 'gasolina_ecopais');
update public.indicadores set valor = '3.019', unidad = 'USD/galón', actualizado_en = now(),
  nota = 'Serie verificada · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.063 · Corregido el 22-12-2026'
 where clave = 'diesel';
update public.indicadores set valor = '4.7', unidad = 'USD/galón', actualizado_en = now(),
  nota = 'Serie verificada · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 5.45 · Corregido el 22-12-2026'
 where clave = 'gasolina_super';

-- El punto del escalón del 12 de diciembre en el historial (si quedó con el valor viejo)
update public.indicadores_historial set valor = '3.081' where clave in ('gasolina_extra', 'gasolina_ecopais') and registrado_en = '2026-12-12T05:00:00Z';
update public.indicadores_historial set valor = '3.019' where clave = 'diesel'          and registrado_en = '2026-12-12T05:00:00Z';
update public.indicadores_historial set valor = '4.7'   where clave = 'gasolina_super'  and registrado_en = '2026-12-12T05:00:00Z';

-- Verificación
select clave, valor, actualizado_en, left(nota, 80) as nota from public.indicadores where clave in ('gasolina_extra','gasolina_ecopais','diesel','gasolina_super') order by clave;
