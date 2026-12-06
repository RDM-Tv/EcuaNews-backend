# EcuaNews — notas de despliegue seguro

## Variables requeridas
- `SUPABASE_URL`: URL del proyecto Supabase.
- `SUPABASE_SERVICE_KEY`: clave secreta de servidor (service_role/secret key); nunca publicar en frontend.
- `ADMIN_TOKEN`: clave fuerte y única para superadministración.
- `CORS_ORIGINS`: lista separada por comas de orígenes exactos autorizados. Ejemplo de producción: `https://rdm-tv.github.io`. Agrega un origen local solo durante desarrollo y retíralo al publicar.

El backend conserva un modo de lectura pública con la clave anon cuando no está disponible la clave de servicio, pero las operaciones de escritura y tareas administrativas pueden fallar. Configura la clave secreta únicamente como variable privada del proveedor de hosting.

## Cambios de seguridad de esta entrega
- CORS limitado a una lista explícita; `Origin` ausente sigue permitido para comunicación servidor-servidor y health checks.
- Cabeceras defensivas y límite de JSON.
- Tokens administrativos únicamente por `x-admin-token`; no se aceptan tokens en query strings.
- Reclasificación masiva convertida a `POST` para evitar mutaciones mediante enlaces/precarga GET.
- Prueba de fuentes rechaza localhost, IP privadas y dominios que resuelvan a direcciones privadas.
- Panel frontend usa endpoint API fijo, evitando que un parámetro `?api=` capture el token administrativo.
- Service worker elimina exclusivamente cachés antiguas con prefijo `ecuanews-`.
- Consultas de noticias ignoran respuestas fuera de orden.

## Acciones manuales obligatorias antes de producción
1. Configura `CORS_ORIGINS` con el dominio real donde publiques EcuaNews y elimina los orígenes de desarrollo.
2. Rota `ADMIN_TOKEN` y cualquier token que haya sido expuesto previamente en URLs, capturas o logs.
3. En Supabase, revisa las políticas RLS activas de `noticias`, `reportes`, `push_subs`, `eventos`, `fuentes_ciclos`, `indicadores` y `auditoria`. Los archivos SQL del repositorio no prueban qué políticas están activas en el proyecto remoto.
4. Confirma que las tablas/RPC del panel (`eventos`, `fuentes_ciclos`, `admin_resumen`, `admin_fuentes`) existen y tienen permisos mínimos.
5. Ejecuta pruebas E2E y una revisión de seguridad dinámica contra un entorno de staging; esta entrega no se conecta a tus cuentas Render/Supabase ni despliega automáticamente.

## Pruebas
Ejecutar con Node.js 22 o superior: `npm test`.

## Migraciones SQL incluidas
- `push_subs.sql`: crea la tabla de suscripciones sin políticas públicas.
- `supabase_cerrar_politicas_publicas.sql`: elimina políticas públicas de escritura en noticias y elimina todas las políticas públicas de push_subs; conserva lectura pública de noticias e indicadores.
- `supabase_reparar_escritura.sql`: reemplaza el antiguo script de rescate inseguro; ya no concede permisos de escritura a `anon`.

Ejecuta el cierre de políticas solo después de verificar que Render usa la clave secreta de servicio; de lo contrario, las tareas de escritura se detendrán por RLS (que es preferible a exponer la base de datos).

## Tercera entrega
Consulta `TERCERA_ENTREGA.md` y ejecuta `supabase_tercera_entrega.sql` para habilitar el histórico de indicadores. La agrupación de coberturas es heurística y no destructiva; no equivale a verificación de hechos.
