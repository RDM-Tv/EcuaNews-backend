# Entrega: Mercados y Tasas de interés

## Pasos (en este orden)
1. **Supabase → SQL Editor**: pegar y ejecutar `supabase_mercados_tasas.sql` (se puede repetir sin duplicar).
2. **GitHub (backend)**: subir los archivos de esta carpeta (misma ruta). Render se reinicia solo.
3. **GitHub (frontend)**: subir `index.html`, `admin.html` y `sw.js`.
4. Abrir Servicios → **Mercados** (la primera vez tarda hasta ~20 s en cargar).

## Qué se actualiza solo
- Cripto (3 principales sin stablecoins) y metales (oro, plata, platino): cada 10 min.
- Acciones (NVDA, MSFT, AAPL, GOOGL, AMZN, META, AVGO, TSLA): cada 15 min en horario bursátil.
- Si el servidor gratuito estaba dormido, al abrir la pestaña se refrescan solos los datos vencidos.
- Un punto diario (06:15) alimenta el botón "Ver evolución".

## Qué NO se actualiza solo
Tasas hipotecarias, de ahorro y plazo fijo por banco: no existe fuente pública única; cada banco publica un PDF mensual.
Se cargan desde el panel admin → **Tasas de interés** (con fuente y fecha). Pasados 50 días la web avisa "Revisar antigüedad".

## Datos iniciales
Promedios del BCE (septiembre 2026), Banco Bolivariano (nov 2026) y Banco Pichincha (nov 2026). Faltan Guayaquil, Pacífico, Produbanco, etc.

## Límite conocido
Las fuentes de mercados (CoinGecko, Gold-API, Yahoo, Stooq) son gratuitas y no oficiales; no pude probarlas contra la red real desde mi entorno (solo con datos simulados). Si alguna falla, la web conserva el último valor y muestra su antigüedad; revisa `/api/mercados` y los logs de Render.

## Si alguna fuente falla desde Render
- Cripto: CoinGecko primero, respaldo Kraken (BTC, ETH, XRP).
- Acciones: Yahoo (2 hosts) → Nasdaq → Stooq. Para máxima fiabilidad crea una clave gratis en finnhub.io y agrégala en Render como `FINNHUB_API_KEY` (se usa primero).
- Admin → Indicadores → "Actualizar mercados ahora" muestra el motivo exacto de cada fallo.

## Ampliación de tasas (v3.6 y v3.7)
Ejecutar también `supabase_tasas_ampliacion.sql` (después del primero). Agrega: planes del Gobierno (Miti-Miti, Yapa Pa' Tu Casa),
BIESS/IESS (Credicasa y demás hipotecarios), Banco del Pacífico y Produbanco (hipotecario).
Pendiente de verificar y cargar: Banco Guayaquil, Banco Internacional, Banco Rumiñahui y ahorro/plazo fijo de Pacífico y Produbanco.
Se cargan desde el panel admin → Tasas de interés, o pasándome el PDF de tarifas de cada banco.

## v3.7 — más bancos y BCE automático
1. Ejecutar `supabase_tasas_bancos.sql` (agrega Banco Internacional, Pacífico, Guayaquil y ProCredit; pone el BCE de diciembre).
2. Subir el backend (nuevo `src/tasas_bce.js`): lee cada día la página oficial del BCE y renueva solo los promedios y topes
   (inmobiliario, VIP, VIS, ahorro y plazo fijo). Si la página cambia de formato, no escribe nada y deja el aviso en el log de Render.
3. Admin → Tasas de interés → "Actualizar promedios del BCE ahora" fuerza la lectura y muestra el motivo si falla.
Pendiente: Banco Rumiñahui y ahorro/plazo fijo de Produbanco y Pichincha-hipotecario (sin documento oficial legible).
