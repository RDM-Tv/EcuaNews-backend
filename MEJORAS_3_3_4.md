# EcuaNews 3.3.4 — Archivo histórico

## Nueva función
- Se incorpora `GET /api/archivo`, separado del feed de actualidad `/api/noticias`.
- Permite consultar noticias por rango de fechas, ciudad, categoría, fuente y palabras clave.
- El rango predeterminado es de 30 días y la paginación devuelve hasta 100 registros por página.
- Las fechas se interpretan según el calendario de Ecuador (America/Guayaquil, UTC-5), con límites de día completos.
- Valida fechas reales, rangos invertidos, categorías, ciudades e identificadores de fuente.
- Devuelve JSON también ante rutas API inexistentes y errores de consulta.
- Se agrega el acceso **Archivo** en la cabecera del sitio, con filtros y paginación.
- Se incrementa la versión del backend a 3.3.4 y la caché PWA a v18 para renovar los recursos.

## Pruebas realizadas
- `node --check backend/src/index.js`: correcto.
- `node --check` sobre los scripts JavaScript inline de `frontend/index.html`: correcto.
- `node --test backend/test/archivo.test.js`: 3 pruebas aprobadas.
- `node --test` global: 49 aprobadas y 6 fallidas por dependencias no instaladas en el entorno (`axios`, `dotenv`, `@supabase/supabase-js`, `rss-parser`). No se considera aprobada la suite completa. Ejecutar `npm ci` y luego `npm test` en el entorno de despliegue.

## Despliegue
1. Publicar `frontend/` en GitHub Pages.
2. Desplegar `backend/` en Render con Node.js 22.
3. En Render, ejecutar `npm ci` durante el build y `npm start` en el arranque.
4. Mantener configuradas `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_KEY` según la configuración existente.
5. Verificar `GET /api/health/ready` y probar `GET /api/archivo?desde=2026-01-01&hasta=2026-01-31`.

No se desplegó en cuentas reales ni se modificaron datos de Supabase durante esta entrega.
