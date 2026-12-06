# EcuaNews — Informe de la segunda entrega

## Propósito
Continuar la transformación integral sin reemplazar la identidad visual, la navegación ni las funciones existentes. Esta fase se concentra en la confiabilidad de los indicadores económicos y la validación de operaciones del panel.

## Cambios realizados

### 1. Indicadores económicos visibles y transparentes
- La API `/api/indicadores` incorpora `estado_frescura` y `edad_horas` en cada registro.
- Estados posibles: `vigente`, `desactualizado` y `sin_dato`.
- Umbrales operativos: riesgo país 72 horas; WTI 168 horas; inflación, canasta y combustibles 60 días; SBU 400 días.
- El frontend muestra estado, antigüedad de la última verificación y fecha/hora local de esa verificación.
- La interfaz aclara que la verificación de EcuaNews no es necesariamente la fecha de publicación del organismo. Esto evita presentar como “dato nuevo” un dato antiguo que solo volvió a consultarse.

### 2. Actualización más robusta
- Cron y actualización manual comparten una única promesa en curso; se evita ejecutar dos procesos de extracción y escritura al mismo tiempo.
- El lector CSV del WTI valida estrictamente el formato de fecha y el valor decimal. Las filas malformadas se descartan.
- Se conserva el último dato conocido cuando no se logra verificar uno nuevo.

### 3. Validación del panel
- Solo se pueden modificar las nueve claves de indicadores definidas por EcuaNews.
- Los valores deben ser numéricos y respetar límites de longitud y precisión.
- Se eliminan caracteres de control de las notas antes de guardarlas.

### 4. Versión
- Backend: `3.2.0`.
- No se requiere una migración SQL adicional.

## Validación técnica
- Backend: **70 pruebas aprobadas, 0 fallidas** (`npm test`).
- Sintaxis: archivos JavaScript de `src/` y `test/` aprobados con `node --check`.
- Frontend: `promos.js` y 3 bloques JavaScript inline de `index.html` aprobados con `node --check`.
- Se comprobó que `package.json` y `package-lock.json` coinciden en versión.

## Archivos entregados
- `EcuaNews-Frontend-Segunda-Entrega.zip`
- `EcuaNews-Backend-Segunda-Entrega.zip`
- Este informe.

## Despliegue
1. Sustituye el frontend en GitHub Pages por el contenido de `EcuaNews-main/` del ZIP frontend.
2. Sustituye el backend en Render por el contenido de `EcuaNews-backend-main/` del ZIP backend.
3. Ejecuta `npm ci` y `npm test` en el backend antes de desplegar.
4. Confirma `/api/health`: debe informar versión `3.2.0`.
5. Abre EcuaNews → Servicios → Indicadores y verifica que cada tarjeta muestre su estado y fecha de última verificación.
6. En el panel, prueba un valor numérico válido y otro con letras; el segundo debe rechazarse.

## Lo que no se ha podido validar desde esta entrega
- No se accedió a la instancia real de Supabase, Render ni GitHub Pages.
- No se ejecutó un navegador E2E contra el sitio publicado.
- No se confirmó la vigencia real de cada cifra en el instante del despliegue; las fuentes externas pueden cambiar su estructura o publicar con retraso.
- Los umbrales son alertas operativas basadas en la periodicidad prevista, no certificaciones de vigencia oficial.

**Recomendación:** publicar primero en un entorno de prueba, comprobar indicadores y panel, y después promover a producción.
