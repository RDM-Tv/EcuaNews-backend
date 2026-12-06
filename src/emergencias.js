// ─── EMERGENCIAS: avisos de organismos oficiales (IG-EPN, INAMHI, SGR, INOCAR) ─────────────
// Antes solo se mostraban noticias de medios con palabras clave. Ahora las publicaciones de los
// organismos oficiales se evalúan aparte y se muestran cuando describen una emergencia real
// (y no un proyecto, un taller, un simulacro o un informe de rutina).

// Fuentes (ids de feeds.config.js) cuyas publicaciones se evalúan como posibles emergencias
const OFICIALES = ['igepn', 'igepn_sismos', 'igepn_mapa_sismos', 'igepn_ultimos', 'igepn_x', 'gestion_riesgos', 'alertas_ecuador', 'alertas_sgr',
  'inamhi', 'inamhi_alertas', 'inocar', 'inocar_tsunamis', 'inocar_eventos', 'tsunami_ptwc', 'ecu911', 'defensa', 'salud_msp'];
// Cuentas de alertas que NO son un organismo oficial: se evalúan igual, pero en pantalla se rotulan como "cuenta no oficial"
const CUENTAS_ALERTA = ['emergencias_ec'];

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ.,%\s]/g, ' ').replace(/\s+/g, ' ').trim();

// Publicaciones que mencionan el tema pero NO son una emergencia
const NEGATIVOS = /\b(proyecto|proyectos|estudio|estudios|carta|cartas de inundacion|capacitacion|capacitaciones|taller|talleres|convenio|simulacro|simulacros|curso|charla|seminario|webinar|licitacion|rendicion de cuentas|aniversario|inauguracion|concurso|manual|guia|plan de contingencia|plan de trabajo|convocatoria|boletin anual|informe anual|capacit\w*|socializ\w*)\b|\b(?:no tsunami threat|no hay amenaza|sin amenaza|no representa amenaza|no constituye amenaza|no destructive|no se espera)\b/;

// "Sin amenaza" también se busca en el cuerpo del aviso (el PTWC publica boletines que dicen que NO hay amenaza)
const SIN_AMENAZA = /\b(no tsunami threat|no hay amenaza de tsunami|sin amenaza de tsunami|no representa amenaza|no constituye amenaza|no destructive tsunami|no se espera tsunami)\b/;
const ROJO = /\b(alerta roja|alerta de tsunami|amenaza de tsunami|tsunami (?:en camino|confirmado)|erupcion (?:en curso|explosiva)|erupciona|evacuacion (?:inmediata|masiva|obligatoria)|terremoto|colapso|tsunami warning|tsunami advisory|tsunami threat|estado de calamidad|declaratoria de emergencia|desastre sin precedentes)\b/;
const NARANJA = /\b(alerta naranja|cambio de (?:nivel|alerta)|nivel de alerta (?:naranja|roja)|explosion(?:es)?|caida de ceniza|ceniza|lahar(?:es)?|enjambre sismico|incremento (?:de la |en la )?actividad|aumento (?:de la |en la )?actividad|flujo piroclastico|deslave|deslizamiento|inundacion|desbordamiento|lluvias? (?:intensas?|torrenciales?|fuertes?)|alerta hidrometeorologica|evacuacion|estado de excepcion|tsunami watch|alerta epidemiologica|emergencia sanitaria|alerta sanitaria|desastre|damnificad\w*|desaparecid\w*|socavon|incendio (?:forestal|estructural)|calamidad)\b/;
const AMARILLO = /\b(alerta amarilla|sismo|sismos|temblor|temblores|lluvias?|tormenta|granizo|oleaje|aguaje|informe especial|estado de alerta|emergencia|alerta|tsunami|tsunamis|brote|epidemia|incendio|incendiado|incendiada)\b/;

function magnitud(t) {
  const m = /\bmag(?:nitud)?\.?\s*[:=]?\s*(?:de\s*)?(\d(?:[.,]\d)?)/.exec(t) || /\b(?:m|mw|ml|mb)\s?(\d(?:[.,]\d)?)\b/.exec(t);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

// → { nivel: 0..3, motivo }   (3 rojo · 2 naranja · 1 amarillo · 0 no es emergencia)
function evaluar(titulo, resumen) {
  const t = norm(`${titulo} ${resumen || ''}`);
  const solo = norm(titulo);
  if (NEGATIVOS.test(solo) || SIN_AMENAZA.test(t)) return { nivel: 0, motivo: 'proyecto, taller, simulacro o informe de rutina' };
  const mag = magnitud(t);
  if (/\b(sismo|sismos|sismico|sismica|temblor|terremoto)\b/.test(t) && mag != null) {
    if (mag >= 5) return { nivel: 3, motivo: `sismo de magnitud ${mag}` };
    if (mag >= 4.5) return { nivel: 2, motivo: `sismo de magnitud ${mag}` };
    return { nivel: 1, motivo: `sismo de magnitud ${mag}` };
  }
  let m;
  if ((m = ROJO.exec(t))) return { nivel: 3, motivo: m[0] };
  if ((m = NARANJA.exec(t))) return { nivel: 2, motivo: m[0] };
  if ((m = AMARILLO.exec(t))) return { nivel: 1, motivo: m[0] };
  return { nivel: 0, motivo: 'sin indicios de emergencia' };
}

let cache = { t: 0, d: null };
async function avisosOficiales(horas = 72) {
  const { supabase } = require('./db');   // se carga al usarlo para poder probar evaluar() sin credenciales
  if (cache.d && Date.now() - cache.t < 120000) return cache.d;
  const desde = new Date(Date.now() - horas * 3600000).toISOString();
  const { data, error } = await supabase.from('noticias')
    .select('id,titulo,resumen,url,fuente_id,fuente_nombre,publicado_en,ciudad_label')
    .in('fuente_id', [...OFICIALES, ...CUENTAS_ALERTA]).gte('publicado_en', desde).order('publicado_en', { ascending: false }).limit(150);
  if (error) throw new Error(error.message);
  const items = (data || []).map(n => ({ ...n, ...evaluar(n.titulo, n.resumen), oficial: OFICIALES.includes(n.fuente_id) })).filter(n => n.nivel > 0);
  const analizadas = (data || []).length;
  cache = { t: Date.now(), d: { items, analizadas, horas } };
  return cache.d;
}

function registrarRutas(app) {
  app.get('/api/emergencias', async (req, res) => {
    try { res.set('Cache-Control', 'public, max-age=60').json({ ok: true, ...(await avisosOficiales()) }); }
    catch (e) { res.status(500).json({ ok: false, error: 'No se pudieron leer los avisos oficiales' }); }
  });
}

module.exports = { evaluar, avisosOficiales, registrarRutas, OFICIALES, CUENTAS_ALERTA, NEGATIVOS };
