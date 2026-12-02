// ─── SERVICIOS: DEPORTES EN VIVO E INDICADORES ──────────────────────────────
// Deportes: marcador público de ESPN (sin clave), guardado 60 s para no abusar.
// Indicadores: valores que TÚ cargas en la tabla "indicadores" de Supabase (riesgo país, combustibles, SBU…).
const axios = require('axios');
const { supabase } = require('./db');

const LIGAS = [
  ['ecu.1', 'LigaPro Ecuador'], ['conmebol.libertadores', 'Copa Libertadores'], ['conmebol.sudamericana', 'Copa Sudamericana'],
  ['fifa.worldq.conmebol', 'Eliminatorias Conmebol'], ['uefa.champions', 'Champions League'],
];
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');

async function ligaPartidos([slug, nombre]) {
  const d1 = ymd(new Date(Date.now() - 2 * 864e5)), d2 = ymd(new Date(Date.now() + 3 * 864e5));
  const r = await axios.get(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${d1}-${d2}`, { timeout: 8000 });
  return (r.data.events || []).map(e => {
    const c = (e.competitions || [])[0] || {};
    const eq = lado => { const x = (c.competitors || []).find(k => k.homeAway === lado) || {}; return { nombre: x.team?.displayName || '', escudo: x.team?.logo || '', goles: x.score != null ? String(x.score) : '' }; };
    return { id: `${slug}-${e.id}`, liga: nombre, fecha: e.date, estado: e.status?.type?.state || 'pre', detalle: e.status?.type?.shortDetail || '', local: eq('home'), visita: eq('away') };
  }).filter(p => p.local.nombre && p.visita.nombre);
}

// Respaldo: marcador general de ESPN del día (todas las ligas)
async function respaldo() {
  const r = await axios.get(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${ymd(new Date())}`, { timeout: 8000 });
  return (r.data.events || []).map(e => {
    const c = (e.competitions || [])[0] || {};
    const eq = lado => { const x = (c.competitors || []).find(k => k.homeAway === lado) || {}; return { nombre: x.team?.displayName || '', escudo: x.team?.logo || '', goles: x.score != null ? String(x.score) : '' }; };
    return { id: `all-${e.id}`, liga: e.league?.name || r.data.leagues?.[0]?.name || 'Fútbol', fecha: e.date, estado: e.status?.type?.state || 'pre', detalle: e.status?.type?.shortDetail || '', local: eq('home'), visita: eq('away') };
  }).filter(p => p.local.nombre && p.visita.nombre);
}

let cache = { t: 0, d: null, motivos: [] };
async function partidos() {
  if (cache.d && Date.now() - cache.t < 60000) return cache;
  const res = await Promise.allSettled(LIGAS.map(ligaPartidos));
  const motivos = res.map((r, i) => r.status === 'rejected' ? `${LIGAS[i][0]}: ${r.reason?.response?.status || r.reason?.code || r.reason?.message}` : null).filter(Boolean);
  if (motivos.length) console.error('Deportes (ESPN):', motivos.join(' | '));
  let lista = res.filter(r => r.status === 'fulfilled').flatMap(r => r.value);
  if (!lista.length) { try { lista = await respaldo(); } catch (e) { motivos.push('all: ' + (e.response?.status || e.code || e.message)); } }
  if (!lista.length && motivos.length >= LIGAS.length) { const err = new Error('sin datos'); err.motivos = motivos; throw err; }
  const peso = { in: 0, pre: 1, post: 2 };
  lista.sort((a, b) => (peso[a.estado] ?? 1) - (peso[b.estado] ?? 1) || (a.estado === 'post' ? new Date(b.fecha) - new Date(a.fecha) : new Date(a.fecha) - new Date(b.fecha)));
  cache = { t: Date.now(), d: lista.slice(0, 60), motivos };
  return cache;
}

function registrarRutas(app) {
  app.get('/api/deportes', async (req, res) => {
    try { const c = await partidos(); res.set('Cache-Control', 'public, max-age=30').json({ ok: true, fuente: 'ESPN', partidos: c.d, ligas_con_error: c.motivos }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo obtener el marcador', detalle: e.motivos || [e.message] }); }
  });

  app.get('/api/indicadores', async (req, res) => {
    const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,actualizado_en').not('valor', 'is', null).order('orden', { ascending: true });
    if (error) return res.json({ ok: true, indicadores: [] });   // la tabla aún no existe: no es un error para el lector
    res.set('Cache-Control', 'public, max-age=300').json({ ok: true, indicadores: data || [] });
  });
}

module.exports = { registrarRutas };
