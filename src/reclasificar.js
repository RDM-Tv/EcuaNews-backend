// ─── RECLASIFICACIÓN DE NOTICIAS YA GUARDADAS ────────────────────────────────
// Vuelve a pasar las noticias de los últimos días por el clasificador nuevo y corrige solo las que cambian
// (internacionales mezcladas en ciudades/Nacional, categorías mal puestas, etc.).
// Se ejecuta sola al arrancar el servidor y también con:  /api/admin/reclasificar?token=TU_ADMIN_TOKEN
const { FEEDS } = require('./feeds.config');
const { YOUTUBE_CHANNELS } = require('./youtube');
const { detectCity, detectCategory, cityLabel } = require('./classifier');

const { supabase } = require('./db');

function ciudadBaseDe(fuenteId) {
  const f = FEEDS.find(x => x.id === fuenteId);
  if (f) return f.ciudad_base || null;
  const y = YOUTUBE_CHANNELS.find(c => `youtube_${c.name.toLowerCase().replace(/\s+/g, '_')}` === fuenteId);
  return y ? (y.ciudad_base || null) : null;
}

let corriendo = false;
async function reclasificarTodo() {
  if (corriendo) return { ok: false, error: 'ya hay una reclasificación en curso' };
  corriendo = true;
  const t0 = Date.now();
  try {
    const desde = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
    const cambios = new Map();     // "ciudad|categoria" -> [ids]
    const resumen = { revisadas: 0, cambiadas: 0, a_internacional: 0, de_ciudad_a_otra: 0, categoria_cambiada: 0 };
    const PAG = 1000;
    for (let off = 0; ; off += PAG) {
      const { data, error } = await supabase.from('noticias')
        .select('id,titulo,resumen,ciudad,categoria,fuente_id')
        .gte('publicado_en', desde).order('publicado_en', { ascending: false }).range(off, off + PAG - 1);
      if (error) throw new Error(error.message);
      if (!data || !data.length) break;
      for (const n of data) {
        resumen.revisadas++;
        const ciudad = detectCity(n.titulo, n.resumen, ciudadBaseDe(n.fuente_id));
        const categoria = detectCategory(n.titulo, n.resumen);
        if (ciudad === n.ciudad && categoria === n.categoria) continue;
        resumen.cambiadas++;
        if (ciudad === 'internacional' && n.ciudad !== 'internacional') resumen.a_internacional++;
        else if (ciudad !== n.ciudad) resumen.de_ciudad_a_otra++;
        if (categoria !== n.categoria) resumen.categoria_cambiada++;
        const k = `${ciudad}|${categoria}`;
        if (!cambios.has(k)) cambios.set(k, []);
        cambios.get(k).push(n.id);
      }
      if (data.length < PAG) break;
    }
    for (const [k, ids] of cambios) {
      const [ciudad, categoria] = k.split('|');
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await supabase.from('noticias')
          .update({ ciudad, ciudad_label: cityLabel(ciudad), categoria })
          .in('id', ids.slice(i, i + 100));
        if (error) throw new Error(`Supabase: ${error.message}`);
      }
    }
    resumen.duplicados_eliminados = await limpiarDuplicadosPorUrl();
    resumen.segundos = Math.round((Date.now() - t0) / 1000);
    console.log(`🔁 Reclasificación: ${resumen.revisadas} revisadas · ${resumen.cambiadas} corregidas (${resumen.a_internacional} pasaron a Internacional) · ${resumen.segundos}s`);
    return { ok: true, ...resumen };
  } catch (e) {
    console.error('Reclasificación:', e.message);
    return { ok: false, error: e.message };
  } finally { corriendo = false; }
}

// Borra duplicados exactos (misma URL): conserva la fila con identificador nuevo (SHA-256, 16+ caracteres)
// y elimina la antigua que quedó de antes del cambio de identificadores.
async function limpiarDuplicadosPorUrl() {
  try {
    const desde = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
    const vistos = new Map(), borrar = [];
    for (let off = 0; ; off += 1000) {
      const { data, error } = await supabase.from('noticias').select('id,url,publicado_en')
        .gte('publicado_en', desde).order('publicado_en', { ascending: false }).range(off, off + 999);
      if (error) throw new Error(error.message);
      if (!data || !data.length) break;
      for (const n of data) {
        if (!n.url) continue;
        const prev = vistos.get(n.url);
        if (!prev) { vistos.set(n.url, n); continue; }
        const nuevoMejor = String(n.id).replace(/^yt_/, '').length > String(prev.id).replace(/^yt_/, '').length;
        if (nuevoMejor) { borrar.push(prev.id); vistos.set(n.url, n); } else borrar.push(n.id);
      }
      if (data.length < 1000) break;
    }
    for (let i = 0; i < borrar.length; i += 100) {
      const { error } = await supabase.from('noticias').delete().in('id', borrar.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
    if (borrar.length) console.log(`🧹 Duplicados por URL eliminados: ${borrar.length}`);
    return borrar.length;
  } catch (e) { console.error('Duplicados:', e.message); return 0; }
}

module.exports = { reclasificarTodo, limpiarDuplicadosPorUrl };
