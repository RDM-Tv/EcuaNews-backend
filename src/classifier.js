// ─── CLASIFICADOR AUTOMÁTICO DE NOTICIAS (v2) ───────────────────────────────
// Reglas principales:
//  • Las palabras se buscan COMPLETAS ("ia" ya no coincide dentro de "noticia", "gol" dentro de "golpe", etc.).
//  • Si la nota trata de algo fuera de Ecuador → categoría "internacional" y ciudad "internacional"
//    (nunca cae en Nacional ni en una ciudad).  Excepción: lo deportivo siempre va a Deportes.
//  • Nuevas categorías: internacional y educacion.
//  • Salud / Tecnología / Seguridad se separan con palabras "fuertes" y reglas de exclusión.
const { CITY_KEYWORDS } = require('./feeds.config');

function normalize(str) {
  return (str || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ.\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Busca la palabra/frase COMPLETA dentro del texto ya normalizado
const reCache = new Map();
function has(text, kw) {
  const k = normalize(kw);
  if (!k) return false;
  let re = reCache.get(k);
  if (!re) {
    re = new RegExp('(?:^|[^a-z0-9ñ])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:s|es)?(?=$|[^a-z0-9ñ])');
    reCache.set(k, re);
  }
  return re.test(text);
}
function count(text, list) { let n = 0; for (const k of list) if (has(text, k)) n++; return n; }
function any(text, list) { return list.some(k => has(text, k)); }

// ─── SEÑALES DE ECUADOR ─────────────────────────────────────────────────────
const ECU = [
  'ecuador', 'ecuatoriano', 'ecuatoriana', 'ecuatorianos', 'ecuatorianas', 'la tri', 'noboa', 'daniel noboa',
  'asamblea nacional', 'cne', 'iess', 'senescyt', 'senae', 'sri', 'ant', 'atm', 'consejo de la judicatura',
  'fiscalia general', 'corte constitucional', 'ministerio de gobierno', 'conaie', 'petroecuador', 'cnel',
  'registro civil', 'mies', 'msp', 'bce', 'superintendencia', 'defensoria del pueblo', 'policia nacional',
  'quito', 'guayaquil', 'cuenca', 'manta', 'portoviejo', 'ambato', 'loja', 'esmeraldas', 'machala', 'ibarra',
  'riobamba', 'santo domingo', 'pichincha', 'guayas', 'manabi', 'azuay', 'tungurahua', 'el oro', 'imbabura',
  'chimborazo', 'los rios', 'santa elena', 'galapagos', 'sucumbios', 'orellana', 'napo', 'pastaza', 'cotopaxi',
  'canar', 'carchi', 'zamora chinchipe', 'morona santiago', 'santo domingo de los tsachilas',
  'montecristi', 'jaramijo', 'salinas', 'samborondon', 'daule', 'quevedo', 'babahoyo', 'latacunga',
  'tulcan', 'puyo', 'azogues', 'guaranda', 'macas', 'nueva loja', 'ecuavisa', 'teleamazonas',
  'cancilleria', 'canciller', 'consulado', 'embajada', 'migrantes', 'banano', 'camaron', 'exportadores', 'tlc', 'acuerdo comercial',
];

// ─── SEÑALES DE FUERA DE ECUADOR ────────────────────────────────────────────
const EXT_PAISES = [
  'estados unidos', 'eeuu', 'ee uu', 'ee.uu.', 'casa blanca', 'washington', 'nueva york', 'california', 'texas',
  'florida', 'miami', 'pentagono', 'congreso de ee', 'senado de ee', 'canada', 'mexico', 'cuba', 'venezuela',
  'colombia', 'peru', 'bolivia', 'chile', 'argentina', 'uruguay', 'paraguay', 'brasil', 'panama', 'costa rica',
  'nicaragua', 'honduras', 'guatemala', 'el salvador', 'haiti', 'republica dominicana', 'puerto rico',
  'espana', 'madrid', 'barcelona espana', 'francia', 'paris', 'alemania', 'berlin', 'italia', 'roma', 'vaticano',
  'reino unido', 'londres', 'portugal', 'lisboa', 'paises bajos', 'holanda', 'belgica', 'bruselas', 'suiza',
  'suecia', 'noruega', 'dinamarca', 'finlandia', 'polonia', 'grecia', 'turquia', 'ucrania', 'kiev', 'kyiv', 'rusia',
  'moscu', 'bielorrusia', 'union europea', 'otan', 'china', 'pekin', 'beijing', 'taiwan', 'japon', 'tokio',
  'corea del sur', 'corea del norte', 'india', 'pakistan', 'afganistan', 'iran', 'iraq', 'irak', 'israel', 'gaza',
  'palestina', 'cisjordania', 'libano', 'siria', 'yemen', 'arabia saudita', 'qatar', 'emiratos', 'egipto',
  'sudan', 'etiopia', 'nigeria', 'sudafrica', 'australia', 'nueva zelanda', 'indonesia', 'filipinas', 'tailandia',
  'vietnam', 'myanmar', 'hamas', 'hezbola', 'hutíes', 'hutis', 'kremlin', 'bruselas', 'parlamento europeo',
];
const EXT_PERSONAS = [
  'trump', 'biden', 'kamala harris', 'obama', 'putin', 'zelenski', 'zelensky', 'macron', 'pedro sanchez', 'meloni',
  'scholz', 'merz', 'starmer', 'xi jinping', 'netanyahu', 'maduro', 'petro', 'milei', 'lula', 'bolsonaro',
  'sheinbaum', 'lopez obrador', 'boric', 'kast', 'bukele', 'daniel ortega', 'diaz canel', 'maria corina machado', 'kim jong', 'nasa', 'cabo canaveral',
  'erdogan', 'modi', 'papa leon', 'papa francisco', 'musk', 'zuckerberg', 'ayatola', 'jamenei',
];
const EXT = [...EXT_PAISES, ...EXT_PERSONAS];
const INT_FRASES = ['a nivel mundial', 'internacional', 'guerra en', 'cumbre de', 'onu', 'consejo de seguridad'];

// ─── CATEGORÍAS ─────────────────────────────────────────────────────────────
// fuertes: bastan por sí solas (peso 3).  normales: peso 1.
const CAT = {
  deportes: {
    fuertes: ['futbol', 'liga pro', 'ligapro', 'copa libertadores', 'copa sudamericana', 'champions league', 'eliminatorias',
      'barcelona sc', 'emelec', 'liga de quito', 'ldu', 'deportivo quito', 'independiente del valle', 'aucas', 'delfin sc',
      'tecnico universitario', 'orense', 'mushuc runa', 'libertad fc', 'deportivo cuenca', 'macara', 'olmedo',
      'seleccion ecuatoriana', 'la tri', 'mundial', 'mundial 2026', 'fifa', 'conmebol', 'laliga', 'premier league',
      'serie a', 'bundesliga', 'real madrid', 'fc barcelona', 'atletico de madrid', 'manchester', 'liverpool', 'messi',
      'cristiano ronaldo', 'mbappe', 'haaland', 'nba', 'nfl', 'mlb', 'formula 1', 'f1', 'ufc', 'tenis', 'wimbledon',
      'roland garros', 'juegos olimpicos', 'olimpiadas', 'panamericanos', 'atletismo', 'natacion', 'ciclismo',
      'giro de italia', 'tour de francia', 'vuelta a espana', 'boxeo', 'baloncesto', 'basquet', 'voleibol', 'golf',
      'campeonato', 'torneo', 'gol', 'goles', 'delantero', 'arquero', 'entrenador', 'dt', 'tabla de posiciones',
      'clasico', 'hincha', 'hinchas', 'estadio', 'copa del mundo'],
    normales: ['partido', 'liga', 'copa', 'seleccion', 'jornada', 'deporte', 'deportes', 'deportivo', 'atleta', 'medalla', 'fichaje', 'tecnico', 'club'],
  },
  educacion: {
    fuertes: ['universidad', 'universidades', 'universitario', 'universitaria', 'colegio', 'colegios', 'escuela', 'escuelas',
      'unidad educativa', 'unidades educativas', 'estudiantes', 'estudiante', 'alumnos', 'docente', 'docentes', 'maestros',
      'maestras', 'profesores', 'rector', 'rectora', 'matricula', 'matriculas', 'beca', 'becas', 'ministerio de educacion',
      'senescyt', 'ser bachiller', 'examen de ingreso', 'ingreso a la universidad', 'bachillerato', 'bachiller', 'educacion',
      'educativo', 'educativa', 'educativos', 'aulas', 'clases', 'ano lectivo', 'anio lectivo', 'periodo lectivo',
      'sierra y amazonia', 'costa y galapagos', 'ciclo escolar', 'calendario escolar', 'utiles escolares',
      'acceso a la educacion superior', 'posgrado', 'maestria', 'doctorado', 'graduacion', 'titulo universitario',
      'espol', 'escuela politecnica', 'puce', 'usfq', 'universidad central', 'utpl', 'ucuenca', 'uleam', 'universidad tecnica', 'espe', 'uees'],
    normales: ['escolar', 'academico', 'academica', 'academicos', 'aprendizaje', 'pedagogico', 'curriculo', 'tesis', 'investigacion cientifica', 'campus', 'facultad'],
  },
  salud: {
    fuertes: ['salud', 'hospital', 'hospitales', 'medico', 'medicos', 'medica', 'medicina', 'vacuna', 'vacunas', 'vacunacion',
      'enfermedad', 'enfermedades', 'dengue', 'covid', 'covid-19', 'coronavirus', 'iess salud', 'ministerio de salud',
      'epidemia', 'pandemia', 'paciente', 'pacientes', 'medicamento', 'medicamentos', 'clinica', 'brote', 'contagio',
      'msp', 'gripe', 'influenza', 'zika', 'chikungunya', 'sarampion', 'tuberculosis', 'vih', 'sida', 'cancer', 'diabetes',
      'hipertension', 'cardiaco', 'cardiaca', 'infarto', 'cirugia', 'cirujano', 'trasplante', 'oncologico', 'tratamiento medico',
      'sintomas', 'diagnostico', 'terapia', 'salud mental', 'depresion', 'ansiedad', 'nutricion', 'desnutricion', 'obesidad',
      'embarazo de riesgo', 'pediatria', 'neonatal', 'urgencias medicas', 'centro de salud', 'dispensario',
      'leptospirosis', 'sarna', 'escabiosis', 'paludismo', 'malaria', 'fiebre amarilla', 'oms', 'epidemiologia',
      'emergencia sanitaria', 'alerta sanitaria', 'salud publica', 'arsenico', 'intoxicacion alimentaria'],
    normales: ['virus', 'maternidad', 'iess', 'enfermo', 'enferma', 'medico legal', 'sanitario', 'sanitaria', 'bienestar', 'ambulancia', 'quirofano', 'dosis'],
  },
  tecnologia: {
    fuertes: ['inteligencia artificial', 'ia generativa', 'chatgpt', 'openai', 'copilot', 'deepseek', 'robot',
      'robots', 'robotica', 'humanoide', 'computadora', 'computadoras', 'laptop', 'ordenador', 'procesador', 'chip', 'chips',
      'semiconductores', 'celular', 'celulares', 'smartphone', 'iphone', 'android', 'samsung', 'xiaomi', 'huawei', 'apple',
      'google', 'microsoft', 'tiktok', 'whatsapp', 'instagram', 'facebook', 'youtube', 'x twitter', 'software', 'hardware',
      'aplicacion', 'aplicaciones', 'app movil', 'startup', 'startups', 'ciberseguridad', 'ciberataque', 'ciberataques',
      'hackeo', 'hackers', 'hacker', 'malware', 'ransomware', 'phishing', 'ciberdelito', 'tecnologia', 'tecnologico',
      'tecnologica', 'innovacion tecnologica', 'internet', 'wifi', '5g', '6g', 'fibra optica', 'telecomunicaciones',
      'nube', 'cloud', 'algoritmo', 'datos personales', 'privacidad digital', 'videojuego', 'videojuegos', 'gamer',
      'consola', 'playstation', 'xbox', 'nintendo', 'drones', 'dron', 'realidad virtual', 'realidad aumentada', 'metaverso',
      'criptomoneda', 'criptomonedas', 'bitcoin', 'blockchain', 'nvidia', 'tesla', 'starlink', 'spacex', 'satelite'],
    normales: ['digital', 'online', 'ia', 'app', 'plataforma', 'redes sociales', 'dispositivo', 'gadget', 'ciber'],
  },
  seguridad: {
    fuertes: ['policia', 'policial', 'detenido', 'detenidos', 'detenida', 'aprehendido', 'aprehendidos', 'robo', 'robos', 'asalto',
      'crimen', 'crimenes', 'sicario', 'sicarios', 'sicariato', 'asesinato', 'asesinado', 'asesinados', 'explosivo', 'explosivos',
      'secuestro', 'secuestrado', 'banda', 'bandas', 'narco', 'narcotrafico', 'narcotraficante', 'droga', 'drogas',
      'disparo', 'disparos', 'balacera', 'extorsion', 'extorsiones', 'violencia', 'preso', 'presos', 'carcel', 'carceles',
      'capturado', 'capturados', 'operativo', 'delito', 'delitos', 'homicidio', 'femicidio', 'terrorismo', 'ffaa',
      'fuerzas armadas', 'detonacion', 'bomba', 'ajuste de cuentas', 'cuerpo hallado', 'cadaver', 'acribillado', 'panfleto',
      'crimen organizado', 'fiscalia', 'allanamiento', 'masacre', 'amenaza', 'amenazas', 'prision', 'sentencia',
      'condenado', 'flagrancia', 'ecu 911', 'seguridad ciudadana', 'inseguridad', 'toque de queda', 'estado de excepcion',
      'detienen', 'detiene', 'detuvieron', 'aprehenden', 'capturan', 'capturaron', 'roban', 'robaron', 'robaba', 'asaltan', 'asaltaron',
      'asesinan', 'asesinaron', 'matan', 'mataron', 'balean', 'baleado', 'secuestran', 'extorsionan', 'dispararon', 'incautan', 'incautaron',
      'decomisan', 'conflicto armado interno', 'los lobos', 'los choneros', 'tren de aragua'],
    normales: ['herido', 'muerto', 'fallecido', 'fallecidos', 'alerta', 'emergencia', 'investigacion', 'denuncia', 'seguridad', 'arma', 'armas', 'militar', 'militares'],
  },
  politica: {
    fuertes: ['gobierno', 'presidente', 'presidenta', 'asamblea', 'asambleista', 'ministerio', 'decreto', 'elecciones', 'electoral',
      'partido politico', 'movimiento politico', 'alcalde', 'alcaldesa', 'prefecto', 'prefecta', 'noboa', 'candidato', 'candidata',
      'votacion', 'politica', 'politico', 'politicos', 'congreso', 'constitucion', 'reforma', 'gabinete', 'ministro', 'ministra',
      'consulta popular', 'referendum', 'cne', 'corte constitucional', 'concejo municipal', 'concejal', 'ordenanza', 'juicio politico',
      'fiscalizacion', 'oposicion', 'oficialismo', 'revolucion ciudadana', 'adn', 'correismo', 'conaie', 'veeduria', 'senado', 'diputado'],
    normales: ['ley', 'leyes', 'municipio', 'partido', 'sesion', 'campana', 'gobernador', 'gobernacion', 'legislativo', 'bancada', 'ejecutivo'],
  },
  economia: {
    fuertes: ['economia', 'inflacion', 'dolar', 'petroleo', 'exportacion', 'exportaciones', 'importacion', 'importaciones', 'banco',
      'bancos', 'inversion', 'inversiones', 'presupuesto', 'deuda', 'impuesto', 'impuestos', 'iva', 'sueldo', 'salario', 'sbu',
      'mercado', 'comercio', 'petroecuador', 'industria', 'produccion', 'finanzas', 'pib', 'empleo', 'desempleo', 'bce',
      'banco central', 'fmi', 'gasolina', 'diesel', 'combustible', 'combustibles', 'tarifa', 'tarifas', 'subsidio', 'bono',
      'canasta basica', 'riesgo pais', 'bolsa de valores', 'camaras de comercio', 'banano', 'camaron', 'cacao', 'cierre de empresas',
      'precios', 'costo de vida', 'creditos', 'prestamo', 'prestamos', 'biess', 'cooperativas', 'superintendencia de bancos', 'remesas'],
    normales: ['empresa', 'empresas', 'precio', 'negocio', 'negocios', 'turismo', 'consumo', 'comerciantes', 'productores', 'agricultores', 'costo'],
  },
  transito: {
    fuertes: ['transito', 'trafico', 'accidente de transito', 'accidentes de transito', 'vial', 'carretera', 'autopista', 'cierre vial',
      'cierres viales', 'desvio', 'congestionamiento', 'atm', 'choque', 'choques', 'volcamiento', 'colapso vial', 'siniestro vial',
      'siniestros viales', 'peaton atropellado', 'atropellado', 'transporte publico', 'deslizamiento', 'agente de transito',
      'pico y placa', 'matriculacion vehicular', 'licencia de conducir', 'puentes', 'paso lateral', 'metro de quito', 'metrovia',
      'ecovia', 'trole', 'autobus', 'buses', 'conductor', 'conductores', 'vehiculo', 'vehiculos', 'bloqueo de vias', 'via cerrada', 'vias cerradas'],
    normales: ['accidente', 'via', 'vias', 'bus', 'transporte', 'bloqueo', 'moto', 'motocicleta', 'carro', 'camion'],
  },
  farandula: {
    fuertes: ['farandula', 'famoso', 'famosa', 'famosos', 'celebridad', 'celebridades', 'chisme', 'escandalo', 'novela', 'telenovela',
      'serie de netflix', 'pelicula', 'cine', 'estreno', 'actor', 'actriz', 'cantante', 'cantantes', 'artista', 'artistas', 'show',
      'espectaculo', 'romance', 'boda', 'divorcio', 'red carpet', 'alfombra roja', 'reality', 'ruptura', 'influencer', 'influenciadora',
      'youtuber', 'tiktoker', 'concierto', 'gira', 'album', 'cancion', 'videoclip', 'festival de musica', 'oscar', 'grammy', 'latin grammy',
      'shakira', 'taylor swift', 'bad bunny', 'karol g', 'maluma', 'beyonce', 'rihanna', 'miss universo', 'reina de belleza', 'virales', 'viral',
      'polemica en redes', 'se hizo viral', 'video viral', 'modelo', 'presentadora', 'presentador'],
    normales: ['pareja', 'embarazo', 'bebe', 'musica', 'musical', 'tendencia', 'redes'],
  },
};

// ¿Es deporte de verdad? (para que no se cuele "partido político", "liga" de otra cosa, etc.)
function puntaje(text, def) {
  let s = 0;
  const hit = new Set();
  const sumar = (list, peso) => {
    for (const k of list) {
      if (!has(text, k)) continue;
      const kn = normalize(k);
      // "banco" y "bancos" cuentan una sola vez
      if ((kn.endsWith('s') && hit.has(kn.slice(0, -1))) || (kn.endsWith('es') && hit.has(kn.slice(0, -2)))) continue;
      if (hit.has(kn + 's') || hit.has(kn + 'es')) { /* ya contado como plural */ continue; }
      hit.add(kn); s += peso;
    }
  };
  sumar(def.fuertes, 3);
  sumar(def.normales, 1);
  return s;
}

function juntar(titulo, resumen) { return { t: normalize(titulo), r: normalize(resumen) }; }

function evaluarEcuador({ t, r }) {
  const tit = count(t, ECU), res = count(r, ECU);
  return { tit, res };
}
function evaluarExterior({ t, r }) {
  const tit = count(t, EXT) + (any(t, INT_FRASES) ? 1 : 0);
  const res = count(r, EXT);
  return { tit, res };
}

// ¿La nota trata de algo ajeno a Ecuador?
function esInternacional(titulo = '', resumen = '') {
  const x = juntar(titulo, resumen);
  const ecu = evaluarEcuador(x), ext = evaluarExterior(x);
  if (ecu.tit > 0) return false;                      // el titular menciona algo ecuatoriano → es del país
  if (ext.tit > 0 && ecu.res === 0) return true;      // extranjero en el titular y nada de Ecuador
  if (ext.tit > 0 && ecu.res <= 1 && ext.tit + ext.res >= 2) return true;  // casi todo es del exterior
  if (ext.tit === 0 && ext.res >= 3 && ecu.res === 0) return true;          // el cuerpo habla solo del exterior
  return false;
}

/**
 * Categoría.  Devuelve: seguridad | politica | economia | transito | salud | deportes | tecnologia |
 * farandula | educacion | internacional | general
 */
function detectCategory(titulo = '', resumen = '') {
  const x = juntar(titulo, resumen);
  const sc = {};
  for (const [cat, def] of Object.entries(CAT)) {
    sc[cat] = puntaje(x.t, def) * 4 + puntaje(x.r, def);   // el titular pesa 4 veces más que el resumen
  }

  // ── Reglas de exclusión para evitar mezclas ──
  // Tecnología: no meter seguridad ciudadana ni policial (ciberseguridad sí es tecnología)
  const ciber = any(x.t + ' ' + x.r, ['ciberseguridad', 'ciberataque', 'hackeo', 'hackers', 'malware', 'ransomware', 'phishing', 'ciberdelito']);
  const duroTec = any(x.t, ['inteligencia artificial', 'chatgpt', 'robot', 'software', 'ia', 'aplicacion', 'tecnologia', 'chip', 'ciberseguridad', 'ciberataque', 'hackeo']);
  // Un celular, una laptop o una app citados dentro de un hecho policial NO es tecnología
  if (sc.seguridad >= 8 && !ciber && !duroTec) sc.tecnologia = 0;
  if (sc.tecnologia > 0 && sc.seguridad > 0 && !ciber && !duroTec) sc.tecnologia = 0;
  // Hackeos/ciberataques contra bancos o empresas son tecnología, no economía ni seguridad ciudadana
  if (ciber) { sc.tecnologia += 8; sc.seguridad = Math.min(sc.seguridad, 3); sc.economia = Math.min(sc.economia, 3); }

  // Salud: solo temas médicos reales; farándula, accidentes y caídas virales no
  const SALUD_NUCLEO = CAT.salud.fuertes.filter(k => !['hospital', 'hospitales', 'clinica', 'medico', 'medicos', 'medica', 'paciente', 'pacientes', 'urgencias medicas', 'salud'].includes(k));
  const saludFuerte = any(x.t, SALUD_NUCLEO) || has(x.t, 'salud');
  const hospitalDePaso = (has(x.t, 'hospital') || has(x.t, 'clinica') || has(x.t, 'medico') || has(x.t, 'paciente')) && !saludFuerte;
  if (hospitalDePaso) sc.salud = Math.max(0, sc.salud - 8);
  if (sc.farandula >= 6 && !saludFuerte) sc.salud = 0;                     // cantante/famoso + hospital → farándula
  if (any(x.t, ['caida', 'cayo', 'se cae', 'tropiezo', 'resbalo', 'viral']) && !saludFuerte) sc.salud = 0;
  if ((sc.transito >= 8 || sc.seguridad >= 8) && !saludFuerte) sc.salud = Math.min(sc.salud, 2);
  // "oleaje/aguaje" ya no es salud (se quitó); "emergencia" suelta tampoco

  // Educación: "clases" / "estudiante" en un hecho policial no es educación académica
  if (sc.educacion > 0 && sc.seguridad >= 8 && !any(x.t, ['ministerio de educacion', 'beca', 'becas', 'matricula', 'matriculas', 'universidad', 'docentes', 'ano lectivo'])) sc.educacion = Math.min(sc.educacion, 3);

  // Deportes: exigir señal clara (evita "partido político", "liga" suelta)
  const deporteFuerte = any(x.t, CAT.deportes.fuertes) || count(x.r, CAT.deportes.fuertes) >= 2;
  if (!deporteFuerte) sc.deportes = Math.min(sc.deportes, 2);
  if (any(x.t, ['partido politico', 'partidos politicos', 'movimiento politico']) && !any(x.t, ['futbol', 'gol', 'goles', 'liga pro'])) sc.deportes = 0;

  // Mejor categoría temática
  let best = null, bestScore = 0;
  const orden = ['deportes', 'educacion', 'salud', 'tecnologia', 'seguridad', 'transito', 'economia', 'politica', 'farandula'];
  for (const cat of orden) {
    if (sc[cat] > bestScore) { bestScore = sc[cat]; best = cat; }
  }
  const minimo = 4;  // al menos una palabra del titular (fuerte) o varias del resumen

  // 1) Todo lo deportivo va a Deportes (aunque sea del exterior)
  if (best === 'deportes' && bestScore >= minimo) return 'deportes';

  // 2) Lo ajeno a Ecuador va a Internacional
  if (esInternacional(titulo, resumen)) return 'internacional';

  if (best && bestScore >= minimo) return best;
  return 'general';
}

// Palabras de ciudad que también son palabras comunes o lugares de otros países:
// solo cuentan si la nota ya menciona claramente a Ecuador.
const CIUDAD_AMBIGUA = new Set([
  'kennedy', 'sua', 'playas', 'mocha', 'quero', 'colta', 'zamora', 'pasaje', 'banos', 'giron', 'milagro', 'sauces',
  'el oro', 'san lorenzo', 'la tola', 'sucre manabi', 'bolivar manabi', 'durán', 'duran', 'guano chimborazo', 'paute',
  'catamayo', 'patate', 'chambo', 'pinas', 'macara', 'salinas', 'asamblea nacional', 'carondelet', 'mitad del mundo',
]);

/**
 * Ciudad.  Las noticias del exterior devuelven 'internacional' (nunca nacional ni una ciudad).
 */
function detectCity(titulo = '', resumen = '', ciudadBase = null) {
  if (esInternacional(titulo, resumen)) return 'internacional';
  // Lo deportivo del exterior tampoco debe pegarse a una ciudad ecuatoriana
  const x = juntar(titulo, resumen);
  const ecuAlgo = evaluarEcuador(x);
  const hayEcuador = ecuAlgo.tit + ecuAlgo.res > 0;

  let bestCity = null, bestScore = 0;
  for (const [city, keywords] of Object.entries(CITY_KEYWORDS)) {
    if (city === 'nacional' || !keywords.length) continue;
    let score = 0;
    for (const kw of keywords) {
      const k = normalize(kw);
      if (CIUDAD_AMBIGUA.has(k) && !hayEcuador) continue;
      if (has(x.t, k)) score += 5;
      else if (has(x.r, k)) score += 1;
    }
    if (score > bestScore) { bestScore = score; bestCity = city; }
  }
  if (bestCity) return bestCity;

  // Sin ciudad en el texto: la ciudad base del medio SOLO si la nota es claramente local/ecuatoriana
  // (un medio de Manta que publica una nota del mundo ya salió arriba como internacional)
  if (ciudadBase && hayEcuador) return ciudadBase;
  if (ciudadBase && !hayEcuador && !any(x.t, EXT)) return ciudadBase;
  return 'nacional';
}

const CITY_LABELS = {
  quito: 'Quito', guayaquil: 'Guayaquil', manta: 'Manta', portoviejo: 'Portoviejo / Manabí', cuenca: 'Cuenca',
  ambato: 'Ambato', loja: 'Loja', esmeraldas: 'Esmeraldas', 'santo domingo': 'Sto. Domingo', machala: 'Machala',
  ibarra: 'Ibarra', riobamba: 'Riobamba', nacional: 'Nacional', internacional: 'Internacional',
};
function cityLabel(cityKey) { return CITY_LABELS[cityKey] || 'Nacional'; }

module.exports = { detectCity, detectCategory, cityLabel, esInternacional, normalize, has };
