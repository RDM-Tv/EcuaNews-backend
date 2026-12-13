'use strict';
// ─── CLASIFICACIÓN DE EVENTOS (mapa, movilidad y servicios públicos) ──────────────────────────────────────────
// Reglas por palabras clave sobre el titular y el resumen (sin IA). Una noticia puede tener varios tipos.
// Todo se calcula sobre las noticias que EcuaNews ya recopila: no hay fuentes nuevas ni costos adicionales.
const { normalize } = require('./classifier');
const { provinciasDe, cantonesDe } = require('./geografia');

// tipo → [etiqueta, expresión sobre texto SIN tildes y en minúsculas]
const TIPOS = {
  accidente:      ['Accidentes de tránsito', /\b(accidente|choque|chocan|colision|volcamiento|volco|atropell|siniestro vial|siniestro de transito|embistio|se estrello|se despisto)\w*/],
  via_cerrada:    ['Vías cerradas', /\b(via cerrada|vias cerradas|cierre vial|cierran la via|cerrada la via|cierre de la via|cierre total|cierre parcial|paso restringido|paso cerrado|bloqueo de via|bloquean la via|desvio)\w*/],
  deslizamiento:  ['Deslizamientos y derrumbes', /\b(deslizamiento|deslave|derrumbe|hundimiento|socavon|caida de rocas|caida de tierra|movimiento de masa)\w*/],
  estado_vial:    ['Estado de carreteras', /\b(estado de las vias|estado de carreteras|vias habilitadas|via habilitada|via despejada|habilitan|rehabilitan|restablecen el paso|paso habilitado|tramo|carretera|autopista|pico y placa|restriccion vehicular|congestion|trafico pesado|trafico vehicular|colapso vial)\w*/],
  transporte:     ['Transporte público', /\b(transporte publico|bus|buses|metro de quito|trolebus|ecovia|metrovia|tranvia|terminal terrestre|cooperativa de transporte|paro de transportistas|paro de transporte|aeropuerto|vuelos|cancelan vuelos)\w*/],
  sismo:          ['Sismos y volcanes', /\b(sismo|temblor|terremoto|replica|tsunami|erupcion|volcan|ceniza|actividad sismica|actividad volcanica)\w*/],
  incendio:       ['Incendios', /\b(incendio|conato|quema|se incendia|llamas|bomberos combaten|incendio forestal|incendio estructural)\w*/],
  inundacion:     ['Inundaciones y lluvias', /\b(inundacion|inunda|desbordamiento|se desborda|creciente|crecida|anegad|temporal|aguacero|lluvias intensas|fuertes lluvias|oleaje|aguaje|marejada|alerta hidrologica)\w*/],
  obra:           ['Obras y proyectos', /\b(obra|obras|inauguran|inaugura|construccion|repavimentacion|asfaltado|mantenimiento vial|trabajos en la via|proyecto|puente|intercambiador|rehabilitacion)\w*/],
  alerta:         ['Alertas y emergencias', /\b(alerta (roja|naranja|amarilla)|alerta|emergencia|evacuacion|evacuan|estado de excepcion|toque de queda|simulacro|declaratoria)\w*/],
  corte_energia:  ['Cortes de energía', /\b(corte de energia|cortes de energia|corte de luz|cortes de luz|apagon|apagones|racionamiento electrico|suspension del servicio electrico|suspension de energia|sin energia electrica|sin luz|mantenimiento electrico|cnel|empresa electrica|eeq|cortes programados|cortes de electricidad)\w*/],
  suspension_agua:['Suspensión de agua', /\b(corte de agua|cortes de agua|suspension del servicio de agua|suspension de agua|sin agua|falta de agua|desabastecimiento de agua|agua potable|epmaps|emapa|etapa|tanqueros|sin servicio de agua|racionamiento de agua)\w*/],
  alerta_meteo:   ['Alertas meteorológicas', /\b(inamhi|alerta meteorologica|pronostico|lluvias|granizada|tormenta|vientos|sequia|ola de calor|radiacion uv|nivel de radiacion|oleaje|ceniza volcanica|friaje)\w*/],
  servicio:       ['Estado de servicios públicos', /\b(internet|telefonia|conectividad|caida del servicio|falla del servicio|servicio de recoleccion|recoleccion de basura|hospital|centro de salud|atencion suspendida|registro civil|iess atiende|sri atiende|cnt|netlife)\w*/],
  comunicado:     ['Comunicados de municipios y prefecturas', /\b(comunicado|municipio|alcaldia|prefectura|gad|concejo|ordenanza|se comunica|boletin)\w*/],
};
const ETIQUETA = Object.fromEntries(Object.entries(TIPOS).map(([k, [e]]) => [k, e]));
const normT = (titulo, resumen) => normalize(`${titulo || ''} ${String(resumen || '').slice(0, 300)}`);

function clasificarEvento(titulo, resumen) {
  const t = normT(titulo, resumen);
  return Object.entries(TIPOS).filter(([, [, re]]) => re.test(t)).map(([k]) => k);
}
// Tipos que se muestran en el mapa interactivo (acontecimientos que ocurren en un lugar)
const TIPOS_MAPA = ['accidente', 'sismo', 'incendio', 'inundacion', 'deslizamiento', 'via_cerrada', 'obra', 'alerta'];
// Movilidad
const TIPOS_MOVILIDAD = ['accidente', 'via_cerrada', 'deslizamiento', 'estado_vial', 'transporte'];
// Servicios públicos
const TIPOS_PUBLICOS = ['corte_energia', 'suspension_agua', 'alerta_meteo', 'servicio', 'comunicado'];

const INSTITUCIONAL = /alcald[ií]a|municip|prefectura|gad |inamhi|gesti[oó]n de riesgos|ecu ?911|\bsgr\b|ministerio|\.gob\.ec|cnel|empresa el[eé]ctrica|epmaps|iess|min\. /i;

// Ubicación de una noticia: provincias y cantones mencionados (si no menciona ninguno, queda sin ubicar)
function ubicar(n) {
  const t = normT(n.titulo, n.resumen);
  return { provincias: provinciasDe(t), cantones: cantonesDe(t) };
}

// Agrega eventos por provincia/cantón para el mapa
function resumirMapa(noticias, { tipo = '', maxUltimos = 6 } = {}) {
  const prov = new Map();
  let analizadas = 0, conEvento = 0, sinUbicar = 0;
  const totalPorTipo = {};
  for (const n of noticias || []) {
    analizadas++;
    const tipos = clasificarEvento(n.titulo, n.resumen).filter(x => TIPOS_MAPA.includes(x));
    if (!tipos.length) continue;
    if (tipo && !tipos.includes(tipo)) continue;
    conEvento++;
    tipos.forEach(x => { totalPorTipo[x] = (totalPorTipo[x] || 0) + 1; });
    const u = ubicar(n);
    if (!u.provincias.length) { sinUbicar++; continue; }
    for (const p of u.provincias) {
      const g = prov.get(p) || { nombre: p, total: 0, por_tipo: {}, cantones: new Map(), ultimos: [] };
      g.total++;
      tipos.forEach(x => { g.por_tipo[x] = (g.por_tipo[x] || 0) + 1; });
      for (const c of u.cantones.filter(c => c.provincia === p)) g.cantones.set(c.nombre, (g.cantones.get(c.nombre) || 0) + 1);
      g.ultimos.push({ id: n.id, titulo: n.titulo, url: n.url, medio: n.fuente_nombre, publicado_en: n.publicado_en, tipos, cantones: u.cantones.filter(c => c.provincia === p).map(c => c.nombre) });
      prov.set(p, g);
    }
  }
  const provincias = [...prov.values()].map(g => ({
    nombre: g.nombre, total: g.total, por_tipo: g.por_tipo,
    cantones: [...g.cantones].map(([nombre, total]) => ({ nombre, total })).sort((a, b) => b.total - a.total),
    ultimos: g.ultimos.sort((a, b) => new Date(b.publicado_en) - new Date(a.publicado_en)).slice(0, maxUltimos),
  })).sort((a, b) => b.total - a.total);
  return { provincias, analizadas, con_evento: conEvento, sin_ubicar: sinUbicar, total_por_tipo: totalPorTipo,
    tipos: TIPOS_MAPA.map(k => ({ id: k, etiqueta: ETIQUETA[k] })) };
}

// Filtra y etiqueta noticias de un grupo temático (movilidad / servicios públicos)
function seleccionarPorTipos(noticias, tiposValidos, { soloCategoria = null, institucional = false } = {}) {
  const out = [];
  for (const n of noticias || []) {
    let tipos = clasificarEvento(n.titulo, n.resumen).filter(x => tiposValidos.includes(x));
    if (soloCategoria && n.categoria === soloCategoria && !tipos.length) tipos = ['estado_vial'];
    if (institucional && INSTITUCIONAL.test(n.fuente_nombre || '') && !tipos.length && tiposValidos.includes('comunicado')) tipos = ['comunicado'];
    if (!tipos.length) continue;
    const u = ubicar(n);
    out.push({ ...n, tipos, provincias: u.provincias, cantones: u.cantones.map(c => c.nombre), institucional: INSTITUCIONAL.test(n.fuente_nombre || '') });
  }
  return out;
}
module.exports = { TIPOS, ETIQUETA, TIPOS_MAPA, TIPOS_MOVILIDAD, TIPOS_PUBLICOS, clasificarEvento, ubicar, resumirMapa, seleccionarPorTipos, INSTITUCIONAL };
