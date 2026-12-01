// ─── RECLASIFICACIÓN DE NOTICIAS YA GUARDADAS ────────────────────────────────
// Vuelve a pasar las noticias de los últimos días por el clasificador nuevo y corrige solo las que cambian
// (internacionales mezcladas en ciudades/Nacional, categorías mal puestas, etc.).
// Se ejecuta sola al arrancar el servidor y también con:  /api/admin/reclasificar?token=TU_ADMIN_TOKEN
const { createClient } = require('@supabase/supabase-js');
const { FEEDS } = require('./feeds.config');
const { YOUTUBE_CHANNELS } = require('./youtube');
const { detectCity, detectCategory, cityLabel } = require('./classifier');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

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
    resumen.segundos = Math.round((Date.now() - t0) / 1000);
    console.log(`🔁 Reclasificación: ${resumen.revisadas} revisadas · ${resumen.cambiadas} corregidas (${resumen.a_internacional} pasaron a Internacional) · ${resumen.segundos}s`);
    return { ok: true, ...resumen };
  } catch (e) {
    console.error('Reclasificación:', e.message);
    return { ok: false, error: e.message };
  } finally { corriendo = false; }
}

module.exports = { reclasificarTodo };
