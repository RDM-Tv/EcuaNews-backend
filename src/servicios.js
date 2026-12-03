// ─── SERVICIOS: DEPORTES EN VIVO, NOTICIAS POR PROVINCIA E INDICADORES ──────
// Deportes: marcador público de ESPN (sin clave), guardado 60 s para no abusar.
// Provincias: cuenta las noticias de las últimas 48 h que mencionan cada provincia (guardado 10 min).
// Indicadores: valores que TÚ cargas en la tabla "indicadores" de Supabase (riesgo país, combustibles, SBU…).
const axios = require('axios');
const { supabase } = require('./db');
const { has } = require('./classifier');

// [slug de ESPN, nombre por si ESPN no lo trae]
const LIGAS = [
  ['ecu.1', 'LigaPro Ecuador'], ['conmebol.libertadores', 'Copa Libertadores'], ['conmebol.sudamericana', 'Copa Sudamericana'],
  ['fifa.worldq.conmebol', 'Eliminatorias Conmebol'], ['col.1', 'Liga Colombiana'], ['arg.1', 'Liga Argentina'], ['bra.1', 'Brasileirão'],
  ['chi.1', 'Liga Chilena'], ['per.1', 'Liga Peruana'], ['uru.1', 'Liga Uruguaya'],
  ['uefa.champions', 'Champions League'], ['uefa.europa', 'Europa League'], ['esp.1', 'LaLiga'], ['eng.1', 'Premier League'],
  ['ita.1', 'Serie A'], ['ger.1', 'Bundesliga'], ['fra.1', 'Ligue 1'], ['usa.1', 'MLS'], ['mex.1', 'Liga MX'], ['fifa.friendly', 'Amistosos internacionales'],
];
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

async function ligaPartidos([slug, nombreBase]) {
  const d1 = ymd(new Date(Date.now() - 3 * 864e5)), d2 = ymd(new Date(Date.now() + 6 * 864e5));
  const r = await axios.get(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${d1}-${d2}`, { timeout: 8000 });
  const nombre = r.data.leagues?.[0]?.name || nombreBase;
  const eventos = (r.data.events || []).map(e => {
    const c = (e.competitions || [])[0] || {};
    const eq = lado => { const x = (c.competitors || []).find(k => k.homeAway === lado) || {}; return { nombre: x.team?.displayName || '', escudo: x.team?.logo || '', goles: x.score != null ? String(x.score) : '' }; };
    return { id: `${slug}-${e.id}`, liga: nombreBase, fecha: e.date, estado: e.status?.type?.state || 'pre', detalle: e.status?.type?.shortDetail || '', local: eq('home'), visita: eq('away') };
  }).filter(p => p.local.nombre && p.visita.nombre);
  return { nombre: nombreBase, nombreEspn: nombre, eventos };
}

let cache = { t: 0, d: null };
async function partidos() {
  if (cache.d && Date.now() - cache.t < 60000) return cache.d;
  const res = await Promise.allSettled(LIGAS.map(ligaPartidos));
  const errores = [], sin = [], lista = [];
  res.forEach((r, i) => {
    if (r.status === 'rejected') { const st = r.reason?.response?.status; if (st !== 404 && st !== 400) errores.push(`${LIGAS[i][0]}: ${st || r.reason?.code || r.reason?.message}`); return; }
    if (!r.value.eventos.length) sin.push(r.value.nombre); else lista.push(...r.value.eventos);
  });
  if (errores.length) console.error('Deportes (ESPN):', errores.join(' | '));
  if (!lista.length && errores.length >= LIGAS.length - 3) { const e = new Error('sin datos'); e.motivos = errores; throw e; }
  const peso = { in: 0, pre: 1, post: 2 };
  lista.sort((a, b) => (peso[a.estado] ?? 1) - (peso[b.estado] ?? 1) || (a.estado === 'post' ? new Date(b.fecha) - new Date(a.fecha) : new Date(a.fecha) - new Date(b.fecha)));
  cache = { t: Date.now(), d: { partidos: lista.slice(0, 120), sin_partidos: sin, errores } };
  return cache.d;
}

// ── Noticias por provincia ──────────────────────────────────────────────────
const PROVINCIAS = {
  'Esmeraldas': ['esmeraldas', 'atacames', 'quininde', 'muisne'], 'Carchi': ['carchi', 'tulcan'],
  'Sucumbíos': ['sucumbios', 'nueva loja', 'lago agrio'], 'Imbabura': ['imbabura', 'ibarra', 'otavalo', 'cotacachi'],
  'Pichincha': ['pichincha', 'quito', 'cayambe'], 'Napo': ['napo'], 'Orellana': ['orellana', 'francisco de orellana'],
  'Manabí': ['manabi', 'manta', 'portoviejo', 'montecristi', 'chone', 'jipijapa', 'bahia de caraquez', 'jaramijo'],
  'Santo Domingo': ['santo domingo', 'tsachilas'], 'Cotopaxi': ['cotopaxi', 'latacunga'],
  'Tungurahua': ['tungurahua', 'ambato', 'banos de agua santa'], 'Pastaza': ['pastaza', 'puyo'],
  'Los Ríos': ['los rios', 'babahoyo', 'quevedo', 'vinces'], 'Bolívar': ['guaranda', 'provincia de bolivar'],
  'Chimborazo': ['chimborazo', 'riobamba'], 'Morona Santiago': ['morona santiago', 'macas'],
  'Santa Elena': ['santa elena', 'salinas', 'montanita'], 'Guayas': ['guayas', 'guayaquil', 'samborondon', 'daule'],
  'Cañar': ['canar', 'azogues', 'biblian'], 'Azuay': ['azuay', 'cuenca', 'gualaceo'],
  'El Oro': ['el oro', 'machala', 'huaquillas', 'santa rosa'], 'Loja': ['loja', 'catamayo', 'macara'],
  'Zamora Chinchipe': ['zamora chinchipe', 'zamora'], 'Galápagos': ['galapagos', 'puerto ayora', 'puerto baquerizo'],
};
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ.\s]/g, ' ').replace(/\s+/g, ' ').trim();
let cacheProv = { t: 0, d: null };
async function contarProvincias() {
  if (cacheProv.d && Date.now() - cacheProv.t < 600000) return cacheProv.d;
  const desde = new Date(Date.now() - 48 * 3600000).toISOString();
  const filas = [];
  for (let off = 0; off < 6000; off += 1000) {
    const { data, error } = await supabase.from('noticias').select('titulo,resumen')
      .gte('publicado_en', desde).neq('categoria', 'internacional').neq('tipo', 'youtube')
      .order('publicado_en', { ascending: false }).order('id', { ascending: true }).range(off, off + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const textos = filas.map(f => norm(`${f.titulo} ${f.resumen || ''}`));
  const provincias = Object.entries(PROVINCIAS).map(([nombre, kws]) => ({ nombre, total: textos.filter(t => kws.some(k => has(t, k))).length }));
  cacheProv = { t: Date.now(), d: { provincias, analizadas: filas.length, desde } };
  return cacheProv.d;
}

function registrarRutas(app) {
  app.get('/api/deportes', async (req, res) => {
    try { const c = await partidos(); res.set('Cache-Control', 'public, max-age=30').json({ ok: true, fuente: 'ESPN', ...c }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo obtener el marcador', detalle: e.motivos || [e.message] }); }
  });

  app.get('/api/provincias', async (req, res) => {
    try { res.set('Cache-Control', 'public, max-age=120').json({ ok: true, ...(await contarProvincias()) }); }
    catch (e) { res.status(500).json({ ok: false, error: 'No se pudo contar' }); }
  });

  app.get('/api/indicadores', async (req, res) => {
    const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,actualizado_en').not('valor', 'is', null).order('orden', { ascending: true });
    if (error) return res.json({ ok: true, indicadores: [] });   // la tabla aún no existe: no es un error para el lector
    res.set('Cache-Control', 'public, max-age=300').json({ ok: true, indicadores: data || [] });
  });
}

module.exports = { registrarRutas };
