# EcuaNews 3.3.3 — observabilidad, caché y simulador hipotecario

## Cambios de esta fase

1. **Monitor de fuentes:** nuevo módulo `src/monitor.js` que distingue fuentes operativas, retrasadas, degradadas, fallando, desactualizadas y pendientes. Se basa en la última lectura exitosa, no en la cantidad de noticias nuevas; por tanto, un feed sin publicaciones nuevas no se marca erróneamente como caído.
2. **Panel administrativo:** la pestaña Sistema muestra estado individual, última lectura exitosa, antigüedad y último error de cada fuente, además de un resumen por estado.
3. **Health checks separados:** `/api/health/live` verifica que el proceso responde y `/api/health/ready` comprueba conectividad de lectura con Supabase y presencia de una clave privilegiada `service_role`. La ruta de readiness responde HTTP 503 si el backend no está listo para ingerir y persistir noticias.
4. **Health existente compatible:** `/api/health` conserva su respuesta general y ahora usa la versión del paquete para evitar discrepancias.
5. **Tasas más responsables:** la referencia de menor tasa hipotecaria excluye registros marcados como desactualizados para no sugerir una tasa vencida como la mejor disponible.
6. **Caché pública moderada:** noticias (15 s), detalle de noticia (60 s) y RSS (120 s) incorporan `Cache-Control` con `stale-while-revalidate`. Las rutas administrativas y de salud no se cachean.
7. **Simulador hipotecario:** la sección Tasas de interés incorpora una calculadora de cuota mensual, total pagado e intereses estimados. Precarga la menor tasa hipotecaria disponible en los datos devueltos, pero permite cambiarla. No inventa una tasa si no hay datos.
8. **Service worker:** se incrementa la versión de caché para que los clientes reciban el frontend actualizado.
9. **Versión:** backend 3.3.3.

## Verificación local

- `npm test`: 113 pruebas aprobadas, 0 fallidas.
- `node --check` en `src/index.js`, `src/adminplus.js` y `src/monitor.js`.
- Comprobación sintáctica de los scripts inline de `frontend/index.html` y `frontend/admin.html`.

## Despliegue

1. Sustituir los archivos del frontend por el contenido de `frontend/`.
2. Sustituir el backend por el contenido de `backend/` y ejecutar `npm ci` durante el despliegue.
3. Mantener en Render `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `ADMIN_TOKEN` y `CORS_ORIGINS` con sus valores reales. No copiar claves secretas al frontend ni al repositorio.
4. Tras desplegar, comprobar `/api/health`, `/api/health/live` y `/api/health/ready`. La ruta `ready` debe responder HTTP 200 y `ready: true`.
5. Entrar al panel administrativo → Sistema y revisar el estado de las fuentes.

## Migraciones

Esta fase no requiere migraciones nuevas de Supabase. No se ejecutaron cambios en la base alojada ni se modificaron datos reales.

## Límites

El simulador es orientativo y no incluye seguros, comisiones, impuestos, gastos legales ni condiciones particulares. El monitor mide la última lectura del feed, no certifica la veracidad editorial del contenido. La conectividad real de Render y Supabase debe comprobarse después del despliegue.
