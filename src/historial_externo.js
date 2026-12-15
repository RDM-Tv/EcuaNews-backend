// Histórico público para rellenar las gráficas "Ver evolución" desde el primer día.
// Solo datos reales de fuentes públicas sin clave. Si una fuente falla, se devuelve [] y la gráfica usa lo que EcuaNews guardó.
//  · Petróleo WTI → FRED          · Criptomonedas → CoinGecko (1 año) o Kraken (≈2 años)
//  · Oro, plata, platino → Stooq (spot) o Yahoo (futuros)   · Acciones → Yahoo o Stooq   · SBU → Ministerio del Trabajo
const axios = require('axios');
const { seriePublicaWti } = require('./historial');
const { serieCurada, CLAVES_CURADAS } = require('./serie_curada');

const NAV = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'application/json,text/csv,*/*' };
const SEIS_HORAS = 6 * 3600 * 1000;
const cache = new Map();

const COINGECKO = { BTC: 'bitcoin', ETH: 'ethereum', XRP: 'ripple', BNB: 'binancecoin', SOL: 'solana', TRX: 'tron', DOGE: 'dogecoin', ADA: 'cardano' };
const KRAKEN = { BTC: 'XBTUSD', ETH: 'ETHUSD', XRP: 'XRPUSD', SOL: 'SOLUSD', DOGE: 'XDGUSD', ADA: 'ADAUSD' };
const METALES = { metal_oro: { stooq: 'xauusd', yahoo: 'GC=F' }, metal_plata: { stooq: 'xagusd', yahoo: 'SI=F' }, metal_platino: { stooq: 'xptusd', yahoo: 'PL=F' } };

// Salario básico unificado (USD/mes), vigente cada 1 de enero. Fuente: acuerdos del Ministerio del Trabajo.
const SBU = { 2016: 366, 2017: 375, 2018: 386, 2019: 394, 2020: 400, 2021: 400, 2022: 425, 2023: 450, 2024: 460, 2025: 470, 2026: 482 };   // 2026: acuerdo tripartito (Ministerio del Trabajo); el de 2027 (USD 500) se añade cuando rija

const pt = (ms, v, unidad, fuente) => ({ valor: v, unidad, fuente, registrado_en: new Date(ms).toISOString() });
const valido = v => Number.isFinite(v) && v > 0;
const recortar = (pts, dias) => { const d = Date.now() - dias * 864e5; return pts.filter(p => Date.parse(p.registrado_en) >= d); };

// ── Lectores puros (se prueban sin red) ──
function parseStooqHist(csv, unidad, fuente = 'Stooq') {
  const out = [];
  for (const l of String(csv || '').split(/\r?\n/)) {
    const c = l.split(',');
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(c[0] || '')) continue;
    const v = Number(c[4]);                                  // Date,Open,High,Low,Close,Volume
    const t = Date.parse(c[0] + 'T12:00:00Z');
    if (valido(v) && Number.isFinite(t)) out.push(pt(t, v, unidad, fuente));
  }
  return out;
}
function parseYahooHist(json, unidad, fuente = 'Yahoo Finance') {
  const r = json && json.chart && json.chart.result && json.chart.result[0];
  const ts = r && r.timestamp, cl = r && r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close;
  if (!ts || !cl) return [];
  const out = [];
  ts.forEach((t, i) => { const v = Number(cl[i]); if (valido(v) && Number.isFinite(t)) out.push(pt(t * 1000, v, unidad, fuente)); });
  return out;
}
function parseCoinGeckoHist(json, unidad) {
  return ((json && json.prices) || []).map(([t, v]) => [Number(t), Number(v)]).filter(([t, v]) => Number.isFinite(t) && valido(v)).map(([t, v]) => pt(t, v, unidad, 'CoinGecko'));
}
function parseKrakenHist(json, unidad) {
  const r = json && json.result; if (!r) return [];
  const clave = Object.keys(r).find(k => Array.isArray(r[k]));
  return (clave ? r[clave] : []).map(c => [Number(c[0]) * 1000, Number(c[4])]).filter(([t, v]) => Number.isFinite(t) && valido(v)).map(([t, v]) => pt(t, v, unidad, 'Kraken'));
}
function serieSbu(unidad = 'USD/mes') {
  return Object.entries(SBU).map(([a, v]) => pt(Date.parse(`${a}-01-01T12:00:00Z`), v, unidad, 'Ministerio del Trabajo'));
}
const simboloDe = etiqueta => (String(etiqueta || '').match(/\(([A-Z0-9]{2,6})\)\s*$/) || [])[1] || null;

// ── Descargas ──
async function pedir(url, texto = false) {
  const o = { timeout: 20000, headers: NAV };
  if (texto) Object.assign(o, { responseType: 'text', transformResponse: [x => x] });
  return (await axios.get(url, o)).data;
}
async function primero(...fuentes) {
  for (const f of fuentes) { try { const r = await f(); if (r && r.length > 5) return r; } catch (e) { /* siguiente fuente */ } }
  return [];
}

async function serieExterna(clave, { dias = 1825, etiqueta = '', unidad = '' } = {}) {
  const k = `${clave}|${simboloDe(etiqueta) || ''}`;
  const c = cache.get(k);
  if (c && Date.now() - c.t < SEIS_HORAS) return recortar(c.pts, dias);
  let pts = [];
  if (clave === 'petroleo_wti') pts = await seriePublicaWti(1825);
  else if (clave === 'sbu') pts = serieSbu(unidad || 'USD/mes');
  else if (CLAVES_CURADAS.includes(clave)) pts = serieCurada(clave);   // combustibles, inflación y canasta: cifras verificadas (serie_curada.js)
  else if (/^cripto_[1-3]$/.test(clave)) {
    const s = simboloDe(etiqueta), u = unidad || 'USD';
    if (s) pts = await primero(
      async () => COINGECKO[s] ? parseCoinGeckoHist(await pedir(`https://api.coingecko.com/api/v3/coins/${COINGECKO[s]}/market_chart?vs_currency=usd&days=365&interval=daily`), u) : [],
      async () => KRAKEN[s] ? parseKrakenHist(await pedir(`https://api.kraken.com/0/public/OHLC?pair=${KRAKEN[s]}&interval=1440`), u) : []);
  } else if (METALES[clave]) {
    const m = METALES[clave], u = unidad || 'USD/onza';
    pts = await primero(
      async () => parseStooqHist(await pedir(`https://stooq.com/q/d/l/?s=${m.stooq}&i=d`, true), u, 'Stooq (spot)'),
      async () => parseYahooHist(await pedir(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(m.yahoo)}?interval=1d&range=5y`), u, 'Yahoo Finance (futuros)'));
  } else if (/^accion_[a-z]{1,5}$/.test(clave)) {
    const sym = clave.slice(7).toUpperCase(), u = unidad || 'USD';
    pts = await primero(
      async () => parseYahooHist(await pedir(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=5y`), u),
      async () => parseYahooHist(await pedir(`https://query2.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=5y`), u),
      async () => parseStooqHist(await pedir(`https://stooq.com/q/d/l/?s=${sym.toLowerCase()}.us&i=d`, true), u));
  }
  if (pts.length) cache.set(k, { t: Date.now(), pts });
  return recortar(pts, dias);
}

const fuenteDe = pts => (pts[0] && pts[0].fuente) || '';
const SERIE_EXTERNA_PUBLICA = clave => clave === 'petroleo_wti' || clave === 'sbu' || CLAVES_CURADAS.includes(clave);
module.exports = { serieExterna, fuenteDe, parseStooqHist, parseYahooHist, parseCoinGeckoHist, parseKrakenHist, serieSbu, simboloDe, SBU };
