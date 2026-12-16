// ─── SERVIDOR API ECUANEWS ────────────────────────────────────────────────────
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const cron = require('node-cron');
const { fetchAll, fetchEnCurso, getEstado, getDiagnostico, getCircuitos } = require('./fetcher');
const { registrarRutas: registrarV45, registrarRutasAdmin: registrarV45Admin } = require('./v45');
const { registrarRutas } = require('./push');
const { registrarRutas: registrarStats } = require('./stats');
const { registrarRutas: registrarShare } = require('./share');
const { reclasificarTodo } = require('./reclasificar');
const { registrarRutas: registrarServicios } = require('./servicios');
const { registrarRutas: registrarEmergencias } = require('./emergencias');
const { registrarRutas: registrarSismos } = require('./sismos');
const { SOLO_ALERTAS } = require('./feeds.config');
const { registrarRutas: registrarSeo } = require('./seo');
const { registrarRutas: registrarAdminPlus } = require('./adminplus');
const { limitador, tokenAdminValido, CATEGORIAS, CIUDADES, limpiarBusqueda, entero, idFuente, idNoticia } = require('./seguridad');
const { validarRangoArchivo } = require('./archivo');

const app = express();
const PORT = process.env.PORT || 3000;
const INTERVAL = 15; // cada 15 minutos, fijo
const VERSION = require('../package.json').version;

const { supabase, usaServicio, diagnostico } = require('./db');
const { actualizarIndicadores } = require('./indicadores');
const { actualizarMercados } = require('./mercados');
const { registrarRutas: registrarTasas } = require('./tasas');
const { actualizarTasasBce } = require('./tasas_bce');
const { agruparCoberturas } = require('./coberturas');
const { verificarGrupo } = require('./verificacion');

app.set('trust proxy', 1);                       // Render pone UN proxy delante: así req.ip no se puede falsificar
app.disable('x-powered-by');
const ORIGENES_PERMITIDOS = new Set((process.env.CORS_ORIGINS || 'https://rdm-tv.github.io').split(',').map(x => x.trim()).filter(Boolean));
app.use(cors({
  origin(origin, cb) {
    // Clientes sin Origin (health checks, cron y herramientas servidor-servidor) siguen permitidos.
    if (!origin || ORIGENES_PERMITIDOS.has(origin)) return cb(null, true);
    return cb(new Error('Origen no permitido por CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-admin-token', 'Authorization'],
  maxAge: 600,
}));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  next();
});
app.use(express.json({ limit: '20kb', strict: true }));         // cuerpos pequeños: nadie necesita enviar más
app.use('/api', limitador({ nombre: 'api', max: 300, ms: 60000 }));   // 300 solicitudes por minuto por IP

// GET /api/noticias   (ciudad, categoria, q, solo, fuente, desde, limit, offset)
// Orden estable: fecha y, si empatan, id (así la paginación no repite ni salta notas).
const ORDEN = q => q.order('publicado_en', { ascending: false }).order('id', { ascending: true });
// Campos que consume el sitio público; evita exponer columnas internas de la base de datos.
const COLUMNAS_PUBLICAS = 'id,titulo,resumen,fuente_id,fuente_nombre,ciudad,ciudad_label,categoria,tipo,url,img_url,publicado_en';
// Consulta base de noticias (sin enlaces de redirección de Google)
const baseNoticias = (categoria, f = {}) => {
  let q = supabase.from('noticias').select(COLUMNAS_PUBLICAS, { count: 'exact' }).not('url', 'ilike', '%news.google.com%');
  if (categoria) q = q.eq('categoria', categoria);
  if (f.fuente) q = q.eq('fuente_id', f.fuente);
  else if (SOLO_ALERTAS.length) q = q.not('fuente_id', 'in', `(${SOLO_ALERTAS.join(',')})`);   // avisos de emergencia: solo van a la pestaña Emergencias
  if (f.desde) q = q.gte('publicado_en', f.desde);
  return q;
};

// Al elegir una ciudad: PRIMERO las noticias de esa ciudad (de la más reciente a la más antigua)
// y, después, las nacionales. Así las notas locales no quedan enterradas bajo las del país.
async function pagina_ciudad(ciudad, categoria, offset, limit, f) {
  const L = await ORDEN(baseNoticias(categoria, f).eq('ciudad', ciudad)).range(offset, offset + limit - 1);
  if (L.error) throw new Error(L.error.message);
  const locales = L.count || 0;
  let filas = L.data || [];
  const ini = filas.length < limit ? Math.max(0, offset - locales) : 0;
  const N = await ORDEN(baseNoticias(categoria, f).eq('ciudad', 'nacional')).range(ini, ini + (filas.length < limit ? limit - filas.length : 1) - 1);
  if (N.error) throw new Error(N.error.message);
  if (filas.length < limit) filas = filas.concat(N.data || []);
  return { filas, total: locales + (N.count || 0), locales };
}

app.get('/api/noticias', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
  try {
    const catIn = String(req.query.categoria || '');
    const categoria = catIn && catIn !== 'todas' ? (CATEGORIAS.has(catIn) ? catIn : null) : '';
    if (categoria === null) return res.status(400).json({ ok: false, error: 'Categoría inválida' });
    // Internacional no pertenece a ninguna ciudad: se muestra completa sin importar la ciudad elegida
    const ciudadIn = categoria === 'internacional' ? '' : String(req.query.ciudad || '');
    const ciudad = ciudadIn && ciudadIn !== 'todas' ? (CIUDADES.has(ciudadIn) ? ciudadIn : null) : '';
    if (ciudad === null) return res.status(400).json({ ok: false, error: 'Ciudad inválida' });
    const q = limpiarBusqueda(req.query.q);
    const solo = req.query.solo === '1';
    const lim = entero(req.query.limit, 50, 1, 250), off = entero(req.query.offset, 0, 0, 20000);
    const horas = entero(req.query.desde, 0, 0, 168);        // "desde" = últimas N horas
    const f = { fuente: idFuente(req.query.fuente), desde: horas ? new Date(Date.now() - horas * 3600000).toISOString() : '' };

    // solo=1 → únicamente noticias de esa ciudad (lo usan las tendencias de la ciudad)
    if (ciudad && solo && !q) {
      const r = await ORDEN(baseNoticias(categoria, f).eq('ciudad', ciudad)).range(off, off + lim - 1);
      if (r.error) return res.status(500).json({ ok: false, error: 'Error al consultar' });
      return res.json({ ok: true, total: r.count, noticias: r.data || [], actualizado: new Date().toISOString() });
    }
    if (ciudad && !q) {
      const r = await pagina_ciudad(ciudad, categoria, off, lim, f);
      return res.json({ ok: true, total: r.total, locales: r.locales, noticias: r.filas, actualizado: new Date().toISOString() });
    }

    let query = ORDEN(baseNoticias(categoria, f)).range(off, off + lim - 1);
    if (ciudad) query = query.eq('ciudad', ciudad);   // búsqueda dentro de la ciudad elegida
    if (q) {
      query = query.or(
        `titulo.ilike.%${q}%,resumen.ilike.%${q}%,fuente_nombre.ilike.%${q}%,ciudad_label.ilike.%${q}%,fuente_id.ilike.%${q}%`
      );
    }
    const { data, error, count } = await query;
    if (error) return res.status(500).json({ ok: false, error: 'Error al consultar' });
    res.json({ ok: true, total: count, noticias: data || [], actualizado: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Error interno' });
  }
});

// Coberturas: agrupa publicaciones relacionadas sin borrar ni fusionar las notas originales.
app.get('/api/coberturas', async (req, res) => {
  try {
    const limit = entero(req.query.limit, 350, 50, 500);
    const desde = new Date(Date.now() - 72 * 3600000).toISOString();
    let q = supabase.from('noticias').select(COLUMNAS_PUBLICAS).gte('publicado_en', desde)
      .neq('tipo', 'youtube').order('publicado_en', { ascending: false }).limit(limit);
    const categoria = String(req.query.categoria || '');
    if (categoria && categoria !== 'todas') {
      if (!CATEGORIAS.has(categoria)) return res.status(400).json({ok:false,error:'Categoría inválida'});
      q = q.eq('categoria', categoria);
    }
    const {data,error}=await q;
    if(error)return res.status(500).json({ok:false,error:'No se pudieron consultar coberturas'});
    const grupos=agruparCoberturas(data||[]).map(g=>({...g,verificacion:verificarGrupo(g)}));
    res.set('Cache-Control','public, max-age=60, stale-while-revalidate=120');
    res.json({ok:true,coberturas:grupos,noticias_analizadas:(data||[]).length,actualizado:new Date().toISOString(),metodo:'similitud_textual_no_confirmatoria'});
  } catch(e){res.status(500).json({ok:false,error:'Error interno'});}
});

// Archivo histórico: permite consultar noticias fuera de la ventana de actualidad (168 h).
// Los filtros son opcionales; el rango predeterminado muestra los últimos 30 días.
app.get('/api/archivo', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=90');
  try {
    const fechaEcuador = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const hoy = fechaEcuador(new Date());
    const hace30 = fechaEcuador(new Date(Date.now() - 30 * 86400000));
    const rango = validarRangoArchivo(req.query.desde || hace30, req.query.hasta || hoy);
    if (!rango.ok) return res.status(400).json({ ok: false, error: rango.error });

    const catIn = String(req.query.categoria || '');
    const categoria = catIn && catIn !== 'todas' ? (CATEGORIAS.has(catIn) ? catIn : null) : '';
    if (categoria === null) return res.status(400).json({ ok: false, error: 'Categoría inválida' });
    const ciudadIn = String(req.query.ciudad || '');
    const ciudad = ciudadIn && ciudadIn !== 'todas' ? (CIUDADES.has(ciudadIn) ? ciudadIn : null) : '';
    if (ciudad === null) return res.status(400).json({ ok: false, error: 'Ciudad inválida' });
    if (req.query.fuente && !idFuente(req.query.fuente)) return res.status(400).json({ ok: false, error: 'Fuente inválida' });

    const q = limpiarBusqueda(req.query.q);
    const lim = entero(req.query.limit, 30, 1, 100);
    const off = entero(req.query.offset, 0, 0, 50000);
    let consulta = ORDEN(supabase.from('noticias').select(COLUMNAS_PUBLICAS, { count: 'exact' })
      .not('url', 'ilike', '%news.google.com%'));
    if (rango.desde) consulta = consulta.gte('publicado_en', rango.desde);
    if (rango.hasta) consulta = consulta.lte('publicado_en', rango.hasta);
    if (categoria) consulta = consulta.eq('categoria', categoria);
    if (ciudad) consulta = consulta.eq('ciudad', ciudad);
    if (req.query.fuente) consulta = consulta.eq('fuente_id', idFuente(req.query.fuente));
    if (q) consulta = consulta.or(`titulo.ilike.%${q}%,resumen.ilike.%${q}%,fuente_nombre.ilike.%${q}%,ciudad_label.ilike.%${q}%`);
    const { data, error, count } = await consulta.range(off, off + lim - 1);
    if (error) {
      console.error('Archivo histórico:', error.message);
      return res.status(500).json({ ok: false, error: 'No se pudo consultar el archivo histórico' });
    }
    return res.json({ ok: true, total: count || 0, noticias: data || [], filtros: { desde: req.query.desde || hace30, hasta: req.query.hasta || hoy, ciudad: ciudad || 'todas', categoria: categoria || 'todas', fuente: req.query.fuente || '', q }, limit: lim, offset: off, actualizado: new Date().toISOString() });
  } catch (err) {
    console.error('Archivo histórico:', err.message);
    return res.status(500).json({ ok: false, error: 'Error interno al consultar el archivo histórico' });
  }
});

app.get('/api/noticias/:id', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  const id = idNoticia(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Identificador inválido' });
  const { data, error } = await supabase.from('noticias').select(COLUMNAS_PUBLICAS).eq('id', id).single();
  if (error) return res.status(404).json({ ok: false, error: 'No encontrada' });
  res.json({ ok: true, noticia: data });
});

// GET /api/ciudades
app.get('/api/ciudades', async (req, res) => {
  const { data, error } = await supabase
    .from('noticias').select('ciudad,ciudad_label')
    .gte('publicado_en', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
  if (error) return res.status(500).json({ ok: false, error: error.message });
  const counts = {};
  for (const row of data || []) {
    if (!counts[row.ciudad]) counts[row.ciudad] = { ciudad: row.ciudad, label: row.ciudad_label, total: 0 };
    counts[row.ciudad].total++;
  }
  res.json({ ok: true, ciudades: Object.values(counts).sort((a,b) => b.total - a.total) });
});

// GET /api/fuentes — medios con noticias (se guarda 10 minutos para no consultar la base en cada visita)
let cacheFuentes = { t: 0, d: null };
app.get('/api/fuentes', async (req, res) => {
  if (cacheFuentes.d && Date.now() - cacheFuentes.t < 600000) return res.json({ ok: true, fuentes: cacheFuentes.d });
  const { data, error } = await supabase.from('noticias').select('fuente_id,fuente_nombre,publicado_en').order('publicado_en', { ascending: false }).limit(5000);
  if (error) return res.status(500).json({ ok: false, error: 'Error al consultar' });
  const fuentes = {};
  for (const row of data || []) {
    if (!fuentes[row.fuente_id]) fuentes[row.fuente_id] = { id: row.fuente_id, nombre: row.fuente_nombre, ultima_noticia: row.publicado_en, total: 0 };
    fuentes[row.fuente_id].total++;
  }
  cacheFuentes = { t: Date.now(), d: Object.values(fuentes) };
  res.json({ ok: true, fuentes: cacheFuentes.d });
});

// GET /api/rss  — feed RSS de EcuaNews (para auto-publicar en Facebook, etc.)
// Ej: /api/rss?ciudad=manta   |   /api/rss?categoria=seguridad
app.get('/api/rss', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');
  try {
    const ciudad = CIUDADES.has(String(req.query.ciudad)) ? String(req.query.ciudad) : '';
    const categoria = CATEGORIAS.has(String(req.query.categoria)) ? String(req.query.categoria) : '';
    let query = supabase.from('noticias').select(COLUMNAS_PUBLICAS)
      .order('publicado_en', { ascending: false }).limit(30);
    if (ciudad) query = query.eq('ciudad', ciudad);
    if (categoria) query = query.eq('categoria', categoria);
    const { data, error } = await query;
    if (error) return res.status(500).send('Error');
    const x = t => String(t || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const items = (data || []).map(n => `
    <item>
      <title>${x(n.titulo)}</title>
      <link>${x(n.url)}</link>
      <guid isPermaLink="false">${x(n.id)}</guid>
      <pubDate>${new Date(n.publicado_en).toUTCString()}</pubDate>
      <category>${x(n.ciudad_label)}</category>
      <description>${x(n.resumen)}</description>
    </item>`).join('');
    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>EcuaNews${ciudad ? ' — ' + x(ciudad) : ''}</title>
  <link>https://rdm-tv.github.io/EcuaNews/</link>
  <description>Noticias de Ecuador en tiempo real</description>${items}
</channel></rss>`);
  } catch (e) { res.status(500).send(e.message); }
});

registrarRutas(app); // /api/push/*  (alertas de última hora)
registrarShare(app);  // /n/:id  (página para compartir noticias con imagen y publicidad)
registrarStats(app, getEstado); // /api/track y /api/admin/*  (estadísticas y panel)

// Configuración pública para el frontend (cuentas de usuario).
// La clave "anon" de Supabase es pública por diseño; la seguridad la dan las políticas RLS.
app.get('/api/config', (req, res) => {
  res.json({ ok: true, supabaseUrl: process.env.SUPABASE_URL || null, supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null });
});

// GET /api/health
app.get('/api/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, ready: usaServicio, estado: usaServicio ? 'operativo' : 'degradado_solo_lectura', version: VERSION, uptime: Math.floor(process.uptime()), escritura: diagnostico });
});

// Liveness: confirma que el proceso responde. No depende de Supabase.
app.get('/api/health/live', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, estado: 'vivo', version: VERSION, uptime: Math.floor(process.uptime()) });
});

// Readiness: verifica conectividad real con Supabase y la clave privilegiada de escritura.
// Separa un proceso vivo de un backend listo para ingerir y persistir noticias.
app.get('/api/health/ready', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  let base = { conectado: false, escritura_privilegiada: usaServicio, diagnostico: diagnostico };
  try {
    const consulta = await supabase.from('noticias').select('id', { head: true, count: 'exact' }).limit(1);
    if (consulta.error) { console.warn('Health Supabase:', consulta.error.message); base.error = 'No se pudo consultar Supabase'; }
    else base.conectado = true;
  } catch (e) { console.warn('Health Supabase:', e.message); base.error = 'No se pudo conectar con Supabase'; }
  const ready = base.conectado && base.escritura_privilegiada;
  res.status(ready ? 200 : 503).json({ ok: ready, ready, estado: ready ? 'operativo' : 'degradado', version: VERSION, dependencias: { supabase: base } });
});

// POST /api/fetch — actualizar ahora.
// Con la clave de administrador (cabecera x-admin-token) siempre; el público puede pedirlo como máximo
// una vez cada 2 minutos en todo el servidor, y nunca si ya hay una recopilación en curso.
app.post('/api/fetch', limitador({ nombre: 'fetch', max: 6, ms: 600000 }), (req, res) => {
  // La recopilación consume recursos y escribe en la base de datos: solo administradores.
  if (!tokenAdminValido(req)) return res.status(401).json({ ok: false, error: 'Se requiere autorización administrativa.' });
  if (fetchEnCurso()) return res.status(409).json({ ok: false, message: 'Ya hay una actualización en curso' });
  fetchAll().catch(err => console.error('Actualización manual:', err));
  res.status(202).json({ ok: true, message: 'Actualización iniciada' });
});

registrarServicios(app);   // /api/deportes, /api/indicadores y /api/mercados
registrarTasas(app);       // /api/tasas (hipotecario, ahorro, plazo fijo) y su edición en el panel
registrarSismos(app);      // /api/sismos (USGS + EMSC + GEOFON)
registrarEmergencias(app); // /api/emergencias (avisos de IG-EPN, INAMHI, SGR e INOCAR)
registrarSeo(app);
require('./tablas').registrarRutas(app);   // 4.5: /api/tablas/ligapro y /api/tablas/libertadores
registrarV45(app);                         // 4.5: /api/en-vivo, /api/mapa/eventos, /api/movilidad, /api/servicios-publicos, /api/archivo/cronologia
registrarV45Admin(app, { getDiagnostico, getCircuitos });   // 4.5: /api/admin/diagnostico (CSV/TXT/JSON) y /api/admin/control
registrarAdminPlus(app);   // panel: noticias, reportes, duplicados, indicadores, avisos, sistema, seguridad         // robots.txt, sitemaps y páginas por ciudad/categoría

// POST /api/reportar — los lectores avisan de duplicados, enlaces rotos o errores de clasificación
const MOTIVOS = new Set(['duplicada', 'enlace_roto', 'categoria_incorrecta', 'ciudad_incorrecta', 'otro']);
app.post('/api/reportar', limitador({ nombre: 'reporte', max: 10, ms: 600000 }), async (req, res) => {
  try {
    const id = idNoticia(req.body?.id), motivo = String(req.body?.motivo || '');
    if (!id || !MOTIVOS.has(motivo)) return res.status(400).json({ ok: false, error: 'Datos inválidos' });
    const nota = String(req.body?.nota || '').replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 300);
    const { error } = await supabase.from('reportes').insert({ noticia_id: id, motivo, nota: nota || null });
    if (error) { console.error('Reporte:', error.message); return res.status(500).json({ ok: false, error: 'No se pudo registrar el reporte' }); }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ ok: false, error: 'Error interno' }); }
});

// POST /api/admin/reclasificar — operación mutante protegida; nunca ejecutar mediante GET.
app.post('/api/admin/reclasificar', async (req, res) => {
  if (!process.env.ADMIN_TOKEN) return res.status(503).json({ ok: false, error: 'ADMIN_TOKEN no está configurado en Render' });
  if (!tokenAdminValido(req)) return res.status(401).json({ ok: false, error: 'clave incorrecta' });
  res.json(await reclasificarTodo({ duplicados: req.body?.duplicados === true }));
});

// Cualquier /api desconocida responde JSON (nunca la página HTML por defecto de Express).
app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Ruta no encontrada' }));

// Indicadores económicos: revisión automática diaria a las 06:15 (hora de Ecuador).
cron.schedule('15 6 * * *', () => {
  console.log('📈 Revisión diaria de indicadores económicos');
  actualizarIndicadores().catch(e => console.error('Indicadores:', e.message));
  actualizarMercados({ historial: true }).catch(e => console.error('Mercados (diario):', e.message));   // un punto diario para los gráficos históricos
}, { timezone: 'America/Guayaquil' });

// Promedios y topes del BCE (hipotecario, ahorro, plazo fijo): cada día a las 07:30 (la página se renueva a inicios de mes).
// Combustibles: el precio cambia el día 12 a las 00:00. Del 11 al 16 se revisa cada 30 minutos (verificación cruzada); el resto del mes, cada 6 horas.
const revisarCombustibles = () => require('./indicadores').actualizarIndicadores().catch(e => console.error('Combustibles:', e.message));
cron.schedule('*/30 * 11-16 * *', revisarCombustibles, { timezone: 'America/Guayaquil' });
cron.schedule('20 */6 * * *', revisarCombustibles, { timezone: 'America/Guayaquil' });
// Historial de la canasta: se completa desde los boletines del INEC (una vez al arrancar y cada semana)
const rellenarCanastaInec = () => require('./inec_boletines').rellenarCanasta({ supabase: require('./db').supabase, axios: require('axios'), conocidos: ['2024-07', '2026-01', '2026-03', '2026-06', '2026-07', '2026-11'] }).then(r => { if (r.agregados && r.agregados.length) console.log('📈 Canasta: relleno histórico', r.agregados.length, 'meses'); }).catch(e => console.warn('Relleno canasta:', e.message));
// Tablas de posiciones: se renuevan cada lunes a las 06:00 (y al arrancar), además del caché de 6 h al consultarlas
cron.schedule('0 6 * * 1', () => require('./tablas').refrescarTodas().then(r => console.log('🏆 Tablas de posiciones:', JSON.stringify(r))), { timezone: 'America/Guayaquil' });
setTimeout(() => require('./tablas').refrescarTodas().then(r => console.log('🏆 Tablas de posiciones:', JSON.stringify(r))).catch(() => {}), 60000);
cron.schedule('40 5 * * 1', rellenarCanastaInec, { timezone: 'America/Guayaquil' });
setTimeout(rellenarCanastaInec, 120000);
cron.schedule('30 7 * * *', () => actualizarTasasBce().then(r => { if (!r.ok) console.warn('Tasas BCE:', r.motivo); }).catch(e => console.error('Tasas BCE:', e.message)), { timezone: 'America/Guayaquil' });

// Mercados en vivo: criptomonedas y metales cada 10 min; acciones cada 15 min en horario bursátil (lun–vie, 8:00–17:00 Ecuador).
cron.schedule('*/10 * * * *', () => actualizarMercados({ grupos: ['cripto', 'metales'] }).catch(e => console.error('Mercados:', e.message)), { timezone: 'America/Guayaquil' });
cron.schedule('*/15 8-17 * * 1-5', () => actualizarMercados({ grupos: ['acciones'] }).catch(e => console.error('Acciones:', e.message)), { timezone: 'America/Guayaquil' });

// CRON cada 15 minutos
cron.schedule(`*/${INTERVAL} * * * *`, () => {
  console.log(`\n⏰ Cron — ${new Date().toLocaleString('es-EC')}`);
  fetchAll().catch(console.error);
});

app.listen(PORT, () => {
  console.log(`\n🚀 EcuaNews API en puerto ${PORT}`);
  console.log(`⏰ Fetch cada ${INTERVAL} minutos`);
  fetchAll().catch(console.error);
  // Primera carga de indicadores al iniciar; no esperar hasta el siguiente cron de las 06:15.
  setTimeout(() => actualizarIndicadores().then(r => console.log('📈 Carga inicial de indicadores:', r.actualizados || 0, 'actualizados')).catch(e => console.error('Indicadores iniciales:', e.message)), 30 * 1000);
  setTimeout(() => actualizarTasasBce().then(r => { if (!r.ok) console.warn('Tasas BCE:', r.motivo); }).catch(e => console.error('Tasas BCE:', e.message)), 75 * 1000);
  setTimeout(() => actualizarMercados().catch(e => console.error('Mercados iniciales:', e.message)), 45 * 1000);
  setTimeout(() => reclasificarTodo().catch(console.error), 20 * 60 * 1000);   // 20 min después de arrancar, cuando ya terminó la primera recopilación   // corrige lo ya guardado (una vez por arranque)
});

module.exports = app;
