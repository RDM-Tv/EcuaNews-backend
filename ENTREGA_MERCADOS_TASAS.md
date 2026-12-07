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
