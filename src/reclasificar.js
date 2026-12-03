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
async function reclasificarTodo(opciones = {}) {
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
        .gte('publicado_en', desde).order('publicado_en', { ascending: false }).order('id', { ascending: true }).range(off, off + PAG - 1);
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
    if (opciones.duplicados) resumen.duplicados_eliminados = await limpiarDuplicadosPorUrl();   // solo si se pide a mano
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
    const filas = new Map();                    // id -> fila (un id cuenta una sola vez, aunque la paginación lo repita)
    for (let off = 0; ; off += 1000) {
      const { data, error } = await supabase.from('noticias').select('id,url,publicado_en')
        .gte('publicado_en', desde).order('publicado_en', { ascending: false }).order('id', { ascending: true }).range(off, off + 999);
      if (error) throw new Error(error.message);
      if (!data || !data.length) break;
      for (const n of data) filas.set(n.id, n);
      if (data.length < 1000) break;
    }
    const porUrl = new Map();
    for (const n of filas.values()) { if (!n.url) continue; if (!porUrl.has(n.url)) porUrl.set(n.url, []); porUrl.get(n.url).push(n); }
    const borrar = [];
    for (const grupo of porUrl.values()) {
      if (grupo.length < 2) continue;
      grupo.sort((a, b) => String(b.id).replace(/^yt_/, '').length - String(a.id).replace(/^yt_/, '').length);   // el id nuevo (16) primero
      for (const viejo of grupo.slice(1)) borrar.push(viejo.id);
    }
    // Freno de seguridad: jamás borrar más del 10 % de lo que hay
    if (borrar.length > Math.max(50, filas.size * 0.1)) { console.error(`Duplicados: se canceló (${borrar.length} de ${filas.size} filas parece demasiado)`); return 0; }
    for (let i = 0; i < borrar.length; i += 100) {
      const { error } = await supabase.from('noticias').delete().in('id', borrar.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
    if (borrar.length) console.log(`🧹 Duplicados por URL eliminados: ${borrar.length}`);
    return borrar.length;
  } catch (e) { console.error('Duplicados:', e.message); return 0; }
}

module.exports = { reclasificarTodo, limpiarDuplicadosPorUrl };
