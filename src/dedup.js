// ─── NOTICIAS DUPLICADAS ─────────────────────────────────────────────────────
// Dos noticias son "exactamente iguales" cuando tienen la misma dirección (sin parámetros de rastreo)
// o el mismo titular (sin tildes, mayúsculas ni signos). Se conserva la mejor copia (con imagen, con
// resumen más completo, la más antigua) y se borran las demás. Lo mismo se aplica ANTES de guardar,
// para que un duplicado borrado no reaparezca en el siguiente ciclo.
//   DEDUP_ENTRE_MEDIOS=0  → solo se eliminan duplicados dentro del mismo medio (por defecto también entre medios)

const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|ref_|igshid|si$|amp$|outputtype|output$|_ga|share|source$)/i;

function urlCanonica(u) {
  try {
    const p = new URL(String(u));
    const host = p.hostname.toLowerCase().replace(/^(www|m|amp)\./, '');
    const params = [...p.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const q = params.length ? '?' + params.map(([k, v]) => `${k}=${v}`).join('&') : '';
    const path = p.pathname.replace(/\/amp\/?$/i, '').replace(/\/+$/, '') || '/';
    return `${host}${path}${q}`;
  } catch (e) { return String(u || '').trim().toLowerCase(); }
}

function tituloClave(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

const entreMedios = () => String(process.env.DEDUP_ENTRE_MEDIOS || '1') !== '0';
const TITULO_MIN = 25;   // titulares muy cortos ("Última hora") no se comparan

// Puntaje: la copia con imagen y más texto es la que se conserva
const esSocial = u => /^https?:\/\/(?:www\.|m\.)?(?:x|twitter|facebook|instagram)\.com\//i.test(String(u || ''));
function puntaje(n) {
  return (esSocial(n.url) ? -2000 : 0) + (n.img_url ? 1000 : 0) + Math.min(String(n.resumen || '').length, 400) + (n.oficial ? 50 : 0);
}
function mejor(a, b) {
  const d = puntaje(a) - puntaje(b);
  if (d) return d > 0 ? a : b;
  return new Date(a.publicado_en || 0) <= new Date(b.publicado_en || 0) ? a : b;   // empate: la más antigua
}

// Recibe filas { id, titulo, url, fuente_id, resumen, img_url, publicado_en } y devuelve los ids a borrar
function idsDuplicados(filas) {
  const porUrl = new Map(), porTitulo = new Map(), borrar = new Set();
  const consider = (mapa, clave, n, ok) => {
    if (!clave || !ok) return;
    const previa = mapa.get(clave);
    if (!previa) { mapa.set(clave, n); return; }
    if (previa.id === n.id) return;
    const gana = mejor(previa, n), pierde = gana === previa ? n : previa;
    borrar.add(pierde.id); mapa.set(clave, gana);
  };
  for (const n of filas) consider(porUrl, urlCanonica(n.url), n, true);
  const vivas = filas.filter(n => !borrar.has(n.id));
  for (const n of vivas) {
    const k = tituloClave(n.titulo);
    consider(porTitulo, entreMedios() ? k : `${n.fuente_id}|${k}`, n, k.length >= TITULO_MIN);
  }
  // si una copia que ganó en título fue descartada antes por URL, no se pierde nada: borrar es idempotente
  return [...borrar];
}

// Índice en memoria de lo ya guardado: evita insertar copias nuevas de algo que ya existe
class Indice {
  constructor() { this.urls = new Map(); this.titulos = new Map(); this.socialT = new Set(); }
  async cargar(supabase, dias = 7) {
    this.urls.clear(); this.titulos.clear(); this.socialT.clear();
    const desde = new Date(Date.now() - dias * 864e5).toISOString();
    for (let off = 0; off < 20000; off += 1000) {
      const { data, error } = await supabase.from('noticias').select('id,titulo,url,fuente_id')
        .neq('tipo', 'youtube').gte('publicado_en', desde).order('publicado_en', { ascending: false }).order('id').range(off, off + 999);
      if (error) throw new Error(error.message);
      (data || []).forEach(n => this.agregar(n));
      if (!data || data.length < 1000) break;
    }
  }
  agregar(n) {
    const u = urlCanonica(n.url), t = tituloClave(n.titulo);
    if (u && !this.urls.has(u)) this.urls.set(u, n.id);
    if (t.length >= TITULO_MIN) { const k = entreMedios() ? t : `${n.fuente_id}|${t}`; if (!this.titulos.has(k)) { this.titulos.set(k, n.id); if (esSocial(n.url)) this.socialT.add(k); } }
  }
  // ¿ya existe esta noticia bajo OTRO id?  (con el mismo id es una actualización normal)
  esDuplicada(n) {
    const u = this.urls.get(urlCanonica(n.url));
    if (u && u !== n.id) return true;
    const t = tituloClave(n.titulo);
    if (t.length < TITULO_MIN) return false;
    const k = entreMedios() ? t : `${n.fuente_id}|${t}`, x = this.titulos.get(k);
    if (x && x !== n.id && this.socialT.has(k) && !esSocial(n.url)) return false;   // ya hay un tuit con ese titular: la nota original del medio SÍ se guarda (el tuit se borra después)
    return !!x && x !== n.id;
  }
}

<<<<<<< HEAD
=======
// Desde la tercera entrega la limpieza automática es deliberadamente no destructiva.
// Los candidatos se informan para revisión; ninguna noticia se borra ni se oculta.
>>>>>>> d9aa375 (actualizacion EcuaNews)
async function eliminarDuplicados(supabase) {
  const desde = new Date(Date.now() - 7 * 864e5).toISOString();
  const filas = [];
  for (let off = 0; off < 20000; off += 1000) {
    const { data, error } = await supabase.from('noticias').select('id,titulo,url,fuente_id,resumen,img_url,publicado_en')
      .neq('tipo', 'youtube').gte('publicado_en', desde).order('publicado_en', { ascending: false }).order('id').range(off, off + 999);
    if (error) throw new Error(error.message);
    filas.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
<<<<<<< HEAD
  const ids = idsDuplicados(filas);
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await supabase.from('noticias').delete().in('id', ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
  if (ids.length) console.log(`🧹 Duplicados eliminados: ${ids.length} de ${filas.length} noticias revisadas`);
  return { revisadas: filas.length, eliminadas: ids.length };
=======
  const candidatos = idsDuplicados(filas);
  if (candidatos.length) console.log(`🔎 Posibles duplicados para revisión: ${candidatos.length} de ${filas.length}; no se eliminó ninguna noticia`);
  return { revisadas: filas.length, candidatos: candidatos.length, ids_candidatos: candidatos, eliminadas: 0, modo: 'revision_no_destructiva' };
>>>>>>> d9aa375 (actualizacion EcuaNews)
}

module.exports = { urlCanonica, tituloClave, idsDuplicados, Indice, eliminarDuplicados, esSocial };
