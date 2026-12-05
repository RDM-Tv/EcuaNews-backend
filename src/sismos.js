// ─── SISMOS DE VARIAS REDES ──────────────────────────────────────────────────
// Combina USGS, EMSC (Centro Sismológico Euro-Mediterráneo) y GEOFON (GFZ Potsdam) en un solo listado
// para Ecuador y Galápagos, sin repetir el mismo sismo. Se consulta desde el servidor (evita bloqueos CORS
// del navegador) y se guarda 2 minutos. Si una red no responde, las otras siguen funcionando.
const axios = require('axios');

const BOX = { minlat: -5.2, maxlat: 1.8, minlon: -92.2, maxlon: -75.0 };
const MAG_MIN = 3.5;

// Territorio ecuatoriano: continente y Galápagos (se descartan zonas del mar lejanas, Colombia y Perú)
function enEcuador(lat, lon) {
  const continente = lon >= -81.3 && lon <= -75.0 && lat >= -5.2 && lat <= 1.8;
  const galapagos = lon >= -92.2 && lon <= -89.0 && lat >= -2.2 && lat <= 1.8;
  return continente || galapagos;
}

const num = v => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

function parseUsgs(j) {
  return ((j && j.features) || []).map(f => {
    const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [];
    return { red: 'USGS', mag: num(p.mag), lugar: p.place || '', t: Number(p.time), lat: num(c[1]), lon: num(c[0]), prof: num(c[2]) || 0, url: p.url || '' };
  });
}
function parseEmsc(j) {
  return ((j && j.features) || []).map(f => {
    const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [];
    return { red: 'EMSC', mag: num(p.mag), lugar: p.flynn_region || p.region || '', t: new Date(p.time).getTime(), lat: num(p.lat ?? c[1]), lon: num(p.lon ?? c[0]), prof: Math.abs(num(p.depth ?? c[2]) || 0),
      url: p.unid ? `https://www.emsc-csem.org/Earthquake_information/earthquake.php?id=${encodeURIComponent(p.unid)}` : '' };
  });
}
// Formato FDSN "text": EventID|Time|Lat|Lon|Depth|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|Location
function parseGeofon(txt) {
  return String(txt || '').split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => {
    const c = l.split('|');
    if (c.length < 13) return null;
    const t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(c[1]) ? c[1] : c[1] + 'Z').getTime();
    return { red: 'GEOFON', mag: num(c[10]), lugar: c[12].trim(), t, lat: num(c[2]), lon: num(c[3]), prof: num(c[4]) || 0, url: `https://geofon.gfz.de/eqinfo/event.php?id=${encodeURIComponent(c[0])}` };
  }).filter(Boolean);
}

const distGrados = (a, b) => Math.hypot(a.lat - b.lat, a.lon - b.lon);
const PRIORIDAD = { USGS: 0, EMSC: 1, GEOFON: 2 };

// Une los listados: el mismo sismo reportado por varias redes (hora ±2 min, a menos de 1,5°) se muestra una sola vez
function combinar(listas) {
  const todos = listas.flat().filter(s => s && s.mag != null && s.mag >= MAG_MIN && Number.isFinite(s.t) && s.lat != null && s.lon != null && enEcuador(s.lat, s.lon))
    .sort((a, b) => PRIORIDAD[a.red] - PRIORIDAD[b.red] || b.t - a.t);
  const out = [];
  for (const s of todos) {
    const igual = out.find(o => Math.abs(o.t - s.t) <= 120000 && distGrados(o, s) <= 1.5);
    if (igual) { if (!igual.fuentes.includes(s.red)) igual.fuentes.push(s.red); continue; }
    out.push({ ...s, fuentes: [s.red] });
  }
  return out.sort((a, b) => b.t - a.t).map(({ red, ...r }) => r);
}

let cache = { t: 0, d: null };
async function sismos(dias = 7) {
  if (cache.d && Date.now() - cache.t < 120000) return cache.d;
  const ini = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 19);
  const q = { timeout: 12000, headers: { 'User-Agent': 'EcuaNewsBot/1.0 (+https://rdm-tv.github.io/EcuaNews/)' } };
  const tareas = {
    USGS: async () => parseUsgs((await axios.get('https://earthquake.usgs.gov/fdsnws/event/1/query', { ...q, params: { format: 'geojson', minlatitude: BOX.minlat, maxlatitude: BOX.maxlat, minlongitude: BOX.minlon, maxlongitude: BOX.maxlon, minmagnitude: MAG_MIN, orderby: 'time', limit: 60, starttime: ini } })).data),
    EMSC: async () => parseEmsc((await axios.get('https://www.seismicportal.eu/fdsnws/event/1/query', { ...q, params: { format: 'json', minlat: BOX.minlat, maxlat: BOX.maxlat, minlon: BOX.minlon, maxlon: BOX.maxlon, minmag: MAG_MIN, orderby: 'time', limit: 60, start: ini } })).data),
    GEOFON: async () => parseGeofon((await axios.get('https://geofon.gfz.de/fdsnws/event/1/query', { ...q, responseType: 'text', transformResponse: [d => d], params: { format: 'text', minlatitude: BOX.minlat, maxlatitude: BOX.maxlat, minlongitude: BOX.minlon, maxlongitude: BOX.maxlon, minmagnitude: MAG_MIN, orderby: 'time', limit: 60, starttime: ini } })).data),
  };
  const nombres = Object.keys(tareas);
  const res = await Promise.allSettled(nombres.map(n => tareas[n]()));
  const redes = {};
  res.forEach((r, i) => { redes[nombres[i]] = r.status === 'fulfilled' ? { ok: true, eventos: r.value.length } : { ok: false, error: String(r.reason?.response?.status || r.reason?.code || r.reason?.message).slice(0, 60) }; });
  if (!res.some(r => r.status === 'fulfilled')) { const e = new Error('ninguna red sísmica respondió'); e.redes = redes; throw e; }
  cache = { t: Date.now(), d: { sismos: combinar(res.filter(r => r.status === 'fulfilled').map(r => r.value)), redes } };
  return cache.d;
}

function registrarRutas(app) {
  app.get('/api/sismos', async (req, res) => {
    try { res.set('Cache-Control', 'public, max-age=60').json({ ok: true, ...(await sismos()) }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo consultar ninguna red sísmica', redes: e.redes || null }); }
  });
}

module.exports = { parseUsgs, parseEmsc, parseGeofon, combinar, enEcuador, sismos, registrarRutas };
