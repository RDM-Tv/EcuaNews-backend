'use strict';
// ─── HISTORIAS: una noticia = un hecho, con su cronología de actualizaciones ──────────────────────────────────
// Agrupa las publicaciones de distintos medios que hablan del MISMO hecho (similitud textual + cercanía en el tiempo) y,
// dentro de cada hecho, distingue qué publicación es la primera, cuáles AMPLÍAN (traen datos o cifras nuevas) y cuáles solo
// REPITEN lo ya publicado. Así el lector ve un hecho una sola vez, con su hora de primera publicación y de última actualización.
// No usa IA ni servicios externos, y nunca borra ni fusiona las notas originales.
const { normalizar } = require('./coberturas');

// Parecido entre dos publicaciones: proporción de palabras en común (Jaccard) y cuántas son
function parecido(a, b) {
  const A = tokensDe(a), B = tokensDe(b);
  if (!A.size || !B.size) return { score: 0, comunes: 0 };
  let comunes = 0; for (const w of A) if (B.has(w)) comunes++;
  return { score: comunes / (A.size + B.size - comunes), comunes };
}
const tokensDe = n => new Set(normalizar(`${n.titulo || ''} ${String(n.resumen || '').slice(0, 260)}`).slice(0, 40));
const cifrasDe = n => new Set((`${n.titulo || ''} ${String(n.resumen || '').slice(0, 260)}`.match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.')));
const ts = n => { const t = new Date(n.publicado_en || 0).getTime(); return Number.isFinite(t) ? t : 0; };

// ¿Esta publicación aporta algo nuevo respecto a lo ya publicado del hecho?
function aportaNuevo(n, previas, umbralNuevo = 0.28) {
  if (!previas.length) return true;
  const T = tokensDe(n);
  if (!T.size) return false;
  const conocidos = new Set(); const cifrasConocidas = new Set();
  for (const p of previas) { for (const w of tokensDe(p)) conocidos.add(w); for (const c of cifrasDe(p)) cifrasConocidas.add(c); }
  let nuevas = 0; for (const w of T) if (!conocidos.has(w)) nuevas++;
  const cifraNueva = [...cifrasDe(n)].some(c => !cifrasConocidas.has(c));
  return cifraNueva || nuevas / T.size >= umbralNuevo;
}

function agruparHistorias(noticias, { ventanaHoras = 48, umbral = 0.34, ahora = Date.now() } = {}) {
  const lista = [...(noticias || [])].filter(n => n && n.id && n.titulo).sort((a, b) => ts(a) - ts(b));
  const grupos = [];
  for (const n of lista) {
    const t = ts(n);
    let mejor = null, score = 0;
    for (const g of grupos) {
      if (Math.abs(t - g.ultimaTs) > ventanaHoras * 3600000) continue;
      // Se compara con la publicación más parecida del grupo. Una ampliación suele cambiar el titular pero conserva el núcleo del hecho
      // (palabras clave en común): se acepta un parecido algo menor si comparten al menos 3 palabras y ocurrieron cerca en el tiempo.
      let s = 0, cercana = false;
      for (const x of g.noticias.slice(-8)) {
        const p = parecido(n, x), cerca = Math.abs(t - ts(x)) <= 12 * 3600000;
        const efectivo = (p.comunes >= 3 && cerca && p.score >= 0.22) ? Math.max(p.score, umbral) : p.score;
        if (efectivo > s) { s = efectivo; cercana = cerca; }
      }
      const minimo = (n.categoria === g.categoria) ? umbral : umbral + 0.16;   // otra categoría: se exige más parecido
      if (s >= minimo && s > score) { score = s; mejor = g; }
    }
    if (mejor) { mejor.noticias.push(n); mejor.ultimaTs = Math.max(mejor.ultimaTs, t); }
    else grupos.push({ representante: n, categoria: n.categoria || 'general', noticias: [n], ultimaTs: t });
  }
  return grupos.map(g => construirHistoria(g, ahora)).sort((a, b) => new Date(b.ultima_actualizacion) - new Date(a.ultima_actualizacion));
}

function construirHistoria(g, ahora) {
  const orden = [...g.noticias].sort((a, b) => ts(a) - ts(b));
  const vistas = [];
  const cronologia = orden.map((n, i) => {
    const nuevo = aportaNuevo(n, vistas);
    vistas.push(n);
    return { id: n.id, en: n.publicado_en, medio: n.fuente_nombre || 'Medio', fuente_id: n.fuente_id, titulo: n.titulo, url: n.url, img_url: n.img_url || null,
      tipo: i === 0 ? 'primera' : nuevo ? 'ampliacion' : 'repeticion' };
  });
  const primera = orden[0], ultima = orden[orden.length - 1];
  const medios = new Set(orden.map(n => n.fuente_id || n.fuente_nombre));
  const ampliaciones = cronologia.filter(c => c.tipo === 'ampliacion');
  const edadUltMin = Math.max(0, (ahora - ts(ultima)) / 60000);
  const edadPrimMin = Math.max(0, (ahora - ts(primera)) / 60000);
  const ampliadaReciente = ampliaciones.some(c => (ahora - new Date(c.en).getTime()) <= 180 * 60000);
  let estado = 'estable';
  if (orden.length >= 3 && edadUltMin <= 60) estado = 'en_desarrollo';
  else if (ampliadaReciente) estado = 'ampliada';
  else if (orden.length === 1 && edadPrimMin <= 120) estado = 'nueva';
  // La publicación "mostrada" es la que más información trae: la ampliación más reciente, o la primera
  const portada = ampliaciones.length ? orden.find(n => n.id === ampliaciones[ampliaciones.length - 1].id) : primera;
  const imagen = (orden.find(n => n.img_url) || {}).img_url || null;
  return {
    id: 'h-' + String(primera.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60),
    titular: portada.titulo, resumen: String(portada.resumen || '').slice(0, 260), url: portada.url, medio: portada.fuente_nombre || 'Medio',
    categoria: g.categoria, ciudad: primera.ciudad || null, ciudad_label: primera.ciudad_label || null, img_url: imagen,
    primera_publicacion: primera.publicado_en, ultima_actualizacion: ultima.publicado_en,
    publicaciones: orden.length, medios: medios.size, ampliaciones: ampliaciones.length, repeticiones: cronologia.filter(c => c.tipo === 'repeticion').length,
    estado, cronologia,
  };
}

module.exports = { agruparHistorias, aportaNuevo, construirHistoria };
