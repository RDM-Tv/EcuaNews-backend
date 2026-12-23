'use strict';
// ─── DIAGNÓSTICO DETALLADO DE FUENTES (con exportación CSV / informe de texto / JSON) ─────────────────────────
// Convierte el estado interno de cada fuente en un diagnóstico explicado: qué falló, por qué (causa probable),
// qué hacer (solución recomendada) y si varias fuentes comparten la misma causa raíz (p. ej. un proveedor externo caído).
// Sirve para exportar todo de una vez desde el panel y no tener que sacar capturas de pantalla.
const { hostDe, esGenerador } = require('./proveedores');

const CATEGORIAS = {
  enlace_roto: { causa: 'La dirección del feed ya no existe (HTTP 404/410). Si es un feed generado por un servicio externo, venció, se borró o ese servicio dejó de funcionar.', solucion: 'Si el medio tiene sitio web: apuntar la fuente a su RSS propio (/feed/) y al respaldo de Bing/HTML. Si es una cuenta de X o Facebook: generar un feed nuevo y reemplazar la URL, o dejar la fuente pausada (pausada) hasta tener uno.' },
  bloqueado: { causa: 'El sitio rechaza las lecturas automáticas desde el servidor (HTTP 401/403), típico de protección anti-bots o de bloqueo a IP de centros de datos.', solucion: 'Usar la lectura por Bing News (bing) o por portada (html) como respaldo; si persiste, el medio no permite acceso automático y conviene pausarla.' },
  pago_requerido: { causa: 'El generador de feeds (rss.app u otro) responde 402 Payment Required: el plan venció, se pasó del límite de feeds o requiere pago.', solucion: 'Renovar o ampliar el plan del generador, o reemplazar esos feeds por el RSS propio del medio. Mientras tanto conviene dejar la fuente pausada.' },
  limite: { causa: 'El sitio limita las solicitudes (HTTP 429): se pidió demasiado seguido.', solucion: 'Espaciar la lectura de esa fuente o dejar que el reintento espaciado automático la recupere.' },
  servidor: { causa: 'El servidor del medio respondió con error interno (HTTP 5xx). Suele ser temporal.', solucion: 'Esperar: el sistema reintenta solo. Si dura más de un día, revisar si el medio cambió de dirección.' },
  dns: { causa: 'El dominio no existe o no se resuelve (ENOTFOUND).', solucion: 'Verificar que el dominio siga vigente; si el medio cambió de dominio, actualizar la URL; si desapareció, pausarla.' },
  timeout: { causa: 'El servidor tardó demasiado en responder.', solucion: 'Temporal en la mayoría de casos. Si se repite, ese sitio es muy lento: dejar solo el respaldo de Bing.' },
  conexion: { causa: 'La conexión fue rechazada o cortada por el servidor.', solucion: 'Temporal en la mayoría de casos; revisar si el sitio cambió de hosting.' },
  bloqueo_antibot: { causa: 'El sitio devolvió una página HTML (verificación anti-bots) en lugar del RSS.', solucion: 'Usar respaldo bing/html o pausar la fuente si el medio no permite acceso automático.' },
  vacio: { causa: 'El servidor respondió sin contenido.', solucion: 'Revisar la URL del feed; si el generador externo está caído, usar el RSS propio del medio.' },
  sin_resultados: { causa: 'La lectura funcionó pero no encontró noticias (el feed está vacío o el respaldo no halló notas del sitio).', solucion: 'Confirmar que el medio publique; si el feed siempre está vacío, cambiar de URL.' },
  formato: { causa: 'La respuesta no es un RSS/Atom válido (XML dañado o formato distinto).', solucion: 'Abrir la URL en el navegador para ver qué devuelve; usar otro feed del medio o el respaldo html.' },
  verificacion: { causa: 'El feed pertenece a otro medio distinto del que dice ser (protección contra mezclar medios).', solucion: 'Corregir la URL del feed para que corresponda al medio.' },
  base_datos: { causa: 'Se leyeron las notas pero falló el guardado en Supabase.', solucion: 'Revisar SUPABASE_SERVICE_KEY, permisos y el estado de Supabase (no es un problema de la fuente).' },
  omitido: { causa: 'Se omitió este intento porque el proveedor externo de feeds está caído (circuito abierto); solo se sondea periódicamente.', solucion: 'Se recupera solo cuando el proveedor vuelva a responder. Para no depender de él, configurar el RSS o la web propia del medio.' },
  otro: { causa: 'Error no clasificado.', solucion: 'Revisar el texto del error y probar la URL con "Probar una fuente nueva" en el panel.' },
  ninguna: { causa: '', solucion: '' },
};

function clasificarError(texto) {
  const t = String(texto || '');
  if (!t) return { categoria: 'ninguna', http: null };
  const http = (/status code (\d{3})/i.exec(t) || [])[1] || null;
  let categoria = 'otro';
  if (/proveedor.*ca[ií]do|circuito abierto/i.test(t)) categoria = 'omitido';
  else if (/status code (404|410)/i.test(t)) categoria = 'enlace_roto';
  else if (/status code (401|403)/i.test(t)) categoria = 'bloqueado';
  else if (/status code 402/i.test(t)) categoria = 'pago_requerido';
  else if (/status code 429/i.test(t)) categoria = 'limite';
  else if (/status code 5\d\d/i.test(t)) categoria = 'servidor';
  else if (/ENOTFOUND|EAI_AGAIN/i.test(t)) categoria = 'dns';
  else if (/ETIMEDOUT|timeout|ECONNABORTED|aborted/i.test(t)) categoria = 'timeout';
  else if (/ECONNREFUSED|ECONNRESET|socket hang up|ENETUNREACH/i.test(t)) categoria = 'conexion';
  else if (/devolvi[oó] HTML|anti-?bot/i.test(t)) categoria = 'bloqueo_antibot';
  else if (/respuesta vac[ií]a/i.test(t)) categoria = 'vacio';
  else if (/sin noticias|0 del sitio|0 resultados/i.test(t)) categoria = 'sin_resultados';
  else if (/Non-whitespace|Unexpected close tag|Invalid character|Unexpected end|xml|parse/i.test(t)) categoria = 'formato';
  else if (/evitar mezclar|no corresponde/i.test(t)) categoria = 'verificacion';
  else if (/Supabase/i.test(t)) categoria = 'base_datos';
  return { categoria, http };
}

// "directo: Request failed… | alterno: … | bing: …" → [{via, texto, categoria, http}]
function intentosDeError(error, detalle) {
  const partes = Array.isArray(detalle) && detalle.length ? detalle : String(error || '').split(' | ').filter(Boolean);
  return partes.map(p => {
    const m = /^(directo|alterno|bing|html)\s*:\s*(.*)$/s.exec(String(p).trim());
    const via = m ? m[1] : 'otro', texto = (m ? m[2] : String(p)).trim();
    return { via, texto, ...clasificarError(texto) };
  });
}

function categoriaPrincipal(intentos, errorCrudo) {
  if (!intentos.length) return clasificarError(errorCrudo);
  const conteo = {};
  for (const i of intentos) conteo[i.categoria] = (conteo[i.categoria] || 0) + 1;
  const orden = Object.entries(conteo).sort((a, b) => b[1] - a[1]);
  const mejor = orden[0][0];
  const http = (intentos.find(i => i.categoria === mejor) || {}).http || null;
  return { categoria: mejor, http };
}

function tipoAcceso(feed) {
  if (feed.referencia) return 'portal_oficial';
  const host = hostDe(feed.url);
  if (/^nitter\.|fxtwitter/.test(host)) return 'puente_x_gratuito';
  if (/politepaul/.test(host)) return 'cuenta_x_politepaul';
  if (/rss\.app/.test(host)) return 'facebook_rssapp';
  if (/fetchrss/.test(host)) return 'facebook_fetchrss';
  if (feed.html && !feed.url) return 'html';
  return 'rss_propio';
}

function minutosDesde(ts, ahora) { return Number(ts) > 0 ? Math.max(0, Math.round((ahora - Number(ts)) / 60000)) : null; }

function filaFuente(feed, est, ciclo, circuitos, ahora) {
  est = est || null;
  const intentos = est && est.ok === false ? intentosDeError(est.error, est.detalle) : [];
  const principal = est && est.ok === false ? categoriaPrincipal(intentos, est.error) : { categoria: 'ninguna', http: null };
  const cat = CATEGORIAS[principal.categoria] || CATEGORIAS.otro;
  let estado = 'sin_datos';
  if (feed.pausada) estado = 'pausada';
  else if (feed.activo === false) estado = 'inactiva';
  else if (feed.referencia) estado = 'portal_oficial';
  else if (est && est.ok === false) estado = (Number(est.fails) || 0) >= 12 ? 'pausa_automatica' : 'falla';
  else if (est && est.ok === true) estado = 'operativa';
  const prov = esGenerador(feed.url) ? hostDe(feed.url) : 'sitio propio';
  const circ = circuitos && circuitos.get && circuitos.get(hostDe(feed.url));
  return {
    id: feed.id, nombre: feed.name, estado,
    activa: feed.activo !== false, pausada_motivo: feed.pausada || '',
    proveedor: prov, circuito_abierto: !!(circ && circ.abierto), tipo_acceso: tipoAcceso(feed),
    fallos_consecutivos: est ? Number(est.fails) || 0 : 0,
    ultima_lectura_ok: est && est.lastOk ? new Date(est.lastOk).toISOString() : null,
    minutos_desde_lectura_ok: est ? minutosDesde(est.lastOk, ahora) : null,
    ultimo_intento: est && est.ts ? new Date(est.ts).toISOString() : null,
    via_ultima_lectura: est ? est.via || '' : '',
    categoria_error: principal.categoria, http: principal.http || '',
    causa_probable: estado === 'falla' || estado === 'pausa_automatica' ? cat.causa : '', solucion_recomendada: estado === 'pausa_automatica' ? `Pausa automática: el sitio no responde o bloquea al servidor desde hace muchos ciclos; se reintenta una vez al día y se reactiva sola. ${cat.solucion}` : estado === 'falla' ? cat.solucion : '',
    intentos,
    error_crudo: est && est.error ? String(est.error).slice(0, 1200) : '',
    url_principal: feed.url || '', urls_alternas: (feed.alt || []).slice(), respaldo_bing: !!feed.bing, respaldo_html: !!feed.html,
    notas_leidas: est ? est.leidas ?? '' : '', notas_guardadas: est ? est.count ?? '' : '',
    duplicadas: est ? est.duplicadas ?? '' : '', descartadas_antiguas: est ? est.antiguas ?? '' : '', filtradas: est ? est.filtradas ?? '' : '',
    info_ultimo_ciclo: est && est.info ? String(est.info) : '',
    exito_pct: ciclo && ciclo.ciclos ? Math.round(100 * (ciclo.ok || 0) / ciclo.ciclos) : '', ciclos_periodo: ciclo ? ciclo.ciclos ?? '' : '',
    soloAlertas: !!feed.soloAlertas, experimental: !!feed.experimental,
  };
}

// Causas raíz compartidas: varias fuentes del mismo proveedor que fallan por la misma razón
function causasRaiz(filas) {
  const fallan = filas.filter(f => f.estado === 'falla');
  const porProv = new Map();
  for (const f of fallan) {
    const k = f.proveedor + '|' + f.categoria_error;
    const g = porProv.get(k) || { proveedor: f.proveedor, categoria: f.categoria_error, fuentes: [] };
    g.fuentes.push(f.nombre);
    porProv.set(k, g);
  }
  return [...porProv.values()].filter(g => g.fuentes.length >= 2).sort((a, b) => b.fuentes.length - a.fuentes.length).map(g => {
    const info = CATEGORIAS[g.categoria] || CATEGORIAS.otro;
    const externo = g.proveedor !== 'sitio propio';
    return {
      proveedor: g.proveedor, categoria: g.categoria, cantidad: g.fuentes.length, fuentes: g.fuentes,
      diagnostico: externo
        ? `${g.fuentes.length} fuentes que dependen de ${g.proveedor} fallan por la misma causa (${g.categoria.replace(/_/g, ' ')}). ${info.causa} Esto apunta al proveedor, no a cada medio.`
        : `${g.fuentes.length} fuentes fallan por la misma causa (${g.categoria.replace(/_/g, ' ')}). ${info.causa}`,
      solucion: externo
        ? `Dejar de depender de ${g.proveedor}: usar el RSS o la web propia de cada medio (ya configurada como respaldo donde existe) o regenerar los feeds en el proveedor y reemplazar las URLs. Mientras tanto el sistema deja de insistir y lo sondea cada 2 horas.`
        : info.solucion,
    };
  });
}

function construirDiagnostico({ feeds = [], estados = new Map(), ciclos = [], circuitos = new Map(), version = '', ahora = Date.now() } = {}) {
  const get = id => (estados instanceof Map ? estados.get(id) : estados[id]);
  const porCiclo = {}; for (const c of ciclos || []) porCiclo[c.fuente_id] = c;
  const filas = feeds.map(f => filaFuente(f, get(f.id), porCiclo[f.id], circuitos, ahora));
  const conteo = {};
  for (const f of filas) conteo[f.estado] = (conteo[f.estado] || 0) + 1;
  const porCategoria = {};
  for (const f of filas.filter(x => x.estado === 'falla')) porCategoria[f.categoria_error] = (porCategoria[f.categoria_error] || 0) + 1;
  const ordenEstado = { falla: 0, pausa_automatica: 1, sin_datos: 2, operativa: 3, portal_oficial: 4, pausada: 5, inactiva: 6 };
  filas.sort((a, b) => (ordenEstado[a.estado] - ordenEstado[b.estado]) || a.nombre.localeCompare(b.nombre, 'es'));
  return {
    version_plataforma: version, generado_en: new Date(ahora).toISOString(), total: filas.length,
    resumen: { conteo, fallas_por_categoria: porCategoria, circuitos_abiertos: [...(circuitos instanceof Map ? circuitos : new Map())].filter(([, c]) => c.abierto).map(([h]) => h) },
    causas_raiz: causasRaiz(filas), fuentes: filas,
  };
}

const COLUMNAS_CSV = ['id', 'nombre', 'estado', 'activa', 'pausada_motivo', 'proveedor', 'tipo_acceso', 'fallos_consecutivos', 'ultima_lectura_ok', 'minutos_desde_lectura_ok', 'via_ultima_lectura', 'categoria_error', 'http', 'causa_probable', 'solucion_recomendada', 'intento_1', 'intento_2', 'intento_3', 'intento_4', 'intento_5', 'intento_6', 'intento_7', 'intento_8', 'url_principal', 'urls_alternas', 'respaldo_bing', 'respaldo_html', 'notas_leidas', 'notas_guardadas', 'duplicadas', 'descartadas_antiguas', 'filtradas', 'exito_pct', 'ciclos_periodo', 'info_ultimo_ciclo'];
const celda = v => { const s = v == null ? '' : String(v); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function aCsv(d) {
  const lineas = [COLUMNAS_CSV.join(',')];
  for (const f of d.fuentes) {
    const r = { ...f, urls_alternas: (f.urls_alternas || []).join(' ; '), respaldo_bing: f.respaldo_bing ? 'sí' : 'no', respaldo_html: f.respaldo_html ? 'sí' : 'no', activa: f.activa ? 'sí' : 'no' };
    f.intentos.slice(0, 8).forEach((i, k) => { r['intento_' + (k + 1)] = `${i.via}: ${i.texto}`.slice(0, 400); });
    lineas.push(COLUMNAS_CSV.map(c => celda(r[c])).join(','));
  }
  return '\ufeff' + lineas.join('\r\n');
}

function fechaEc(iso) { try { return new Date(iso).toLocaleString('es-EC', { timeZone: 'America/Guayaquil' }); } catch (e) { return iso; } }
function aTexto(d) {
  const L = [];
  L.push(`INFORME DE DIAGNÓSTICO DE FUENTES — EcuaNews ${d.version_plataforma || ''}`.trim());
  L.push(`Generado: ${fechaEc(d.generado_en)} (hora de Ecuador)`);
  L.push(`Fuentes configuradas: ${d.total} · ` + Object.entries(d.resumen.conteo).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · '));
  if (Object.keys(d.resumen.fallas_por_categoria).length) L.push('Fallas por tipo: ' + Object.entries(d.resumen.fallas_por_categoria).map(([k, v]) => `${k.replace(/_/g, ' ')} (${v})`).join(', '));
  if (d.resumen.circuitos_abiertos.length) L.push('Proveedores externos en pausa automática (circuito abierto): ' + d.resumen.circuitos_abiertos.join(', '));
  L.push('');
  if (d.causas_raiz.length) {
    L.push('══ CAUSAS RAÍZ COMPARTIDAS (resolver esto arregla varias fuentes a la vez) ══');
    d.causas_raiz.forEach((c, i) => { L.push(`${i + 1}. ${c.diagnostico}`); L.push(`   Fuentes: ${c.fuentes.join(', ')}`); L.push(`   Solución: ${c.solucion}`); L.push(''); });
  }
  const fallas = d.fuentes.filter(f => f.estado === 'falla');
  L.push(`══ FUENTES CON FALLA (${fallas.length}) ══`);
  if (!fallas.length) L.push('Ninguna.');
  for (const f of fallas) {
    L.push(`■ ${f.nombre}  [id: ${f.id}]`);
    L.push(`  Acceso: ${f.tipo_acceso.replace(/_/g, ' ')} · proveedor: ${f.proveedor} · ${f.fallos_consecutivos} fallos seguidos · última lectura buena: ${f.ultima_lectura_ok ? fechaEc(f.ultima_lectura_ok) : 'nunca desde el último reinicio'}`);
    L.push(`  Tipo de error: ${f.categoria_error.replace(/_/g, ' ')}${f.http ? ' (HTTP ' + f.http + ')' : ''}`);
    L.push(`  Causa probable: ${f.causa_probable}`);
    L.push(`  Qué hacer: ${f.solucion_recomendada}`);
    L.push(`  Respaldos configurados: bing ${f.respaldo_bing ? 'sí' : 'no'} · html ${f.respaldo_html ? 'sí' : 'no'} · alternos ${f.urls_alternas.length}`);
    f.intentos.forEach(i => L.push(`    - ${i.via}: ${i.texto}`));
    L.push(`  URL: ${f.url_principal}`);
    L.push('');
  }
  const auto = d.fuentes.filter(f => f.estado === 'pausa_automatica');
  L.push(`══ EN PAUSA AUTOMÁTICA (${auto.length}) — se reintentan una vez al día ══`);
  auto.forEach(f => L.push(`- ${f.nombre} [${f.id}] · ${f.categoria_error.replace(/_/g, ' ')}${f.http ? ' (HTTP ' + f.http + ')' : ''} · ${f.fallos_consecutivos} fallos seguidos · ${f.url_principal}`));
  L.push('');
  const pausadas = d.fuentes.filter(f => f.estado === 'pausada' || f.estado === 'inactiva');
  L.push(`══ FUENTES PAUSADAS O INACTIVAS (${pausadas.length}) ══`);
  pausadas.forEach(f => L.push(`- ${f.nombre} [${f.id}] (${f.estado}): ${f.pausada_motivo || 'desactivada en feeds.config.js'}`));
  L.push('');
  const ok = d.fuentes.filter(f => f.estado === 'operativa' || f.estado === 'portal_oficial');
  L.push(`══ FUENTES OPERATIVAS (${ok.length}) ══`);
  ok.forEach(f => L.push(`- ${f.nombre}${f.via_ultima_lectura ? ' · vía ' + f.via_ultima_lectura : ''}${f.info_ultimo_ciclo ? ' · ' + f.info_ultimo_ciclo : ''}`));
  return L.join('\r\n');
}

module.exports = { clasificarError, intentosDeError, categoriaPrincipal, filaFuente, causasRaiz, construirDiagnostico, aCsv, aTexto, CATEGORIAS, tipoAcceso };
