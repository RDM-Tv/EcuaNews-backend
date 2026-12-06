# EcuaNews — Segunda entrega: confiabilidad de indicadores y calidad operativa

## Alcance
Esta entrega continúa sobre los proyectos corregidos de la primera entrega. Conserva el diseño y las funciones actuales; no reemplaza la identidad visual ni modifica la estructura de navegación.

## Cambios incluidos

### Indicadores económicos
- La API pública ahora devuelve `estado_frescura` (`vigente`, `desactualizado` o `sin_dato`) y `edad_horas` por indicador.
- Los umbrales se ajustan a la periodicidad esperada: riesgo país 72 h, WTI 7 días, indicadores mensuales 60 días y SBU 400 días.
- La interfaz muestra cuándo EcuaNews verificó por última vez el dato y diferencia esa fecha de la publicación original. La etiqueta no afirma que el organismo haya publicado un dato nuevo.
- Se conserva el último valor guardado cuando una fuente no puede verificarse; nunca se rellena con una cifra inventada.

### Robustez de actualización
- El proceso de indicadores ahora evita ejecuciones simultáneas entre el cron diario y la acción manual del panel.
- Se endureció el patrón de lectura de CSV de WTI para aceptar solo fechas y números decimales válidos, descartando registros malformados.

### Panel administrativo
- La edición manual de indicadores acepta únicamente las nueve claves previstas en la tabla de EcuaNews.
- Se valida que el valor sea numérico y se limitan caracteres de control y longitud de la nota antes de escribir en Supabase.

### Versión
- Backend actualizado a `3.2.0`.

## Pruebas
- `npm test`: 70 pruebas aprobadas, 0 fallidas.
- Se añadieron pruebas para frescura de datos, datos sin fecha, fechas futuras y rechazo de filas CSV malformadas.
- Se deben repetir pruebas E2E en navegador y validación contra Supabase/Render antes de producción; no se simulan como aprobadas.

## Consideraciones
- `edad_horas` mide la última verificación de EcuaNews (`actualizado_en`), no la antigüedad intrínseca del dato publicado por el organismo.
- Los umbrales son reglas operativas de alerta y deben ajustarse si cambia la frecuencia oficial de publicación.
- La extracción automática sigue dependiendo de la estructura de los sitios fuente. Si un organismo cambia su página, el sistema conserva el último dato y muestra que requiere revisión.

## Despliegue
1. Sustituye el backend anterior por el contenido de `EcuaNews-backend-main/` de este ZIP.
2. Ejecuta `npm ci` y `npm test`.
3. Despliega en Render y confirma `/api/health` con versión `3.2.0`.
4. Publica el frontend de este paquete en GitHub Pages.
5. Abre Servicios → Indicadores y comprueba que las tarjetas indiquen estado y fecha de verificación.
6. En el panel, intenta guardar un valor numérico válido y confirma que un valor con texto sea rechazado.

No se necesita una migración SQL adicional para esta entrega.
