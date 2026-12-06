# EcuaNews · Tercera entrega

## Alcance sin IA ni consumo de tokens
- Agrupación automática de coberturas relacionadas por similitud textual, categoría y proximidad temporal.
- Comparador por medio: titular, extracto, fuente, fecha y enlace original.
- Agrupación estrictamente no destructiva: no fusiona ni elimina noticias; los candidatos de duplicación se reportan para revisión.
- Histórico de indicadores con registro automático al actualizarse y endpoint público de consulta.
- Alertas personalizadas gratuitas en el navegador, basadas en palabras/temas definidos por el lector y con permiso explícito de notificaciones.
- Seguimiento local de temas, instituciones y nombres; no se envía una lista de intereses al backend.
- Mejoras de índices SQL para consultas de noticias y políticas RLS de solo lectura pública para el histórico.
- Pruebas unitarias para agrupación de coberturas.

## Endpoints nuevos
- `GET /api/coberturas?limit=350&categoria=politica`
- `GET /api/indicadores/historial?clave=petroleo_wti&dias=180`

## Migración obligatoria
Ejecutar `supabase_tercera_entrega.sql` en Supabase. El histórico empieza a acumular datos desde su aplicación; no inventa valores anteriores. Si la tabla no está creada, el endpoint responde 503 con instrucción.

## Seguridad y editorial
La similitud agrupa material para comparar; no significa corroboración ni veracidad. Una nota de un medio no valida otra. Se conservan enlaces y fuentes originales. La limpieza automática de duplicados dejó de borrar registros: informa candidatos y conserva el material para revisión editorial.

## Configuración y límites
- Las alertas del navegador requieren que el lector active el permiso desde el panel de seguimiento.
- El seguimiento se almacena localmente; no sincroniza entre dispositivos ni requiere cuentas nuevas.
- Las notificaciones solo pueden detectar coincidencias entre las noticias cargadas en el navegador; no son un servicio push de servidor en segundo plano.
- El histórico no rellena períodos previos a la migración.
- No incluye IA, APIs de pago, tokens, generación automática de resúmenes ni inferencias de veracidad.
- Android queda preparado como PWA/TWA, no se entrega APK/AAB ni keystore.
