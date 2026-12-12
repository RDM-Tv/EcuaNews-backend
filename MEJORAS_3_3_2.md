# EcuaNews 3.3.2 — correcciones de estabilización

## Cambios aplicados

1. **Retención histórica no destructiva:** se desactivó la eliminación automática de noticias anteriores a siete días. `cleanOldNews()` ahora devuelve un resultado de retención no destructiva y no ejecuta `DELETE` sobre `noticias`.
2. **Actualización manual protegida:** `POST /api/fetch` exige `x-admin-token`. Las solicitudes sin autorización reciben HTTP 401; una actualización ya en curso responde HTTP 409; una nueva actualización autorizada responde HTTP 202.
3. **Health check más informativo:** `/api/health` conserva HTTP 200 para comprobar vida del proceso, pero ahora informa `ready`, `estado` y el diagnóstico de escritura de Supabase. Si falta `SUPABASE_SERVICE_KEY`, el estado queda explícitamente degradado.
4. **Versión:** backend y package-lock actualizados a 3.3.2.

## Configuración obligatoria en Render

- `SUPABASE_URL`: URL del proyecto Supabase.
- `SUPABASE_ANON_KEY`: clave pública para operaciones sujetas a RLS.
- `SUPABASE_SERVICE_KEY`: clave secreta de servicio del backend. No debe colocarse en el frontend, repositorio público ni capturas.
- `ADMIN_TOKEN`: clave administrativa larga y única.
- `CORS_ORIGINS`: dominios exactos autorizados, separados por comas.

La clave `service_role` debe guardarse únicamente como variable secreta del backend. Nunca se debe publicar.

## Verificaciones

- Ejecutar `npm test` en el backend.
- Confirmar en `/api/health` que `ready` sea `true` y `estado` sea `operativo`.
- Confirmar que `POST /api/fetch` sin `x-admin-token` devuelve 401.
- Confirmar que el panel administrativo puede iniciar la actualización con el token correcto.
- Verificar en Supabase que las políticas RLS sigan restringiendo perfiles y favoritos por usuario.

## Límites de esta entrega

No se modificó el esquema de Supabase ni se ejecutaron migraciones en el proyecto alojado. Tampoco se pudo verificar desde este entorno el despliegue real de Render, las variables secretas, las fuentes externas ni la configuración RLS activa. Las funciones nuevas que requieran tablas o servicios externos deben implementarse después de confirmar esos contratos de datos.
