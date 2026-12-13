// Señales de contraste para un grupo de coberturas. Sin IA y sin afirmar veracidad:
// solo describe qué publicaron los medios monitoreados, cuándo, y dónde hay cifras distintas.
const { normalizar } = require('./coberturas');

const OFICIAL = /presidencia|ministerio|gobierno|municipio|prefectura|gad |ecu ?911|ig-?epn|inamhi|inocar|sgr|polic[ií]a|fiscal[ií]a|consejo|asamblea|bce|inec/i;
const UNIDADES = /^(heridos?|muertos?|fallecidos?|personas|detenidos?|v[ií]ctimas|desaparecidos?|casas|viviendas|familias|d[oó]lares|millones|puntos|grados|magnitud|barriles|kil[oó]metros|km|escuelas|colegios|casos|asesinatos|cad[aá]veres|evacuados|afectados|damnificados|migrantes|reos|presos)/;

function numerosConUnidad(texto) {
  const out = [];
  const t = String(texto || '').toLowerCase();
  const re = /(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?|\d+)\s+([a-záéíóúñ]+)/g;
  let m;
  while ((m = re.exec(t))) {
    const unidad = normalizar(m[2]).join('');
    if (!UNIDADES.test(unidad)) continue;
    const valor = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(valor)) out.push({ unidad: unidad.replace(/s$/, ''), valor });
  }
  return out;
}

// Cifras distintas para la misma unidad entre medios distintos → posible discrepancia (o evolución del hecho).
function discrepancias(items) {
  const por = new Map();
  for (const n of items) {
    for (const { unidad, valor } of numerosConUnidad(`${n.titulo} ${String(n.resumen || '').slice(0, 220)}`)) {
      if (!por.has(unidad)) por.set(unidad, new Map());
      const mm = por.get(unidad);
      if (!mm.has(valor)) mm.set(valor, new Set());
      mm.get(valor).add(n.fuente_nombre || 'Medio');
    }
  }
  const res = [];
  for (const [unidad, vals] of por) {
    if (vals.size < 2) continue;
    res.push({ unidad, cifras: [...vals].map(([valor, medios]) => ({ valor, medios: [...medios] })).sort((a, b) => a.valor - b.valor) });
  }
  return res.slice(0, 4);
}

function coincidencias(items) {
  const conteo = new Map();
  for (const n of items) for (const w of new Set(normalizar(n.titulo))) conteo.set(w, (conteo.get(w) || 0) + 1);
  const minimo = Math.max(2, Math.ceil(items.length * 0.5));
  return [...conteo].filter(([, c]) => c >= minimo).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
}

// ── Señales editoriales (v4.5): correcciones, información no confirmada y fuente original probable ──
const RE_CORRIGE = /\b(se corrige|correcci[oó]n|rectific\w*|fe de erratas|aclaraci[oó]n|se aclara|desmiente|desmintieron)\b/i;
const RE_ACTUALIZA = /\b(actualizaci[oó]n|se actualiza|actualiza la cifra|nueva cifra|cifra actualizada|eleva(n)? a|sube(n)? a|asciende(n)? a|aumenta(n)? a|ya son|suman)\b/i;
const RE_CONDICIONAL = /\b(no confirmad\w*|sin confirmar|por confirmar|a[uú]n no se confirma|no se ha confirmado|presunt\w*|supuest\w*|seg[uú]n fuentes|trascendi[oó]|se investiga|en investigaci[oó]n|se desconoce|al parecer|habr[ií]an?|ser[ií]an?)\b/i;
const texto = n => `${n.titulo || ''} ${String(n.resumen || '').slice(0, 260)}`;

function senalesEditoriales(items = []) {
  const cron = [...items].sort((a, b) => new Date(a.publicado_en) - new Date(b.publicado_en));
  const ref = n => ({ medio: n.fuente_nombre || 'Medio', en: n.publicado_en, titulo: n.titulo, url: n.url });
  const correcciones = cron.filter(n => RE_CORRIGE.test(texto(n))).map(n => ({ ...ref(n), tipo: 'correccion' }))
    .concat(cron.filter(n => !RE_CORRIGE.test(texto(n)) && RE_ACTUALIZA.test(texto(n))).map(n => ({ ...ref(n), tipo: 'actualizacion' })))
    .sort((a, b) => new Date(a.en) - new Date(b.en));
  const noConfirmado = cron.filter(n => RE_CONDICIONAL.test(texto(n))).map(ref);
  const oficiales = cron.filter(n => OFICIAL.test(n.fuente_nombre || ''));
  const original = oficiales[0] || cron[0] || null;
  const estado_confirmacion = oficiales.length ? 'fuente_institucional_publico' : noConfirmado.length ? 'lenguaje_condicional' : 'sin_fuente_institucional';
  return {
    correcciones, no_confirmado: noConfirmado, estado_confirmacion,
    fuente_original_probable: original ? { ...ref(original), criterio: oficiales[0] ? 'primera publicación institucional' : 'primera publicación detectada' } : null,
  };
}

function verificarGrupo(g, ahora = Date.now()) {
  const items = g.comparacion || [];
  const cron = [...items].sort((a, b) => new Date(a.publicado_en) - new Date(b.publicado_en));
  const primero = cron[0] || null;
  const oficiales = [...new Set(items.filter(n => OFICIAL.test(n.fuente_nombre || '')).map(n => n.fuente_nombre))];
  const ultimaEdad = (ahora - new Date(g.ultima_actualizacion).getTime()) / 3600000;
  const estado = g.cantidad_medios < 2 ? 'un_solo_medio' : ultimaEdad <= 3 && g.cantidad_publicaciones >= 3 ? 'en_desarrollo' : g.cantidad_medios >= 3 ? 'varios_medios' : 'dos_medios';
  const disc = discrepancias(items);
  const titulares = new Set(items.map(n => normalizar(n.titulo).join(' '))).size;
  return {
    estado,
    primera_publicacion: primero ? { medio: primero.fuente_nombre, en: primero.publicado_en, url: primero.url } : null,
    fuentes_oficiales: oficiales,
    coincidencias: coincidencias(items),
    discrepancias: disc,
    titulares_distintos: titulares,
    linea_tiempo: cron.map(n => ({ medio: n.fuente_nombre, en: n.publicado_en, titulo: n.titulo, url: n.url })),
    ...senalesEditoriales(items),
    aviso: 'Describe lo publicado por los medios que EcuaNews monitorea. La primera publicación detectada no es necesariamente la fuente original, y varias notas parecidas no prueban que el hecho sea cierto.',
  };
}

module.exports = { verificarGrupo, senalesEditoriales, numerosConUnidad, discrepancias, coincidencias };
