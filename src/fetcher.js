// ─── FETCHER PRINCIPAL ────────────────────────────────────────────────────────
require('dotenv').config();
const { FEEDS } = require('./feeds.config');
const { detectCity, detectCategory, cityLabel } = require('./classifier');
const { fetchAllYoutube, YOUTUBE_CHANNELS } = require('./youtube');
const { postToTelegram } = require('./telegram');
const { postToFacebook } = require('./facebook');
const { enviarAlertasUrgentes } = require('./push');

const { fetchFeed, bingUrl, bingReal, bingImg } = require('./http');
const { registrarCiclo, limpiarAntiguos } = require('./stats');
const { traerPorHtml, traerTabla } = require('./html');
const { primeraImagenHtml, separarPorImagen } = require('./imgutil');
const { enlaceDeItem } = require('./enlaces');
const { edadUltimoContenidoHoras, esGenerado, generadorVivo } = require('./frescura');
const { esPolitePaul, adaptarPolitePaul, esAvatar } = require('./tuits');
const { Indice, eliminarDuplicados } = require('./dedup');
const { construirDuenos, hostDesalineado, verificarFacebook } = require('./verificar');

const { supabase } = require('./db');
const { esGenerador, hostDe: hostProveedor, evaluarCircuitos, debeOmitir } = require('./proveedores');
const bitacora = require('./bitacora');
const { tituloDeFacebook } = require('./fbtitulos');
const { construirDiagnostico } = require('./diagnostico');
const VERSION = require('../package.json').version;
const FALLOS_PAUSA_AUTOMATICA = 12;

// Edad máxima de una nota al guardarla. Antes era 7 días fijos (y "se borraría en la limpieza"): desde la 4.5 nada se borra solo,
// así que el límite solo evita traer notas viejísimas de portadas mal fechadas. Configurable con MAX_EDAD_INGESTA_DIAS (por defecto 30).
const EDAD_MAX_DIAS = Math.min(3650, Math.max(1, Number(process.env.MAX_EDAD_INGESTA_DIAS) || 30));
const EDAD_MAX_MS = EDAD_MAX_DIAS * 24 * 3600 * 1000;
let CIRCUITOS = new Map();     // proveedor externo (politepaul…) → { abierto, desde }
let INTENTOS_PROV = [];        // respuestas de proveedores externos durante el ciclo actual

function extractImage(item) {
  if (item.htmlImage) return item.htmlImage;
  if (item.bingImage) { const v = typeof item.bingImage === 'string' ? item.bingImage : item.bingImage._; if (v) return bingImg(String(v).trim()); }
  if (item.mediaContent?.$.url && !esAvatar(item.mediaContent.$.url)) return item.mediaContent.$.url;
  if (item.mediaThumbnail?.$.url) return item.mediaThumbnail.$.url;
  const g = item.mediaGroup && item.mediaGroup['media:content'];
  const gu = Array.isArray(g) ? g[0]?.$?.url : g?.$?.url;
  if (gu) return gu;
  if (item.enclosure?.url && !esAvatar(item.enclosure.url) && (!item.enclosure.type || item.enclosure.type.startsWith('image'))) return item.enclosure.url;
  return primeraImagenHtml(item['content:encoded'] || item.content || item.summary || '');
}

function stripHtml(str = '') {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

// Identificador estable de 16 caracteres (SHA-256): prácticamente sin colisiones
const crypto = require('crypto');
function makeId(feedId, link) {
  return crypto.createHash('sha256').update(feedId + '|' + link).digest('hex').slice(0, 16);
}
// Solo enlaces http(s): evita javascript:, data:, etc.
function urlSegura(u) {
  try { const p = new URL(String(u)); return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : null; }
  catch (e) { return null; }
}
// Quita caracteres de control y etiquetas que algunos medios dejan en titulares y resúmenes
function limpiarTexto(t) {
  return String(t || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

const DUENOS = construirDuenos(FEEDS);   // qué sitio pertenece a qué fuente
let INDICE = null;                        // noticias ya guardadas (para no insertar duplicados)
const ESTADO = new Map();   // estado más reciente de cada fuente (lo lee el panel de administración)
let CICLO = 0;

// Titulares escritos TODO EN MAYÚSCULAS → formato normal (conservando siglas y nombres de lugares)
const SIGLAS = new Set(['cne','onu','iva','dea','fbi','ue','eeuu','ee.uu.','coe','gad','iess','msp','fifa','ecu','tv','pib','bce','mtop','ant','sri','cpccs','cidh','oea','ia','usd']);
const PROPIOS = new Set(['manta','portoviejo','manabí','manabi','montecristi','jaramijó','jaramijo','rocafuerte','sucre','bahía','bahia','chone','jipijapa','guayaquil','quito','cuenca','ambato','loja','esmeraldas','machala','ibarra','ecuador','guayas','pichincha','azuay','los','ríos','rios','santa','elena','santo','domingo','tsáchilas','tsachilas','perú','peru','colombia','venezuela','estados','unidos','china','españa','argentina','chile','méxico','mexico','brasil','petroecuador','noboa','lasso','correa','correos','flor','arteaga','donald','trump','biden']);
function normalizarTitulo(t) {
  t = String(t || '').trim();
  const letras = t.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  if (letras.length < 12) return t;
  const mayus = letras.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '').length;
  if (mayus / letras.length < 0.7) return t;                 // ya está en formato normal
  const pal = t.toLowerCase().split(/(\s+)/).map(w => {
    const k = w.replace(/[^a-záéíóúüñ.]/g, '');
    if (SIGLAS.has(k)) return w.toUpperCase();
    if (PROPIOS.has(k)) return w.charAt(0).toUpperCase() + w.slice(1);
    return w;
  }).join('');
  return pal.charAt(0).toUpperCase() + pal.slice(1).replace(/([.!?¿¡]\s+)([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase());
}
// Filtros por sección del sitio: ruta (solo esa) y excluirRuta (todo menos esa)
function rutaOk(feed, link) {
  let p = '';
  try { p = new URL(link).pathname; } catch (e) { return true; }
  const lista = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const incl = lista(feed.ruta), excl = lista(feed.excluirRuta);
  if (incl.length && !incl.some(r => p.startsWith(r))) return false;
  if (excl.some(r => p.startsWith(r))) return false;
  return true;
}

function hostDe(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

async function processFeed(feed) {
  const prev = ESTADO.get(feed.id) || { fails: 0 };
  const result = { feed: feed.id, name: feed.name, ok: false, count: 0, error: null, via: null };

  // Portales oficiales de consulta (mapas, visores y paneles dinámicos) no son feeds RSS.
  // Se muestran como fuentes oficiales verificables sin marcarlos como fallidos ni scrapearlos a ciegas.
  if (feed.referencia) {
    ESTADO.set(feed.id, { fails: 0, ok: true, referencia: true, via: 'portal oficial', count: 0, error: null, ts: Date.now(), lastOk: Date.now(), info: 'Portal oficial de consulta; no publica un RSS estable.' });
    result.ok = true; result.referencia = true; result.via = 'portal oficial';
    return result;
  }

  // Si una fuente lleva 8 fallos seguidos, se reintenta solo 1 de cada 8 ciclos (cada 2 horas)
  // Reintentos espaciados: tras 8 fallos seguidos, 1 de cada 8 ciclos (~2 h); tras 12 (~10 h) el sitio se considera bloqueado para el servidor y
  // se prueba una vez al día. Se recupera solo en cuanto vuelve a responder. En el panel aparece como "pausa automática", no como falla.
  if (prev.fails >= 12 && CICLO % 96 !== 0) { result.skipped = true; result.error = prev.error; return result; }
  if (prev.fails >= 8 && prev.fails < 12 && CICLO % 8 !== 0) { result.skipped = true; result.error = prev.error; return result; }

  const intentosFallidos = [];
  try {
    console.log(`  Fetching: ${feed.name}...`);
    // Orden: RSS propio → alternos → Bing News (con la dirección real de cada nota)
    const intentos = [
      { via: 'directo', url: feed.url },
      ...(feed.alt || []).map(u => ({ via: 'alterno', url: u })),
      feed.bing ? { via: 'bing', url: bingUrl(feed.bingQ || feed.bing) } : null,
      feed.html ? { via: 'html', url: feed.html.url } : null,      // sitios sin RSS: lee su portada
    ].filter(t => t && t.url);

    let parsed = null, via = null, infoHtml = null;
    const hostsCaidos = new Set();   // host que ya falló por tiempo/bloqueo/DNS en este ciclo: no se insiste con sus otras URLs
    for (const t of intentos) {
      if (t.via !== 'html' && t.url && hostsCaidos.has(hostProveedor(t.url))) { intentosFallidos.push(`${t.via}: omitido: ${hostProveedor(t.url)} ya no respondió en este ciclo`); continue; }
      if (t.via !== 'html' && debeOmitir(t.url, CIRCUITOS, CICLO)) { intentosFallidos.push(`${t.via}: omitido: proveedor externo caído (circuito abierto), se sondea cada ${8 * 15 / 60} h`); continue; }
      try {
        if (t.via === 'html') {
          const h = feed.html.tabla ? await traerTabla(feed, supabase, makeId) : await traerPorHtml(feed, supabase, makeId);
          if (h.items.length > 0 || h.existentes > 0) { parsed = { items: h.items }; via = 'html'; infoHtml = `lectura de portada: ${h.total} titulares · ${h.items.length} nuevos · ${h.existentes} ya guardados` + (h.items[0] ? ` · fecha de la 1ª nota nueva: ${String(h.items[0].pubDate || 'sin fecha').slice(0, 25)}` : ''); break; }
          intentosFallidos.push('html: sin noticias');
          continue;
        }
        const p = await fetchFeed(t.url);
        if (esGenerador(t.url)) INTENTOS_PROV.push({ host: hostProveedor(t.url), ok: true });   // el proveedor respondió (aunque el feed esté vacío)
        let items = p.items || [];
        const total = items.length;
        if (t.via === 'bing') {
          items = items.map(it => ({ ...it, link: bingReal(it.link) }))
                       .filter(it => hostDe(it.link).endsWith(feed.bing));   // solo notas del sitio pedido
          if (!items.length) { intentosFallidos.push(`bing: ${total} resultados, 0 del sitio ${feed.bing}`); continue; }
        }
        if (items.length > 0) { parsed = { ...p, items }; via = t.via; break; }
        intentosFallidos.push(`${t.via}: sin noticias`);
      } catch (e) {
        if (t.via !== 'html' && esGenerador(t.url)) INTENTOS_PROV.push({ host: hostProveedor(t.url), ok: false });
        if (t.via !== 'html' && t.url && /timeout|ETIMEDOUT|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ECONNRESET|socket|TLS|status code (401|403|429)|anti-?bot/i.test(String(e.message))) hostsCaidos.add(hostProveedor(t.url));
        intentosFallidos.push(`${t.via}: ${String(e.message).split('\n')[0].slice(0, 160)}`);
      }
    }
    if (!parsed) throw new Error(intentosFallidos.join(' | ') || 'sin fuentes disponibles');

    // ¿Esta URL realmente pertenece a la fuente que dice ser? (feeds de Facebook)
    let destino = feed, advertencia = null;
    if (feed.verifica) {
      const v = verificarFacebook(feed, parsed, FEEDS);
      if (v.duenio && v.duenio.id !== feed.id) { destino = v.duenio; advertencia = `⚠️ ${v.motivo}: se guardó con el nombre correcto. Corrige la URL en feeds.config.js`; console.warn(`  ⚠️ ${feed.name}: ${v.motivo}`); }
      else if (v.ok === null && feed.estricto) throw new Error(`${v.motivo}; no se publicó para evitar mezclar medios`);
      else if (v.ok === null) { advertencia = `⚠️ ${v.motivo}`; console.warn(`  ⚠️ ${feed.name}: ${v.motivo}`); }
    }

    // Feeds adicionales de un medio que ya existe (comparte:'ecuavisa'): las notas se guardan con el nombre del medio original
    if (destino.comparte) destino = FEEDS.find(f => f.id === destino.comparte) || destino;

    const edadFeedH = edadUltimoContenidoHoras(parsed.items), generado = esGenerado(feed), vivo = generadorVivo(parsed);   // ¿el generador externo sigue refrescando este feed?
    if (esPolitePaul(parsed)) parsed = { ...parsed, items: adaptarPolitePaul(parsed) };   // cuentas de X: título, enlace e imagen propios de cada tuit
    const items = (parsed.items || []).slice(0, 20);
    const noticias = [];
    let antiguas = 0, desalineadas = 0, duplicadas = 0, invalidas = 0, filtradas = 0, muestra = '';
    const vistos = new Set();                                   // un mismo lote no puede traer dos veces la misma nota

    for (const item of items) {
      const titulo = normalizarTitulo(limpiarTexto(feed.fb ? tituloDeFacebook(item.title, item.content || item['content:encoded'] || item.summary || '') : item.title));   // Facebook: el título del feed es solo la 1.ª frase
      const link = urlSegura(enlaceDeItem(item));                // <link>, <guid> o la primera dirección del texto (nunca la del propio feed)
      if (!titulo || titulo.length < 10 || !link) {
        invalidas++;
        if (!muestra) muestra = `ej: título="${String(item.title || '').slice(0, 40)}" link="${String(item.link || '').slice(0, 50)}" guid="${String(item.guid || '').slice(0, 50)}"`;
        continue;
      }
      if (/news\.google\.com/i.test(link)) continue;          // nunca guardar enlaces de redirección de Google
      if (!rutaOk(feed, link)) { filtradas++; continue; }        // sección del sitio que no corresponde a esta fuente
      if (hostDesalineado(destino, link, DUENOS)) { desalineadas++; continue; }   // la nota es del sitio de OTRO medio: no se publica con este nombre
      const resumen = limpiarTexto(stripHtml(item.contentSnippet || item.summary || item.content || '')).slice(0, 400);
      if (feed.filtro && !feed.filtro.test(`${titulo} ${resumen}`)) { filtradas++; continue; }
      if (feed.excluir && feed.excluir.test(`${titulo} ${resumen}`)) { filtradas++; continue; }   // publicidad y similares   // p. ej. avisos del Pacífico que no mencionan Ecuador
      const pubDate = item.pubDate || item.isoDate;
      let ts = pubDate ? new Date(pubDate).getTime() : Date.now();
      if (!Number.isFinite(ts)) ts = Date.now();                       // fecha ilegible → ahora
      if (Date.now() - ts > EDAD_MAX_MS) { antiguas++; continue; }   // más antigua que el límite de ingesta (MAX_EDAD_INGESTA_DIAS)
      const imgUrl = urlSegura(extractImage(item)) ? urlSegura(extractImage(item)).replace(/^http:\/\//i, 'https://') : null;

      const ciudad = detectCity(titulo, resumen, destino.ciudad_base);
      const categoria = detectCategory(titulo, resumen);

      const nueva = {
        id: makeId(destino.id, link),
        titulo,
        resumen,
        url: link,
        fuente_id: destino.id,
        fuente_nombre: destino.name,
        tipo: destino.tipo,
        ciudad,
        ciudad_label: cityLabel(ciudad),
        categoria,
        img_url: imgUrl,
        publicado_en: new Date(ts).toISOString(),
        creado_en: new Date().toISOString(),
      };
      if (vistos.has(nueva.id) || (INDICE && INDICE.esDuplicada(nueva))) { duplicadas++; continue; }
      vistos.add(nueva.id);   // misma noticia ya guardada (misma URL o mismo titular)
      if (INDICE) INDICE.agregar(nueva);
      noticias.push(nueva);
    }

    if (noticias.length > 0) {
      for (const lote of separarPorImagen(noticias)) {
        const { error } = await supabase.from('noticias').upsert(lote, { onConflict: 'id', ignoreDuplicates: false });
        if (error) throw new Error(`Supabase: ${error.message}`);
      }
    }

    result.ok = true;
    result.count = noticias.length;
    result.via = via;
    if ((prev.fails || 0) >= 3) bitacora.registrar('info', 'fuentes', `${feed.name} se recuperó tras ${prev.fails} fallos (vía ${via})`);
    ESTADO.set(feed.id, { fails: 0, ok: true, via, count: noticias.length, leidas: items.length, antiguas, duplicadas, filtradas, desalineadas, invalidas, soloAlertas: !!feed.soloAlertas, generado, generadorVivo: vivo, edadFeedH: edadFeedH == null ? null : Math.round(edadFeedH * 10) / 10, info: [advertencia, generado && edadFeedH != null && edadFeedH >= 6 ? (vivo ? `⏱ la página no ha publicado en ${Math.round(edadFeedH)} h (el generador del feed sí está al día)` : `⏱ lo más reciente del feed tiene ${Math.round(edadFeedH)} h (si la página publicó algo después, el generador del feed no lo ha refrescado)`) : null, infoHtml, invalidas ? `${invalidas} sin título o enlace válido (${muestra})` : null, filtradas ? `${filtradas} omitidas por no corresponder (filtro del feed)` : null, desalineadas ? `${desalineadas} descartadas por enlazar al sitio de otro medio` : null, duplicadas ? `${duplicadas} omitidas por duplicadas` : null, antiguas ? `${antiguas} descartadas por tener más de ${EDAD_MAX_DIAS} días` : null].filter(Boolean).join(' · ') || null, error: null, ts: Date.now(), lastOk: Date.now(), detalle: intentosFallidos });
    console.log(`  ✅ ${feed.name}: ${noticias.length} noticias${via !== 'directo' ? ` (vía ${via})` : ''}`);
  } catch (err) {
    result.error = err.message;
    if (!(prev.fails > 0)) bitacora.registrar('aviso', 'fuentes', `${feed.name} dejó de responder: ${String(err.message).slice(0, 160)}`);
    ESTADO.set(feed.id, { fails: (prev.fails || 0) + 1, ok: false, via: null, count: 0, error: err.message, ts: Date.now(), lastOk: prev.lastOk || null, detalle: intentosFallidos });
    console.error(`  ❌ ${feed.name}: ${err.message}`);
  }
  return result;
}

// Estado actual de todas las fuentes (para el panel /admin.html)
function getEstado() {
  return FEEDS.filter(f => f.activo).map(f => ({
    id: f.id, nombre: f.name, sitio: f.bing || '', url: f.url, referencia: !!f.referencia, soloAlertas: !!f.soloAlertas,
    ...(ESTADO.get(f.id) || { ok: null, fails: 0, error: 'aún sin revisar' }),
  }));
}

// Diagnóstico completo (incluye fuentes pausadas e inactivas) para el panel y la exportación
function getDiagnostico(ciclos = []) {
  return construirDiagnostico({ feeds: FEEDS, estados: ESTADO, ciclos, circuitos: CIRCUITOS, version: VERSION });
}
const getCircuitos = () => [...CIRCUITOS].map(([host, c]) => ({ host, ...c }));

// La retención editorial no debe borrar noticias automáticamente.
// El archivo histórico se conserva en Supabase; cualquier política de archivo
// o purga debe ejecutarse mediante una migración revisada y una copia de seguridad.
async function cleanOldNews() {
  return { eliminadas: 0, modo: 'retencion_historica_no_destructiva' };
}

let EN_CURSO = false;
async function fetchAll() {
  if (EN_CURSO) { console.log('⏭️  Ya hay una recopilación en curso: se omite esta ejecución'); return { omitida: true }; }
  EN_CURSO = true;
  let r;
  try { r = await fetchAllInterno(); } finally { EN_CURSO = false; }
  require('./imagenes').completarImagenes().catch(() => {});   // rellena fotos que el RSS no trae (sin bloquear la recopilación)
  return r;
}
async function fetchAllInterno() {
  CICLO++;
  console.log(`\n🇪🇨 EcuaNews Fetcher — ${new Date().toLocaleString('es-EC')}`);
  console.log('━'.repeat(50));

  try { INDICE = new Indice(); await INDICE.cargar(supabase); } catch (e) { INDICE = null; console.error('Índice de duplicados:', e.message); }

  const feedsActivos = FEEDS.filter(f => f.activo);
  console.log(`📡 RSS: ${feedsActivos.length} fuentes | 📺 YouTube: ${YOUTUBE_CHANNELS.length} canales\n`);

  // ── 1. Feeds RSS ────────────────────────────────────────────────
  const rssResults = [];
  const chunkSize = 4;
  for (let i = 0; i < feedsActivos.length; i += chunkSize) {
    const chunk = feedsActivos.slice(i, i + chunkSize);
    const res = await Promise.allSettled(chunk.map(processFeed));
    rssResults.push(...res.map(r => r.value || r.reason));
  }
  // Proveedores externos: si todos sus feeds fallan a la vez, se abre el circuito (se deja de insistir) y se cierra solo al recuperarse
  { const ev = evaluarCircuitos(CIRCUITOS, INTENTOS_PROV); CIRCUITOS = ev.circuitos; INTENTOS_PROV = [];
    for (const c of ev.cambios) bitacora.registrar(c.evento === 'abierto' ? 'alerta' : 'info', 'proveedores', c.evento === 'abierto' ? `${c.host}: ${c.fallo} fuentes fallan a la vez y ninguna responde; se pausa el sondeo (1 de cada 8 ciclos)` : `${c.host} volvió a responder; se reanuda la lectura normal`); }
  // Historial por fuente para las estadísticas (no se guarda lo que se omitió por reintento espaciado)
  registrarCiclo(rssResults.filter(r => r && r.feed && !r.skipped).map(r => ({ fuente_id: r.feed, nombre: r.name, ok: !!r.ok, via: r.via, items: r.count || 0, error: r.error ? String(r.error).slice(0, 300) : null }))).catch(() => {});
  if (CICLO % 96 === 1) limpiarAntiguos().catch(() => {});

  // ── 2. YouTube RSS ───────────────────────────────────────────────
  const youtubeResult = await fetchAllYoutube();

  // ── 3. Limpieza ─────────────────────────────────────────────────
  await postToTelegram().catch(e => console.error('Telegram:', e.message));
  await postToFacebook().catch(e => console.error('Facebook:', e.message));
  await enviarAlertasUrgentes().catch(e => console.error('Push:', e.message));

  await eliminarDuplicados(supabase).catch(e => console.error('Duplicados:', e.message));
  await cleanOldNews();

  const okRss = rssResults.filter(r => r?.ok).length;
  const totalRss = rssResults.reduce((s, r) => s + (r?.count || 0), 0);

  console.log('\n' + '━'.repeat(50));
  console.log(`📰 RSS: ${okRss}/${feedsActivos.length} fuentes · ${totalRss} noticias`);
  console.log(`📺 YouTube: ${youtubeResult.total} videos`);
  console.log(`📊 Total: ${totalRss + youtubeResult.total} items procesados`);

  return { okRss, totalRss, youtubeResult };
}

if (require.main === module) {
  fetchAll().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });
}

module.exports = { extractImage, fetchAll, fetchEnCurso: () => EN_CURSO, getEstado, getDiagnostico, getCircuitos, EDAD_MAX_DIAS, makeId, normalizarTitulo, rutaOk, cleanOldNews };
