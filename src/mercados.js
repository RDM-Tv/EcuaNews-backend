// Mercados en vivo: criptomonedas, metales y acciones.
// Fuentes públicas sin clave. Nunca se inventan datos: si una fuente falla se conserva el valor anterior
// y la web muestra su antigüedad real. Se guardan en la tabla "indicadores" (misma que Economía).
const axios = require('axios');

const UA = 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0; +https://rdm-tv.github.io/EcuaNews/)';
const STABLES = new Set(['usdt', 'usdc', 'dai', 'usde', 'fdusd', 'tusd', 'usds', 'usdd', 'pyusd', 'busd', 'usd1', 'susds', 'steth', 'wbtc', 'wsteth', 'weth']);

// Metales: oro, plata y platino (USD por onza troy)
const METALES = [
  { clave: 'metal_oro', etiqueta: 'Oro', sym: 'XAU', stooq: 'xauusd', orden: 310 },
  { clave: 'metal_plata', etiqueta: 'Plata', sym: 'XAG', stooq: 'xagusd', orden: 320 },
  { clave: 'metal_platino', etiqueta: 'Platino', sym: 'XPT', stooq: 'xptusd', orden: 330 },
];

// Mayores empresas por capitalización de mercado listadas en EE. UU.
const ACCIONES = [
  { clave: 'accion_nvda', etiqueta: 'NVIDIA', sym: 'NVDA', orden: 410 },
  { clave: 'accion_msft', etiqueta: 'Microsoft', sym: 'MSFT', orden: 420 },
  { clave: 'accion_aapl', etiqueta: 'Apple', sym: 'AAPL', orden: 430 },
  { clave: 'accion_googl', etiqueta: 'Alphabet (Google)', sym: 'GOOGL', orden: 440 },
  { clave: 'accion_amzn', etiqueta: 'Amazon', sym: 'AMZN', orden: 450 },
  { clave: 'accion_meta', etiqueta: 'Meta Platforms', sym: 'META', orden: 460 },
  { clave: 'accion_avgo', etiqueta: 'Broadcom', sym: 'AVGO', orden: 470 },
  { clave: 'accion_tsla', etiqueta: 'Tesla', sym: 'TSLA', orden: 480 },
];

const PREFIJOS = ['cripto_', 'metal_', 'accion_'];
const esClaveMercado = clave => PREFIJOS.some(p => String(clave || '').startsWith(p));
const CLAVE_HISTORIAL = /^(cripto_[1-3]|metal_[a-z]{3,10}|accion_[a-z]{1,5})$/;

let enCurso = null;
let ultimoIntento = 0;
let ultimosFallos = [];
const fallosRecientes = () => ultimosFallos.slice();

const numero = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const redondeo = (n, d) => Number(n.toFixed(d));
function decimalesPrecio(n) { return n >= 100 ? 2 : n >= 1 ? 3 : 5; }
function formatoPrecio(n) { return redondeo(n, decimalesPrecio(n)).toString(); }
function pct(actual, previo) {
  const a = numero(actual), p = numero(previo);
  return a && p ? redondeo(((a - p) / p) * 100, 2) : null;
}
function horaEcuador(ms) {
  try { return new Date(ms).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return ''; }
}

// ── Extractores puros (se prueban sin red) ──
function extraerCripto(lista) {
  const filas = Array.isArray(lista) ? lista : [];
  const sel = [];
  for (const c of filas) {
    if (!c || !c.symbol || STABLES.has(String(c.symbol).toLowerCase())) continue;
    const precio = numero(c.current_price);
    if (!precio) continue;
    sel.push({ nombre: String(c.name || c.symbol).slice(0, 40), sym: String(c.symbol).toUpperCase().slice(0, 10), precio, variacion: Number.isFinite(Number(c.price_change_percentage_24h)) ? redondeo(Number(c.price_change_percentage_24h), 2) : null, capitalizacion: numero(c.market_cap), t: Date.parse(c.last_updated) || Date.now() });
    if (sel.length === 3) break;
  }
  return sel;
}
function extraerOroApi(json) {
  const precio = numero(json && json.price);
  if (!precio) return null;
  const t = Date.parse(json.updatedAt) || Date.now();
  return { precio, t };
}
function extraerStooq(csv) {
  const filas = String(csv || '').trim().split(/\r?\n/);
  if (filas.length < 2) return null;
  const c = filas[1].split(',');
  // Symbol,Date,Time,Open,High,Low,Close,Volume
  const cierre = numero(c[6]);
  if (!cierre || /N\/D/i.test(filas[1])) return null;
  const t = Date.parse(`${c[1]}T${c[2] || '00:00:00'}Z`) || Date.now();
  return { precio: cierre, t };
}
function extraerYahoo(json) {
  const meta = json && json.chart && json.chart.result && json.chart.result[0] && json.chart.result[0].meta;
  if (!meta) return null;
  const precio = numero(meta.regularMarketPrice);
  if (!precio) return null;
  const previo = numero(meta.chartPreviousClose) || numero(meta.previousClose);
  return { precio, variacion: pct(precio, previo), t: (Number(meta.regularMarketTime) || 0) * 1000 || Date.now() };
}

function extraerKraken(json) {
  const r = json && json.result; if (!r) return [];
  const MAPA = [['XBT', 'Bitcoin', 'BTC'], ['ETH', 'Ethereum', 'ETH'], ['XRP', 'XRP', 'XRP']];
  const out = [];
  for (const [k, nombre, sym] of MAPA) {
    const par = Object.keys(r).find(x => x.includes(k)); const d = par && r[par];
    const precio = d && numero(d.c && d.c[0]); if (!precio) continue;
    out.push({ nombre, sym, precio, variacion: pct(precio, d.o), capitalizacion: null, t: Date.now() });
  }
  return out;
}
function extraerNasdaq(json) {
  const d = json && json.data && json.data.primaryData; if (!d) return null;
  const precio = numero(String(d.lastSalePrice || '').replace(/[$,]/g, '')); if (!precio) return null;
  const v = Number(String(d.percentageChange || '').replace(/[%+,]/g, ''));
  return { precio, variacion: Number.isFinite(v) ? redondeo(v, 2) : null, t: Date.now() };
}
function extraerFinnhub(json) {
  const precio = numero(json && json.c); if (!precio) return null;
  return { precio, variacion: pct(precio, json.pc), t: (Number(json.t) || 0) * 1000 || Date.now() };
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const NAV = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'application/json,text/plain,*/*', 'Accept-Language': 'en-US,en;q=0.9' };

// ── Descargas ──
async function pedir(url, opciones = {}) {
  return (await axios.get(url, { timeout: 15000, headers: { 'User-Agent': UA, Accept: 'application/json,text/csv,*/*' }, ...opciones })).data;
}

async function leerCripto() {
  let top = [], fuente = 'CoinGecko', motivo = '';
  try { top = extraerCripto(await pedir('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=12&page=1&sparkline=false&price_change_percentage=24h', { headers: NAV })); } catch (e) { motivo = String(e.message || e); }
  if (top.length < 3) {   // CoinGecko limita o bloquea IPs de servidores: respaldo con Kraken (BTC, ETH, XRP)
    try { top = extraerKraken(await pedir('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,XRPUSD', { headers: NAV })); fuente = 'Kraken'; } catch (e) { throw new Error(`CoinGecko: ${motivo || 'sin datos'} · Kraken: ${String(e.message || e)}`); }
  }
  if (top.length < 3) throw new Error(`Sin criptomonedas válidas (CoinGecko: ${motivo || 'sin datos'})`);
  return top.map((c, i) => ({
    clave: `cripto_${i + 1}`, etiqueta: `${c.nombre} (${c.sym})`, valor: formatoPrecio(c.precio), unidad: 'USD', variacion: c.variacion, orden: 210 + i * 10,
    categoria: 'cripto',
    nota: `${fuente} · ${fuente === 'CoinGecko' ? `puesto ${i + 1} por capitalización (sin stablecoins)${c.capitalizacion ? ` · capitalización ≈ US$ ${(c.capitalizacion / 1e9).toFixed(0)} mil millones` : ''}` : 'precio de mercado'} · variación 24 h · dato de ${horaEcuador(c.t)} (hora de Ecuador)`,
  }));
}

async function leerMetal(m) {
  let dato = null, fuente = '';
  try { dato = extraerOroApi(await pedir(`https://api.gold-api.com/price/${m.sym}`)); fuente = 'Gold-API'; } catch (e) { /* respaldo */ }
  if (!dato) { dato = extraerStooq(await pedir(`https://stooq.com/q/l/?s=${m.stooq}&f=sd2t2ohlcv&h&e=csv`, { responseType: 'text', transformResponse: [x => x] })); fuente = 'Stooq'; }
  if (!dato) throw new Error(`Sin precio válido para ${m.etiqueta}`);
  return { clave: m.clave, etiqueta: m.etiqueta, valor: formatoPrecio(dato.precio), unidad: 'USD/onza', variacion: null, orden: m.orden, categoria: 'metal',
    nota: `${fuente} · precio spot por onza troy · dato de ${horaEcuador(dato.t)} (hora de Ecuador)`, simbolo: m.sym };
}

async function leerAccion(a) {
  const intentos = [];
  const probar = async (nombre, fn) => { try { const d = await fn(); if (d) return { d, fuente: nombre }; intentos.push(`${nombre}: sin datos`); } catch (e) { intentos.push(`${nombre}: ${String((e.response && e.response.status) || e.message || e).slice(0, 40)}`); } return null; };
  const clave = process.env.FINNHUB_API_KEY;
  let r = null;
  if (clave) r = await probar('Finnhub', async () => extraerFinnhub(await pedir(`https://finnhub.io/api/v1/quote?symbol=${a.sym}&token=${encodeURIComponent(clave)}`)));
  if (!r) r = await probar('Yahoo Finance', async () => extraerYahoo(await pedir(`https://query1.finance.yahoo.com/v8/finance/chart/${a.sym}?interval=1d&range=1d`, { headers: NAV })));
  if (!r) r = await probar('Yahoo Finance', async () => extraerYahoo(await pedir(`https://query2.finance.yahoo.com/v8/finance/chart/${a.sym}?interval=1d&range=1d`, { headers: NAV })));
  if (!r) r = await probar('Nasdaq', async () => extraerNasdaq(await pedir(`https://api.nasdaq.com/api/quote/${a.sym}/info?assetclass=stocks`, { headers: { ...NAV, Origin: 'https://www.nasdaq.com', Referer: 'https://www.nasdaq.com/' } })));
  if (!r) r = await probar('Stooq', async () => { const s = extraerStooq(await pedir(`https://stooq.com/q/l/?s=${a.sym.toLowerCase()}.us&f=sd2t2ohlcv&h&e=csv`, { responseType: 'text', transformResponse: [x => x] })); return s && { ...s, variacion: null }; });
  if (!r) throw new Error(`Sin cotización para ${a.sym} (${intentos.join(' · ')})`);
  const { d: dato, fuente } = r;
  return { clave: a.clave, etiqueta: a.etiqueta, valor: formatoPrecio(dato.precio), unidad: 'USD', variacion: dato.variacion, orden: a.orden, categoria: 'accion',
    nota: `${fuente} · ${a.sym} · última cotización ${horaEcuador(dato.t)} (hora de Ecuador) · puede tener retraso de hasta 15 min`, simbolo: a.sym };
}

// ── Escritura ──
async function guardar(supabase, fila, conHistorial) {
  const ahora = new Date().toISOString();
  const base = { clave: fila.clave, etiqueta: fila.etiqueta, valor: String(fila.valor), unidad: fila.unidad, nota: fila.nota, orden: fila.orden, actualizado_en: ahora };
  let { error } = await supabase.from('indicadores').upsert({ ...base, categoria: fila.categoria, variacion: fila.variacion }, { onConflict: 'clave' });
  // Si aún no se ejecutó la migración (faltan las columnas categoria/variacion) se guarda sin ellas.
  if (error && /categoria|variacion|schema cache|column/i.test(error.message || '')) ({ error } = await supabase.from('indicadores').upsert(base, { onConflict: 'clave' }));
  if (error) throw error;
  if (conHistorial) {
    const h = await supabase.from('indicadores_historial').insert({ clave: fila.clave, valor: String(fila.valor), unidad: fila.unidad, fuente: String(fila.nota).split('·')[0].trim(), registrado_en: ahora });
    if (h.error && !/does not exist|schema cache/i.test(h.error.message || '')) console.warn('Historial mercado:', h.error.message);
  }
}

// Variación diaria de metales: contra el último registro histórico con más de 20 h de antigüedad.
async function variacionDesdeHistorial(supabase, clave, valor) {
  try {
    const limite = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
    const { data } = await supabase.from('indicadores_historial').select('valor').eq('clave', clave).lte('registrado_en', limite).order('registrado_en', { ascending: false }).limit(1);
    return data && data[0] ? pct(valor, data[0].valor) : null;
  } catch (e) { return null; }
}

async function ejecutar({ grupos = ['cripto', 'metales', 'acciones'], historial = false } = {}) {
  const { supabase, usaServicio } = require('./db');
  if (!usaServicio) return { ok: false, omitido: true, motivo: 'Se requiere SUPABASE_SERVICE_KEY (service_role) para guardar los mercados.' };
  const resultados = [];
  const correr = async (nombre, fn) => {
    try { const filas = await fn(); const lista = Array.isArray(filas) ? filas : [filas]; for (const f of lista) { await guardar(supabase, f, historial); resultados.push({ clave: f.clave, ok: true, valor: f.valor }); } }
    catch (e) { resultados.push({ clave: nombre, ok: false, motivo: String((e && e.message) || e).slice(0, 160) }); }
  };
  if (grupos.includes('cripto')) await correr('cripto', leerCripto);
  if (grupos.includes('metales')) for (const m of METALES) await correr(m.clave, async () => { const f = await leerMetal(m); f.variacion = await variacionDesdeHistorial(supabase, f.clave, f.valor); return f; });
  if (grupos.includes('acciones')) for (const a of ACCIONES) { await correr(a.clave, () => leerAccion(a)); await espera(700); }   // en serie: evita el límite de peticiones por segundo
  const ok = resultados.filter(r => r.ok).length;
  ultimosFallos = resultados.filter(r => !r.ok).map(r => `${r.clave}: ${r.motivo}`).slice(0, 12);
  console.log(`📊 Mercados: ${ok} actualizados / ${resultados.length} revisados`);
  ultimosFallos.forEach(f => console.warn('   ⚠️', f));
  return { ok: true, actualizados: ok, resultados };
}

// Evita ejecuciones simultáneas (cron + visitas).
function actualizarMercados(opciones) {
  if (enCurso) return enCurso;
  ultimoIntento = Date.now();
  enCurso = ejecutar(opciones).finally(() => { enCurso = null; });
  return enCurso;
}

// ¿Está abierta la bolsa de EE. UU.? (lunes a viernes, 9:30–16:00 hora de Nueva York)
function bolsaAbierta(fecha = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(fecha).map(x => [x.type, x.value]));
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return false;
  const m = (Number(p.hour) % 24) * 60 + Number(p.minute);
  return m >= 9 * 60 + 30 && m < 16 * 60;
}

// Actualización perezosa: si alguien abre la pestaña y los datos están viejos, se refrescan en segundo plano.
// Sirve cuando el servidor gratuito se "duerme" y los cron no corrieron.
function gruposVencidos(filas, ahora = Date.now(), abierta = bolsaAbierta(new Date(ahora))) {
  const edadMin = pref => {
    const ts = (filas || []).filter(f => String(f.clave).startsWith(pref)).map(f => Date.parse(f.actualizado_en)).filter(Number.isFinite);
    return ts.length ? (ahora - Math.min(...ts)) / 60000 : Infinity;
  };
  const g = [];
  if (edadMin('cripto_') > 10) g.push('cripto');
  if (edadMin('metal_') > 15) g.push('metales');
  if (edadMin('accion_') > (abierta ? 15 : 360)) g.push('acciones');
  return g;
}
function refrescarSiVencido(filas) {
  if (enCurso || Date.now() - ultimoIntento < 2 * 60 * 1000) return false;
  const grupos = gruposVencidos(filas);
  if (!grupos.length) return false;
  actualizarMercados({ grupos }).catch(e => console.error('Mercados:', e.message));
  return true;
}

module.exports = { fallosRecientes, extraerKraken, extraerNasdaq, extraerFinnhub, actualizarMercados, refrescarSiVencido, gruposVencidos, bolsaAbierta, esClaveMercado, CLAVE_HISTORIAL, extraerCripto, extraerOroApi, extraerStooq, extraerYahoo, pct, formatoPrecio, METALES, ACCIONES };
