// ─── SERVICIOS: DEPORTES EN VIVO, NOTICIAS POR PROVINCIA E INDICADORES ──────
// Deportes: marcador público de ESPN (sin clave), guardado 60 s para no abusar.
// Provincias: cuenta las noticias de las últimas 48 h que mencionan cada provincia (guardado 10 min).
// Indicadores: valores que TÚ cargas en la tabla "indicadores" de Supabase (riesgo país, combustibles, SBU…).
const axios = require('axios');
const { supabase } = require('./db');
const { has } = require('./classifier');
const { enriquecerFrescura } = require('./frescura_indicadores');
const { PERMITIDAS, claveHistorialValida, seriePublicaWti, construirSerie } = require('./historial');
const { refrescarSiVencido, esClaveMercado, fallosRecientes } = require('./mercados');
const { serieExterna, fuenteDe } = require('./historial_externo');

// Ligas principales (se consultan una por una) · [slug de ESPN, nombre]
const LIGAS = [
  ['ecu.1', 'LigaPro Ecuador'], ['conmebol.libertadores', 'Copa Libertadores'], ['conmebol.sudamericana', 'Copa Sudamericana'],
  ['fifa.worldq.conmebol', 'Eliminatorias Conmebol'], ['uefa.champions', 'Champions League'], ['esp.1', 'LaLiga'], ['eng.1', 'Premier League'], ['mex.1', 'Liga MX'],
];
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const dia = n => ymd(new Date(Date.now() + n * 864e5));
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

function parseEventos(data, nombre, principal) {
  return (data.events || []).map(e => {
    const c = (e.competitions || [])[0] || {};
    const eq = lado => { const x = (c.competitors || []).find(k => k.homeAway === lado) || {}; return { nombre: x.team?.displayName || '', escudo: x.team?.logo || '', goles: x.score != null ? String(x.score) : '' }; };
    const enlaces = Array.isArray(e.links) ? e.links : [];
    const pick = rel => (enlaces.find(l => Array.isArray(l.rel) && l.rel.includes(rel) && /^https:\/\//i.test(l.href || '')) || {}).href;
    const url = pick('live') || pick('summary') || pick('desktop') || pick('event') || `https://www.espn.com/soccer/match/_/gameId/${encodeURIComponent(e.id)}`;
    return { id: String(e.id), url, liga: nombre || e.league?.name || data.leagues?.[0]?.name || 'Fútbol internacional', principal, fecha: e.date, estado: e.status?.type?.state || 'pre', detalle: e.status?.type?.shortDetail || '', local: eq('home'), visita: eq('away') };
  }).filter(p => p.local.nombre && p.visita.nombre);
}

// Consultas de UN solo día (formato que ESPN siempre acepta): ligas principales ayer-hoy-mañana-pasado, y el resto del mundo ayer..pasado mañana
function consultas() {
  const q = [];
  for (const [slug, nombre] of LIGAS) for (const n of [-1, 0, 1, 2]) q.push({ url: `${BASE}/${slug}/scoreboard?dates=${dia(n)}`, nombre, principal: true, slug });
  for (const n of [-1, 0, 1, 2]) q.push({ url: `${BASE}/all/scoreboard?dates=${dia(n)}`, nombre: null, principal: false, slug: 'all' });
  return q;
}

let cache = { t: 0, d: null };
async function partidos() {
  if (cache.d && Date.now() - cache.t < 90000) return cache.d;
  const lista = consultas(), vistos = new Map(), diag = { consultas: lista.length, respondieron: 0, fallaron: 0, error_ejemplo: '' };
  for (let i = 0; i < lista.length; i += 8) {                         // de 8 en 8, para no saturar a ESPN
    const lote = lista.slice(i, i + 8);
    const res = await Promise.allSettled(lote.map(c => axios.get(c.url, { timeout: 8000 })));
    res.forEach((r, k) => {
      if (r.status === 'rejected') {
        const st = r.reason?.response?.status;
        if (st === 404 || st === 400) { diag.respondieron++; return; }   // esa liga/fecha no existe: no es una caída
        diag.fallaron++; diag.error_ejemplo = diag.error_ejemplo || `${lote[k].slug}: ${st || r.reason?.code || r.reason?.message}`; return;
      }
      diag.respondieron++;
      for (const p of parseEventos(r.value.data, lote[k].nombre, lote[k].principal)) {
        const prev = vistos.get(p.id);
        if (!prev || (p.principal && !prev.principal)) vistos.set(p.id, p);   // si una liga principal y "todo el mundo" traen el mismo partido, gana la principal
      }
    });
  }
  if (!diag.respondieron) { const e = new Error('ESPN no respondió'); e.motivos = [diag.error_ejemplo || 'sin respuesta']; throw e; }
  const peso = { in: 0, pre: 1, post: 2 };
  const todos = [...vistos.values()].sort((a, b) => (peso[a.estado] ?? 1) - (peso[b.estado] ?? 1) || (a.estado === 'post' ? new Date(b.fecha) - new Date(a.fecha) : new Date(a.fecha) - new Date(b.fecha)));
  const principales = todos.filter(p => p.principal), otros = todos.filter(p => !p.principal).slice(0, 80);
  const sin = LIGAS.map(l => l[1]).filter(n => !principales.some(p => p.liga === n));
  cache = { t: Date.now(), d: { partidos: [...principales, ...otros], sin_partidos: sin, diag } };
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
    try { const c = await partidos(); res.set('Cache-Control', 'public, max-age=45').json({ ok: true, fuente: 'ESPN', ...c }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo obtener el marcador', detalle: e.motivos || [e.message] }); }
  });

  app.get('/api/provincias', async (req, res) => {
    try { res.set('Cache-Control', 'public, max-age=120').json({ ok: true, ...(await contarProvincias()) }); }
    catch (e) { res.status(500).json({ ok: false, error: 'No se pudo contar' }); }
  });

  app.get('/api/indicadores/historial', async (req, res) => {
    try {
      const clave = String(req.query.clave || '');
      if (!claveHistorialValida(clave)) return res.status(400).json({ ok: false, error: 'Indicador inválido' });
      const dias = Math.max(7, Math.min(1825, Number.parseInt(req.query.dias || '365', 10) || 365));
      const desde = new Date(Date.now() - dias * 864e5).toISOString();
      const [hist, act] = await Promise.all([
        supabase.from('indicadores_historial').select('valor,unidad,fuente,registrado_en').eq('clave', clave).gte('registrado_en', desde).order('registrado_en', { ascending: true }).limit(2000),
        supabase.from('indicadores').select('clave,etiqueta,valor,unidad,actualizado_en').eq('clave', clave).maybeSingle(),
      ]);
      let aviso = null;
      if (hist.error) {
        if (/does not exist|schema cache/i.test(hist.error.message || '')) aviso = 'Falta ejecutar supabase_tercera_entrega.sql para guardar el histórico propio.';
        else throw hist.error;
      }
      const externos = await serieExterna(clave, { dias, etiqueta: act.data?.etiqueta || '', unidad: act.data?.unidad || '' });
      const puntos = construirSerie({ filas: hist.data || [], externos, actual: act.data || null });
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
      res.json({ ok: true, clave, dias, etiqueta: act.data?.etiqueta || clave, unidad: act.data?.unidad || puntos.at(-1)?.unidad || '', puntos, aviso,
        nota: externos.length ? ({ FRED: 'Serie diaria pública de FRED (Federal Reserve Bank of St. Louis)', 'Ministerio del Trabajo': 'Valores oficiales del Ministerio del Trabajo, vigentes cada 1 de enero' }[fuenteDe(externos)] || `Serie histórica pública de ${fuenteDe(externos)}`) + ' más los registros de EcuaNews.' : 'Registros guardados por EcuaNews en cada verificación; el histórico se acumula desde que se activó la migración.' });
    } catch (e) { console.error('Historial indicador:', e.message || e); res.status(500).json({ ok: false, error: 'No se pudo consultar el histórico' }); }
  });
  // Criptomonedas, metales y acciones. Si los datos están vencidos se refrescan en segundo plano
  // (el servidor gratuito se duerme y los cron pueden no haber corrido).
  app.get('/api/mercados', async (req, res) => {
    const leer = async () => {
      let r = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,orden,categoria,variacion,actualizado_en').or('clave.like.cripto_*,clave.like.metal_*,clave.like.accion_*').order('orden', { ascending: true });
      if (r.error && /categoria|variacion|column|schema cache/i.test(r.error.message || '')) r = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,orden,actualizado_en').or('clave.like.cripto_*,clave.like.metal_*,clave.like.accion_*').order('orden', { ascending: true });
      return r;
    };
    try {
      let { data, error } = await leer();
      if (error) return res.status(200).json({ ok: true, cripto: [], metales: [], acciones: [], aviso: 'No se pudo leer la tabla indicadores. Revisa supabase_mercados_tasas.sql y SUPABASE_SERVICE_KEY.', codigo: error.code || null });
      let actualizando = false;
      if (!(data || []).length) {            // primera vez: esperar una carga inicial (máx. ~20 s)
        try { await Promise.race([require('./mercados').actualizarMercados(), new Promise(r => setTimeout(r, 20000))]); ({ data } = await leer()); } catch (e) { /* se informa abajo */ }
      } else actualizando = refrescarSiVencido(data);
      const f = x => ({ ...enriquecerFrescura(x), variacion: x.variacion === undefined || x.variacion === null ? null : Number(x.variacion) });
      const por = p => (data || []).filter(x => x.clave.startsWith(p)).map(f);
      res.set('Cache-Control', 'public, max-age=20, stale-while-revalidate=40').json({ ok: true, cripto: por('cripto_'), metales: por('metal_'), acciones: por('accion_'), actualizando, fallos: fallosRecientes(), consultado_en: new Date().toISOString() });
    } catch (e) { console.error('Mercados:', e.message || e); res.status(200).json({ ok: true, cripto: [], metales: [], acciones: [], aviso: 'No se pudo consultar los mercados en este momento.' }); }
  });
  app.get('/api/indicadores', async (req, res) => {
    const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,actualizado_en').order('orden', { ascending: true });
    if (error) return res.status(200).json({ ok: true, indicadores: [], aviso: 'No se pudo leer la tabla indicadores. Ejecuta supabase_indicadores.sql y revisa los permisos de lectura pública.', codigo: error.code || null });
    const indicadores = (data || []).filter(x => !esClaveMercado(x.clave)).map(x => enriquecerFrescura(x));
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120').json({ ok: true, indicadores, total: indicadores.length, consultado_en: new Date().toISOString() });
  });
}

module.exports = { registrarRutas };
