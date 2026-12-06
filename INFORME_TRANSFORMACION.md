# EcuaNews — Informe de transformación integral

## Entregables
- `EcuaNews-Frontend-Transformacion-Integral.zip`: proyecto web/PWA corregido.
- `EcuaNews-Backend-Transformacion-Integral.zip`: API y backend corregidos (sin `node_modules`; instalar con `npm ci`).

Se trabajó sobre los ZIP originales facilitados en la conversación. Se conservaron la estructura, identidad visual, páginas, panel, categorías, servicios y funciones existentes.

## Cambios principales

### Frontend
1. Se eliminó la posibilidad de cambiar el endpoint del panel con `?api=...`; el panel usa el endpoint configurado en el proyecto. Esto evita enviar el token administrativo a un servidor externo mediante un enlace manipulado.
2. Se agregó una política CSP compatible con los scripts y dependencias actuales, además de limitar objetos y formularios.
3. Se corrigió la condición de carrera de `fetchNews`: una respuesta antigua ya no puede sobrescribir la ciudad, categoría o búsqueda seleccionada más recientemente.
4. El service worker ahora elimina únicamente cachés antiguas con prefijo `ecuanews-`; no borra cachés de otras aplicaciones alojadas en el mismo origen.
5. Se incrementó la versión de caché PWA y se habilitó orientación adaptable.
6. La sección de indicadores muestra una explicación útil cuando la tabla no existe o no se puede leer, en lugar de un estado vacío sin diagnóstico.

### Backend
1. CORS ahora utiliza una lista explícita de orígenes (`CORS_ORIGINS`); por defecto permite el origen de GitHub Pages de EcuaNews.
2. Se añadieron cabeceras defensivas y se mantiene el límite de tamaño de JSON.
3. El token administrativo solo se acepta en la cabecera `x-admin-token`; no se aceptan tokens en parámetros URL.
4. La reclasificación masiva pasó de `GET` a `POST`, evitando que una visita, precarga o enlace ejecute una operación mutante.
5. La función de probar fuentes valida protocolo, credenciales, localhost, IP privadas y resolución DNS. Las redirecciones HTTP hacia hosts/IP privados se bloquean.
6. Las rutas públicas de noticias, detalle y RSS seleccionan solo las columnas necesarias para la aplicación, reduciendo exposición de columnas internas y tamaño de respuesta.
7. El cliente de estadísticas/admin solo se inicializa con clave de servicio privilegiada; no utiliza una clave pública para operaciones administrativas.
8. Se añadió `src/urlsegura.js` y pruebas de regresión para validación de destinos privados y tokens.
9. La API de indicadores devuelve diagnóstico cuando la tabla no está disponible.
10. Se actualizó la versión del backend a `3.1.0` y se añadió `.env.example` sin secretos.

### Supabase / SQL
1. `push_subs.sql` crea la tabla sin políticas públicas de lectura/escritura.
2. `supabase_reparar_escritura.sql` ya no concede permisos peligrosos a `anon`; documenta el procedimiento seguro de recuperación.
3. Se añadió `supabase_cerrar_politicas_publicas.sql` para retirar políticas públicas de escritura en noticias y políticas públicas de suscripciones push, conservando lectura pública de noticias e indicadores.
4. La migración de cierre debe ejecutarse solo después de confirmar que Render utiliza `SUPABASE_SERVICE_KEY` privilegiada.

## Pruebas realizadas
- `npm test`: **65 pruebas aprobadas, 0 fallidas**.
- `node --check`: archivos JavaScript de `src/` y `test/` revisados sin errores de sintaxis.
- JavaScript inline de `index.html` y `admin.html`: revisado con `node --check`.
- `promos.js`: revisado con `node --check`.
- `manifest.webmanifest`, `package.json` y `package-lock.json`: JSON válido.

No se realizaron pruebas E2E en navegador, pruebas contra tu instancia real de Supabase, despliegue en Render/GitHub Pages ni pentest dinámico. No se dispone de acceso autorizado a esas cuentas desde esta entrega.

## Pasos antes de publicar
1. Descomprime el ZIP frontend y publica el contenido de `EcuaNews-main/` en GitHub Pages, conservando rutas y archivos.
2. Descomprime el ZIP backend, instala Node.js 22 o superior y ejecuta `npm ci`.
3. Configura en Render las variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY`, `ADMIN_TOKEN` y `CORS_ORIGINS=https://rdm-tv.github.io`.
4. Rota `ADMIN_TOKEN` si alguna vez se compartió en URL, logs o capturas. No introduzcas claves en el frontend.
5. En Supabase, revisa las políticas RLS activas y ejecuta `supabase_indicadores.sql` si aún no existe la tabla de indicadores.
6. Confirma en Render que el backend usa `service_role`/secret key. Solo entonces, con respaldo previo, ejecuta `supabase_cerrar_politicas_publicas.sql`.
7. Verifica `/api/health`, noticias, panel, indicadores, push y reportes en staging antes de producción.

## Límites importantes
Los valores de indicadores siguen dependiendo de la disponibilidad y estructura de las fuentes externas y de que Supabase tenga la tabla configurada. El backend conserva el último valor verificado cuando una fuente falla; no inventa cifras. El precio Súper es referencial y liberalizado; WTI es una referencia internacional, no el precio del crudo ecuatoriano.
