// ─── IMÁGENES FALTANTES ─────────────────────────────────────────────────────
// Muchos medios no incluyen la foto en su RSS (El Comercio, entre otros). Aquí se abre la nota original,
// se lee la imagen de portada (og:image / twitter:image / JSON-LD / primera foto del artículo) y se guarda.
// Si el sitio bloquea el acceso, se reintenta como navegador de escritorio y, en sitios WordPress, con su API.
// Cada noticia se intenta hasta 3 veces (antes: una sola vez por arranque del servidor).
const axios = require('axios');

const intentos = new Map();   // id → intentos realizados
const UA_MOVIL = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 EcuaNewsBot/1.0';
const UA_PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_INTENTOS = 3;

const decodificar = s => String(s).replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"').replace(/&#x2F;/g, '/').trim();
function hostPermitido(u) {
  try {
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol)) return false;
    if (/(^|\.)(x|twitter|facebook|instagram|tiktok)\.com$|^t\.co$/i.test(p.hostname)) return false;   // las redes bloquean a los bots: no se pierde tiempo
    return !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(p.hostname);   // nunca direcciones internas
  } catch (e) { return false; }
}
const BASURA = /logo|favicon|placeholder|sprite|default[-_]|avatar|gravatar|blank|spacer/i;

function valida(src, base) {
  try {
    const u = new URL(decodificar(src), base);
    if (u.protocol === 'http:') u.protocol = 'https:';          // evita contenido mixto
    if (BASURA.test(u.pathname.split('/').pop() || '')) return null;
    return u.href.length <= 900 ? u.href : null;
  } catch (e) { return null; }
}

function extraerImagen(html, base) {
  const h = String(html).slice(0, 400000);
  const pats = [
    /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]*?content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name)=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+(?:property|name)=["']twitter:image(?::src)?["'][^>]*?content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name)=["']twitter:image(?::src)?["']/i,
    /<meta[^>]+itemprop=["']image["'][^>]*?content=["']([^"']+)["']/i,
    /<link[^>]+rel=["']image_src["'][^>]*?href=["']([^"']+)["']/i,
    /"(?:thumbnailUrl|image)"\s*:\s*"(https?:[^"]+?\.(?:jpe?g|png|webp)[^"]*)"/i,                 // JSON-LD (ruta simple)
    /"image"\s*:\s*\{[^}]*?"url"\s*:\s*"(https?:[^"]+)"/i,                                         // JSON-LD (objeto)
    /"image"\s*:\s*\[\s*"(https?:[^"]+)"/i,                                                         // JSON-LD (lista)
  ];
  for (const re of pats) { const m = h.match(re); if (m) { const u = valida(m[1].replace(/\\\//g, '/'), base); if (u) return u; } }
  // último recurso: primera foto grande del artículo
  const { primeraImagenHtml } = require('./imgutil');
  const art = (/<article[\s\S]*?<\/article>/i.exec(h) || [h])[0];
  const u = primeraImagenHtml(art);
  return u ? valida(u, base) : null;
}

// Sitios WordPress: la API pública devuelve la imagen destacada aunque la página bloquee a los bots
async function imagenPorWordPress(url) {
  try {
    const p = new URL(url);
    const slug = p.pathname.split('/').filter(Boolean).pop();
    if (!slug) return null;
    const r = await axios.get(`${p.origin}/wp-json/wp/v2/posts`, { timeout: 7000, params: { slug, _fields: 'jetpack_featured_media_url,yoast_head_json' }, headers: { 'User-Agent': UA_PC }, validateStatus: s => s < 400 });
    const x = Array.isArray(r.data) ? r.data[0] : null;
    if (!x) return null;
    return valida(x.jetpack_featured_media_url || x.yoast_head_json?.og_image?.[0]?.url || '', url);
  } catch (e) { return null; }
}

async function leer(url, ua) {
  return axios.get(url, { timeout: 8000, maxRedirects: 3, responseType: 'text', maxContentLength: 3000000, headers: { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'es-EC,es;q=0.9' }, validateStatus: s => s < 400 });
}

async function completarImagenes(max = 100) {
  const { supabase } = require('./db');
  try {
    const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase.from('noticias').select('id,url,fuente_id')
      .is('img_url', null).neq('tipo', 'youtube').gte('publicado_en', desde)
      .order('publicado_en', { ascending: false }).limit(300);
    if (error) throw new Error(error.message);
    const cola = (data || []).filter(n => (intentos.get(n.id) || 0) < MAX_INTENTOS && hostPermitido(n.url)).slice(0, max);
    if (intentos.size > 8000) intentos.clear();
    let ok = 0; const fallos = {};
    const trabajar = async n => {
      intentos.set(n.id, (intentos.get(n.id) || 0) + 1);
      let img = null, motivo = '';
      for (const ua of [UA_MOVIL, UA_PC]) {                       // 2º intento como navegador de escritorio
        try { const r = await leer(n.url, ua); img = extraerImagen(r.data, n.url); if (img) break; motivo = 'sin imagen en la página'; }
        catch (e) { motivo = String(e.response?.status || e.code || e.message).slice(0, 30); }
      }
      if (!img) img = await imagenPorWordPress(n.url);
      if (img) { const { error: e2 } = await supabase.from('noticias').update({ img_url: img }).eq('id', n.id); if (!e2) ok++; }
      else fallos[n.fuente_id] = (fallos[n.fuente_id] || '') || motivo;
    };
    for (let i = 0; i < cola.length; i += 5) await Promise.all(cola.slice(i, i + 5).map(trabajar));   // 5 a la vez
    if (cola.length) console.log(`🖼️  Imágenes completadas: ${ok}/${cola.length}` + (Object.keys(fallos).length ? ` · sin imagen: ${Object.entries(fallos).map(([k, v]) => `${k} (${v})`).join(', ')}` : ''));
  } catch (e) { console.error('Imágenes:', e.message); }
}

module.exports = { completarImagenes, extraerImagen, imagenPorWordPress };
