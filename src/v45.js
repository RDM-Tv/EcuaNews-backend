'use strict';
// ─── EcuaNews 4.5 · RUTAS NUEVAS ──────────────────────────────────────────────────────────────────────────────
// Públicas:  /api/version · /api/en-vivo · /api/mapa/eventos · /api/movilidad · /api/servicios-publicos · /api/archivo/cronologia
// Panel:     /api/admin/diagnostico (json | csv | txt) · /api/admin/control (Centro de control editorial)
// Todo se calcula con las noticias que EcuaNews ya guarda: sin IA, sin servicios de pago.
const { supabase } = require('./db');
const { auth } = require('./roles');
const { SOLO_ALERTAS, FEEDS } = require('./feeds.config');
const { CATEGORIAS, CIUDADES, limpiarBusqueda, entero, idFuente } = require('./seguridad');
const { detectCategory, normalize } = require('./classifier');
const { agruparHistorias } = require('./historias');
const { resumirMapa, seleccionarPorTipos, TIPOS_MAPA, TIPOS_MOVILIDAD, TIPOS_PUBLICOS, ETIQUETA, TIPOS } = require('./eventos');
const { validarRangoArchivo } = require('./archivo');
const { aCsv, aTexto } = require('./diagnostico');
const { enriquecerFrescura } = require('./frescura_indicadores');
const bitacora = require('./bitacora');
const { serieExterna } = require('./historial_externo');
const { construirSerie } = require('./historial');
const { CLAVES_CURADAS } = require('./serie_curada');
const VERSION = require('../package.json').version;

const COLS = 'id,titulo,resumen,fuente_id,fuente_nombre,ciudad,ciudad_label,categoria,tipo,url,img_url,publicado_en';
const cache = new Map();
async function conCache(clave, ttlMs, fn) {
  const c = cache.get(clave);
  if (c && Date.now() - c.t < ttlMs) return c.d;
  const d = await fn();
  cache.set(clave, { t: Date.now(), d });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return d;
}

// Noticias de las últimas N horas (hasta 3000). No incluye videos ni noticias internacionales.
async function recientes({ horas = 48, limite = 3000, incluirSoloAlertas = true, categoria = '', ciudad = '' } = {}) {
  const desde = new Date(Date.now() - horas * 3600000).toISOString();
  const filas = [];
  for (let off = 0; off < limite; off += 1000) {
    let q = supabase.from('noticias').select(COLS).gte('publicado_en', desde).neq('tipo', 'youtube').neq('categoria', 'internacional')
      .not('url', 'ilike', '%news.google.com%')
      .order('publicado_en', { ascending: false }).order('id', { ascending: true }).range(off, Math.min(off + 999, limite - 1));
    if (!incluirSoloAlertas && SOLO_ALERTAS.length) q = q.not('fuente_id', 'in', `(${SOLO_ALERTAS.join(',')})`);
    if (categoria) q = q.eq('categoria', categoria);
    if (ciudad) q = q.eq('ciudad', ciudad);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return filas;
}

// Filtro por ciudad: la noticia está etiquetada con esa ciudad, menciona su cantón, o nombra el lugar en el titular/resumen
const normL = s => normalize(String(s || ''));
function filtrarPorCiudad(items, key, lugar) {
  const l = normL(lugar).trim();
  if (!key && !l) return items;
  return items.filter(i => (key && i.ciudad === key) || (l && ((i.cantones || []).some(c => normL(c).includes(l)) || normL(`${i.titular} ${i.resumen || ''}`).includes(l))));
}
const lugarValido = s => { const t = String(s || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40); return t.length >= 3 ? t : ''; };

const ecuadorDia = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

function registrarRutas(app) {
  app.get('/api/version', (req, res) => res.json({ ok: true, plataforma: 'EcuaNews', version: VERSION }));

  // 1 ── Centro de noticias en tiempo real: hechos con su cronología de actualizaciones
  app.get('/api/en-vivo', async (req, res) => {
    try {
      const horas = entero(req.query.horas, 24, 1, 72), lim = entero(req.query.limit, 40, 1, 100);
      const catIn = String(req.query.categoria || ''), categoria = catIn && catIn !== 'todas' ? (CATEGORIAS.has(catIn) ? catIn : null) : '';
      if (categoria === null) return res.status(400).json({ ok: false, error: 'Categoría inválida' });
      const ciuIn = String(req.query.ciudad || ''), ciudad = ciuIn && ciuIn !== 'todas' ? (CIUDADES.has(ciuIn) ? ciuIn : null) : '';
      if (ciudad === null) return res.status(400).json({ ok: false, error: 'Ciudad inválida' });
      const estado = String(req.query.estado || '');
      const d = await conCache(`vivo|${horas}|${categoria}|${ciudad}`, 30000, async () => {
        const noticias = await recientes({ horas, limite: 1500, incluirSoloAlertas: false, categoria, ciudad });
        return { historias: agruparHistorias(noticias, { ventanaHoras: Math.min(48, horas) }), analizadas: noticias.length };
      });
      let hs = d.historias;
      if (['nueva', 'ampliada', 'en_desarrollo', 'estable'].includes(estado)) hs = hs.filter(h => h.estado === estado);
      const resumen = { nuevas: 0, ampliadas: 0, en_desarrollo: 0, estables: 0 };
      d.historias.forEach(h => { resumen[h.estado === 'estable' ? 'estables' : h.estado === 'nueva' ? 'nuevas' : h.estado === 'ampliada' ? 'ampliadas' : 'en_desarrollo']++; });
      res.set('Cache-Control', 'public, max-age=20, stale-while-revalidate=40');
      res.json({ ok: true, horas, analizadas: d.analizadas, total_historias: d.historias.length, resumen, historias: hs.slice(0, lim),
        aviso: 'Los hechos se agrupan por similitud de texto y cercanía en el tiempo. "Última actualización" es la hora de la publicación más reciente del hecho, no una verificación editorial.', actualizado: new Date().toISOString() });
    } catch (e) { console.error('En vivo:', e.message); res.status(500).json({ ok: false, error: 'No se pudo armar el centro en vivo' }); }
  });

  // 2 ── Mapa de acontecimientos: por provincia y cantón, filtrable por tipo
  app.get('/api/mapa/eventos', async (req, res) => {
    try {
      const horas = entero(req.query.horas, 72, 6, 168);
      const tipo = String(req.query.tipo || '');
      if (tipo && !TIPOS_MAPA.includes(tipo)) return res.status(400).json({ ok: false, error: 'Tipo de evento inválido' });
      const d = await conCache(`mapa|${horas}|${tipo}`, 180000, async () => resumirMapa(await recientes({ horas, limite: 4000 }), { tipo }));
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=240');
      res.json({ ok: true, horas, tipo: tipo || 'todos', ...d, aviso: 'Las ubicaciones se detectan por los lugares mencionados en el titular y el resumen. Una noticia que menciona dos provincias cuenta en ambas.', actualizado: new Date().toISOString() });
    } catch (e) { console.error('Mapa eventos:', e.message); res.status(500).json({ ok: false, error: 'No se pudo armar el mapa de eventos' }); }
  });

  // 7 ── Tránsito y movilidad
  app.get('/api/movilidad', async (req, res) => {
    try {
      const horas = entero(req.query.horas, 24, 1, 72);
      const provincia = String(req.query.provincia || '').slice(0, 40);
      const d = await conCache(`mov|${horas}`, 120000, async () => {
        const sel = seleccionarPorTipos(await recientes({ horas, limite: 3000 }), TIPOS_MOVILIDAD, { soloCategoria: 'transito' });
        const historias = agruparHistorias(sel, { ventanaHoras: 24 });
        const porId = new Map(sel.map(n => [n.id, n]));
        const eventos = historias.map(h => { const base = porId.get(h.cronologia[0].id) || {}; return { ...h, tipos: base.tipos || [], provincias: base.provincias || [], cantones: base.cantones || [], institucional: !!base.institucional }; });
        const por_tipo = {}; eventos.forEach(e => e.tipos.forEach(t => { por_tipo[t] = (por_tipo[t] || 0) + 1; }));
        return { eventos, por_tipo, analizadas: sel.length };
      });
      const ciuKey = CIUDADES.has(String(req.query.ciudad || '')) && req.query.ciudad !== 'todas' ? String(req.query.ciudad) : '', lugar = lugarValido(req.query.lugar);
      const eventos = filtrarPorCiudad(provincia ? d.eventos.filter(e => e.provincias.includes(provincia)) : d.eventos, ciuKey, lugar);
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      res.json({ ok: true, horas, provincia: provincia || 'todas', ciudad: lugar || ciuKey || 'todas', total: eventos.length, por_tipo: (() => { const p = {}; eventos.forEach(e => e.tipos.forEach(t => { p[t] = (p[t] || 0) + 1; })); return p; })(), tipos: TIPOS_MOVILIDAD.map(k => ({ id: k, etiqueta: ETIQUETA[k] })), eventos: eventos.slice(0, 60),
        aviso: 'Se arma con las noticias de medios y entidades que EcuaNews monitorea (ANT, Policía, ECU 911, municipios, medios). Para el estado oficial de una vía confirma con la entidad responsable.', actualizado: new Date().toISOString() });
    } catch (e) { console.error('Movilidad:', e.message); res.status(500).json({ ok: false, error: 'No se pudo armar movilidad' }); }
  });

  // 9 ── Servicios públicos y alertas ciudadanas
  app.get('/api/servicios-publicos', async (req, res) => {
    try {
      const horas = entero(req.query.horas, 72, 6, 168);
      const d = await conCache(`pub|${horas}`, 180000, async () => {
        const sel = seleccionarPorTipos(await recientes({ horas, limite: 4000 }), TIPOS_PUBLICOS, { institucional: true });
        // "comunicado" y "servicio" son muy genéricos: se exige fuente institucional o un tipo más específico
        const utiles = sel.filter(n => n.tipos.some(t => ['corte_energia', 'suspension_agua', 'alerta_meteo'].includes(t)) || n.institucional);
        const historias = agruparHistorias(utiles, { ventanaHoras: 48 });
        const porId = new Map(utiles.map(n => [n.id, n]));
        const items = historias.map(h => { const b = porId.get(h.cronologia[0].id) || {}; return { ...h, tipos: b.tipos || [], provincias: b.provincias || [], cantones: b.cantones || [], institucional: !!b.institucional }; });
        const por_tipo = {}; items.forEach(e => e.tipos.forEach(t => { por_tipo[t] = (por_tipo[t] || 0) + 1; }));
        return { items, por_tipo, analizadas: utiles.length };
      });
      const tipo = String(req.query.tipo || '');
      const ciuKey = CIUDADES.has(String(req.query.ciudad || '')) && req.query.ciudad !== 'todas' ? String(req.query.ciudad) : '', lugar = lugarValido(req.query.lugar);
      const base = filtrarPorCiudad(d.items, ciuKey, lugar);
      const por_tipo = {}; base.forEach(e => e.tipos.forEach(t => { por_tipo[t] = (por_tipo[t] || 0) + 1; }));
      const items = TIPOS_PUBLICOS.includes(tipo) ? base.filter(i => i.tipos.includes(tipo)) : base;
      res.set('Cache-Control', 'public, max-age=90, stale-while-revalidate=180');
      res.json({ ok: true, horas, ciudad: lugar || ciuKey || 'todas', total: items.length, total_todas: d.items.length, por_tipo, tipos: TIPOS_PUBLICOS.map(k => ({ id: k, etiqueta: ETIQUETA[k] })), items: items.slice(0, 80),
        fuentes_institucionales: FEEDS.filter(f => f.activo && /gob\.ec|municip|alcald|inamhi|ecu ?911|riesgos|ministerio|iess|biess|polic/i.test(`${f.name} ${f.url} ${f.bing || ''}`)).map(f => f.name),
        aviso: 'Solo se muestran avisos publicados por medios o entidades monitoreadas. Verifica horarios y zonas afectadas con la empresa o institución responsable.', actualizado: new Date().toISOString() });
    } catch (e) { console.error('Servicios públicos:', e.message); res.status(500).json({ ok: false, error: 'No se pudo armar servicios públicos' }); }
  });

  // 10 ── Archivo: cronologías históricas (hechos agrupados por día) con enlaces permanentes
  app.get('/api/archivo/cronologia', async (req, res) => {
    try {
      const hoy = ecuadorDia(new Date()), hace30 = ecuadorDia(new Date(Date.now() - 30 * 86400000));
      const rango = validarRangoArchivo(req.query.desde || hace30, req.query.hasta || hoy);
      if (!rango.ok) return res.status(400).json({ ok: false, error: rango.error });
      if (rango.desde && rango.hasta && new Date(rango.hasta) - new Date(rango.desde) > 92 * 86400000) return res.status(400).json({ ok: false, error: 'El rango máximo para una cronología es de 92 días.' });
      const catIn = String(req.query.categoria || ''), categoria = catIn && catIn !== 'todas' ? (CATEGORIAS.has(catIn) ? catIn : null) : '';
      if (categoria === null) return res.status(400).json({ ok: false, error: 'Categoría inválida' });
      const ciuIn = String(req.query.ciudad || ''), ciudad = ciuIn && ciuIn !== 'todas' ? (CIUDADES.has(ciuIn) ? ciuIn : null) : '';
      if (ciudad === null) return res.status(400).json({ ok: false, error: 'Ciudad inválida' });
      if (req.query.fuente && !idFuente(req.query.fuente)) return res.status(400).json({ ok: false, error: 'Fuente inválida' });
      const q = limpiarBusqueda(req.query.q);
      let consulta = supabase.from('noticias').select(COLS).not('url', 'ilike', '%news.google.com%').neq('tipo', 'youtube')
        .order('publicado_en', { ascending: true }).order('id', { ascending: true }).limit(1500);
      if (rango.desde) consulta = consulta.gte('publicado_en', rango.desde);
      if (rango.hasta) consulta = consulta.lte('publicado_en', rango.hasta);
      if (categoria) consulta = consulta.eq('categoria', categoria);
      if (ciudad) consulta = consulta.eq('ciudad', ciudad);
      if (req.query.fuente) consulta = consulta.eq('fuente_id', idFuente(req.query.fuente));
      if (q) consulta = consulta.or(`titulo.ilike.%${q}%,resumen.ilike.%${q}%,fuente_nombre.ilike.%${q}%`);
      const { data, error } = await consulta;
      if (error) { console.error('Cronología:', error.message); return res.status(500).json({ ok: false, error: 'No se pudo consultar el archivo' }); }
      const base = `${req.protocol}://${req.get('host')}`;
      const historias = agruparHistorias(data || [], { ventanaHoras: 72, ahora: Date.now() });
      const dias = new Map();
      for (const h of historias) {
        const dia = ecuadorDia(h.primera_publicacion);
        if (!dias.has(dia)) dias.set(dia, []);
        dias.get(dia).push({ ...h, enlace_permanente: `${base}/n/${h.cronologia[0].id}`, cronologia: h.cronologia.map(c => ({ ...c, enlace_permanente: `${base}/n/${c.id}` })) });
      }
      const lista = [...dias].sort((a, b) => a[0].localeCompare(b[0])).map(([fecha, hs]) => ({ fecha, historias: hs.sort((a, b) => new Date(a.primera_publicacion) - new Date(b.primera_publicacion)) }));
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      res.json({ ok: true, desde: req.query.desde || hace30, hasta: req.query.hasta || hoy, noticias: (data || []).length, historias: historias.length, truncado: (data || []).length >= 1500, dias: lista });
    } catch (e) { console.error('Cronología:', e.message); res.status(500).json({ ok: false, error: 'Error interno al armar la cronología' }); }
  });
}

// ── Auditoría de indicadores: cómo se actualiza cada uno, cuándo, y cuánta historia tiene ──
const AUTOMATIZACION = {
  riesgo_pais: { fuente: 'Banco Central del Ecuador (página oficial)', frecuencia: 'diaria', esperados_anio: 250 },
  petroleo_wti: { fuente: 'FRED (Reserva Federal de St. Louis)', frecuencia: 'diaria', esperados_anio: 250 },
  inflacion: { fuente: 'INEC (boletín IPC) · respaldo: ficha pública', frecuencia: 'mensual', esperados_anio: 12 },
  canasta_basica: { fuente: 'INEC (boletín IPC) · respaldo: ficha pública', frecuencia: 'mensual', esperados_anio: 12 },
  sbu: { fuente: 'Ministerio del Trabajo', frecuencia: 'anual', esperados_anio: 1 },
  gasolina_extra: { fuente: 'Precios.ec + prensa (verificación cruzada), calendario ARCH', frecuencia: 'mensual (día 12)', esperados_anio: 12 },
  gasolina_ecopais: { fuente: 'Precios.ec + prensa (verificación cruzada), calendario ARCH', frecuencia: 'mensual (día 12)', esperados_anio: 12 },
  diesel: { fuente: 'Precios.ec + prensa (verificación cruzada), calendario ARCH', frecuencia: 'mensual (día 12)', esperados_anio: 12 },
  gasolina_super: { fuente: 'Precios.ec + prensa (precio sugerido Petroecuador)', frecuencia: 'mensual (día 12)', esperados_anio: 12 },
};
async function auditarIndicadores() {
  const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,actualizado_en,orden').order('orden', { ascending: true });
  if (error) throw new Error(error.message);
  const filas = [];
  for (const x of data || []) {
    const esMercado = /^(cripto_|metal_|accion_)/.test(x.clave);
    const meta = AUTOMATIZACION[x.clave] || (esMercado ? { fuente: 'APIs públicas (CoinGecko/Kraken, Stooq/Yahoo)', frecuencia: 'cada 10-15 min', esperados_anio: 250 } : { fuente: 'sin origen automático conocido', frecuencia: 'manual', esperados_anio: 12 });
    const h = await supabase.from('indicadores_historial').select('valor,unidad,fuente,registrado_en').eq('clave', x.clave).gte('registrado_en', new Date(Date.now() - 1825 * 864e5).toISOString()).order('registrado_en', { ascending: true }).limit(2000);
    let externos = []; try { externos = await serieExterna(x.clave, { dias: 1825, etiqueta: x.etiqueta || '', unidad: x.unidad || '' }); } catch (e) { /* se informa abajo */ }
    const serie = construirSerie({ filas: h.data || [], externos, actual: x, clave: x.clave });
    const desde = serie[0] && serie[0].registrado_en, hasta = serie.at(-1) && serie.at(-1).registrado_en;
    const spanDias = desde ? Math.round((Date.parse(hasta) - Date.parse(desde)) / 864e5) : 0;
    const ult12 = serie.filter(p => Date.parse(p.registrado_en) >= Date.now() - 365 * 864e5).length;
    const necesarios = Math.max(1, Math.round(meta.esperados_anio * 0.7));
    const fr = enriquecerFrescura(x);
    const cobertura = spanDias >= 360 && ult12 >= Math.min(necesarios, meta.esperados_anio === 1 ? 1 : necesarios) ? 'completa' : spanDias >= 180 ? 'parcial' : 'insuficiente';
    filas.push({ clave: x.clave, etiqueta: x.etiqueta, valor: x.valor, unidad: x.unidad, actualizado_en: x.actualizado_en, estado_frescura: fr.estado_frescura, vigencia_desde: fr.vigencia_desde || null,
      fuente: meta.fuente, frecuencia: meta.frecuencia, automatico: !!AUTOMATIZACION[x.clave] || esMercado,
      historial: { puntos: serie.length, ultimos_12_meses: ult12, desde, hasta, dias: spanDias, serie_verificada_incluida: CLAVES_CURADAS.includes(x.clave) || x.clave === 'sbu' || x.clave === 'petroleo_wti' || esMercado, cobertura } });
  }
  return { generado_en: new Date().toISOString(), total: filas.length, sin_historial_completo: filas.filter(f => f.historial.cobertura !== 'completa').length, desactualizados: filas.filter(f => f.estado_frescura !== 'vigente').length, indicadores: filas };
}

// ── Panel ───────────────────────────────────────────────────────────────────────────────────────────────────
function registrarRutasAdmin(app, { getDiagnostico, getCircuitos }) {
  const ciclosDe = () => require('./stats').ciclosPorFuente(30);

  // Exportación del diagnóstico de TODAS las fuentes (un archivo en vez de capturas de pantalla)
  app.get('/api/admin/diagnostico', auth('fuentes'), async (req, res) => {
    const d = getDiagnostico(await ciclosDe());
    const formato = String(req.query.formato || 'json');
    const sello = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    res.set('Cache-Control', 'no-store');
    if (formato === 'csv') return res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="ecuanews-diagnostico-fuentes-${sello}.csv"`).send(aCsv(d));
    if (formato === 'txt') return res.set('Content-Type', 'text/plain; charset=utf-8').set('Content-Disposition', `attachment; filename="ecuanews-informe-fuentes-${sello}.txt"`).send('\ufeff' + aTexto(d));
    res.json({ ok: true, ...d });
  });

  // Auditoría de TODOS los indicadores (automatización, frescura e historial) y acciones manuales
  app.get('/api/admin/indicadores/auditoria', auth('control'), async (req, res) => {
    try { res.set('Cache-Control', 'no-store').json({ ok: true, ...(await auditarIndicadores()) }); }
    catch (e) { res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 160) }); }
  });
  app.post('/api/admin/indicadores/actualizar', auth('indicadores'), async (req, res) => {
    try { const r = await require('./indicadores').actualizarIndicadores(); res.json({ ok: true, ...r }); }
    catch (e) { res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 160) }); }
  });
  app.post('/api/admin/indicadores/completar-historial', auth('indicadores'), async (req, res) => {
    try { const r = await require('./inec_boletines').rellenarCanasta({ supabase, axios: require('axios'), conocidos: ['2024-07', '2026-01', '2026-03', '2026-06', '2026-07', '2026-11'] }); bitacora.registrar('info', 'indicadores', `Relleno de canasta: ${r.agregados ? r.agregados.length : 0} meses agregados, ${r.errores ? r.errores.length : 0} con error`); res.json(r); }
    catch (e) { res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 160) }); }
  });

  // Centro de control editorial
  app.get('/api/admin/control', auth('control'), async (req, res) => {
    const salida = { ok: true, version: VERSION, generado_en: new Date().toISOString() };
    const seguro = async (clave, fn) => { try { salida[clave] = await fn(); } catch (e) { salida[clave] = { error: String(e.message || e).slice(0, 160) }; } };
    const horas = entero(req.query.horas, 48, 6, 168);
    let recientesCache = null;
    const rec = async () => recientesCache || (recientesCache = await recientes({ horas, limite: 3000, incluirSoloAlertas: false }));

    await seguro('mal_clasificadas', async () => {
      const lista = (await rec()).slice(0, 1500), out = [];
      for (const n of lista) {
        const sug = detectCategory(n.titulo, n.resumen || '');
        if (sug && sug !== 'general' && sug !== n.categoria && n.categoria !== 'internacional') out.push({ id: n.id, titulo: n.titulo, fuente: n.fuente_nombre, actual: n.categoria, sugerida: sug, publicado_en: n.publicado_en, url: n.url });
        if (out.length >= 40) break;
      }
      return { revisadas: lista.length, total: out.length, items: out };
    });
    await seguro('sin_imagen', async () => {
      const lista = (await rec()).filter(n => n.tipo !== 'youtube');
      const sin = lista.filter(n => !n.img_url);
      const porFuente = {}; sin.forEach(n => { porFuente[n.fuente_nombre] = (porFuente[n.fuente_nombre] || 0) + 1; });
      return { revisadas: lista.length, total: sin.length, porcentaje: lista.length ? Math.round(100 * sin.length / lista.length) : 0,
        por_fuente: Object.entries(porFuente).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([fuente, n]) => ({ fuente, n })),
        items: sin.slice(0, 25).map(n => ({ id: n.id, titulo: n.titulo, fuente: n.fuente_nombre, publicado_en: n.publicado_en, url: n.url })) };
    });
    await seguro('fuentes_sin_actualizar', async () => {
      const { data, error } = await supabase.from('noticias').select('fuente_id,fuente_nombre,publicado_en').order('publicado_en', { ascending: false }).limit(6000);
      if (error) throw new Error(error.message);
      const ultima = new Map(); for (const r of data || []) if (!ultima.has(r.fuente_id)) ultima.set(r.fuente_id, r);
      const items = [];
      for (const f of FEEDS.filter(f => f.activo && !f.referencia)) {
        const u = ultima.get(f.comparte || f.id), horasSin = u ? (Date.now() - new Date(u.publicado_en).getTime()) / 3600000 : null;
        const limite = f.soloAlertas ? 24 * 14 : 24;
        if (horasSin === null || horasSin > limite) items.push({ id: f.id, nombre: f.name, horas_sin_notas: horasSin === null ? null : Math.round(horasSin), ultima_nota: u ? u.publicado_en : null, solo_alertas: !!f.soloAlertas });
      }
      items.sort((a, b) => (b.horas_sin_notas ?? 1e9) - (a.horas_sin_notas ?? 1e9));
      return { umbral_horas: 24, total: items.length, items: items.slice(0, 60) };
    });
    await seguro('fuentes_caidas', async () => {
      const d = getDiagnostico([]);
      const caidas = d.fuentes.filter(f => f.estado === 'falla');
      return { total: caidas.length, pausadas: d.fuentes.filter(f => f.estado === 'pausada').length, pausa_automatica: d.fuentes.filter(f => f.estado === 'pausa_automatica').map(f => ({ id: f.id, nombre: f.nombre, categoria: f.categoria_error, http: f.http, fallos: f.fallos_consecutivos })), causas_raiz: d.causas_raiz, circuitos: getCircuitos(),
        items: caidas.slice(0, 40).map(f => ({ id: f.id, nombre: f.nombre, fallos: f.fallos_consecutivos, categoria: f.categoria_error, http: f.http, proveedor: f.proveedor })) };
    });
    await seguro('duplicados', async () => {
      const lista = await rec();
      const clave = t => normalize(t).split(' ').filter(w => w.length > 3).slice(0, 7).join(' ');
      const g = new Map();
      for (const n of lista) { const k = clave(n.titulo); if (k.split(' ').length < 4) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(n); }
      const grupos = [...g.values()].filter(x => x.length > 1).sort((a, b) => b.length - a.length);
      return { total: grupos.length, items: grupos.slice(0, 15).map(x => x.map(n => ({ id: n.id, titulo: n.titulo, fuente: n.fuente_nombre, url: n.url }))) };
    });
    await seguro('indicadores_vencidos', async () => {
      const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,actualizado_en');
      if (error) throw new Error(error.message);
      const lista = (data || []).map(x => enriquecerFrescura(x)).filter(x => x.estado_frescura !== 'vigente');
      return { total: lista.length, items: lista.map(x => ({ clave: x.clave, etiqueta: x.etiqueta, estado: x.estado_frescura, horas: x.edad_horas })) };
    });
    await seguro('operaciones', async () => {
      const { data, error } = await supabase.from('auditoria').select('creado_en,rol,accion,objetivo,detalle').order('creado_en', { ascending: false }).limit(40);
      if (error) return { total: 0, items: [], aviso: 'La tabla de auditoría aún no existe (supabase_seguridad.sql).' };
      return { total: (data || []).length, items: data || [] };
    });
    salida.alertas_sistema = bitacora.recientes(60);
    res.set('Cache-Control', 'no-store').json(salida);
  });
}

module.exports = { registrarRutas, registrarRutasAdmin, recientes, filtrarPorCiudad };
