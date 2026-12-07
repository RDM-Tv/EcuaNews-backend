// Histórico de indicadores: normaliza la serie que se envía a la web.
// Solo usa datos reales: filas guardadas por EcuaNews, el valor vigente y, para el WTI,
// la serie pública diaria de FRED (sin clave). Nunca se inventan puntos.
const axios = require('axios');

const PERMITIDAS = new Set(['riesgo_pais', 'gasolina_extra', 'gasolina_ecopais', 'gasolina_super', 'diesel', 'sbu', 'canasta_basica', 'petroleo_wti', 'inflacion']);
const CLAVE_MERCADO = /^(cripto_[1-3]|metal_[a-z]{3,10}|accion_[a-z]{1,5})$/;
const claveHistorialValida = clave => PERMITIDAS.has(clave) || CLAVE_MERCADO.test(String(clave || ''));
const FRED_CSV = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO';

// CSV de FRED → [{ valor, unidad, fuente, registrado_en }] (ignora "." = día sin cotización)
function parseFred(csv, desdeMs = 0) {
  const out = [];
  for (const linea of String(csv || '').split(/\r?\n/)) {
    const m = /^(20\d{2}-\d{2}-\d{2}),(\d+(?:\.\d+)?)$/.exec(linea.trim());
    if (!m) continue;
    const t = Date.parse(m[1] + 'T12:00:00Z');
    const v = Number(m[2]);
    if (!Number.isFinite(t) || !Number.isFinite(v) || v <= 0 || t < desdeMs) continue;
    out.push({ valor: v, unidad: 'USD/barril', fuente: 'FRED', registrado_en: new Date(t).toISOString() });
  }
  return out;
}

let cacheFred = { t: 0, csv: '' };
async function seriePublicaWti(dias) {
  try {
    if (!cacheFred.csv || Date.now() - cacheFred.t > 6 * 3600 * 1000) {
      const r = await axios.get(FRED_CSV, { timeout: 15000, responseType: 'text', transformResponse: [x => x] });
      cacheFred = { t: Date.now(), csv: String(r.data || '') };
    }
    return parseFred(cacheFred.csv, Date.now() - dias * 864e5);
  } catch (e) { return []; }
}

// Une filas propias + serie externa + valor vigente. Una sola lectura por día (gana la más reciente).
function construirSerie({ filas = [], externos = [], actual = null }) {
  const porDia = new Map();
  const poner = (f, prioridad) => {
    const t = Date.parse(f.registrado_en), v = Number(f.valor);
    if (!Number.isFinite(t) || !Number.isFinite(v)) return;
    const dia = new Date(t).toISOString().slice(0, 10), prev = porDia.get(dia);
    if (!prev || prioridad > prev.prioridad || (prioridad === prev.prioridad && t >= prev.t))
      porDia.set(dia, { t, prioridad, p: { valor: v, unidad: f.unidad || null, fuente: f.fuente || null, registrado_en: new Date(t).toISOString() } });
  };
  externos.forEach(f => poner(f, 1));
  filas.forEach(f => poner(f, 2));                 // lo que EcuaNews registró manda sobre la serie externa
  if (actual && actual.valor !== '' && actual.valor != null && actual.actualizado_en)
    poner({ valor: actual.valor, unidad: actual.unidad, fuente: 'Valor vigente', registrado_en: actual.actualizado_en }, 0);
  return [...porDia.values()].sort((a, b) => a.t - b.t).map(x => x.p);
}

module.exports = { PERMITIDAS, parseFred, seriePublicaWti, construirSerie, claveHistorialValida };
