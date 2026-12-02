// ─── IMÁGENES FALTANTES ─────────────────────────────────────────────────────
// Muchos medios no incluyen la foto en su RSS. Aquí se abre la nota original, se lee la imagen de portada
// (og:image / twitter:image) y se guarda. Cada ciclo completa hasta 60 noticias recientes sin imagen.
const axios = require('axios');
const { supabase } = require('./db');

const probados = new Set();   // cada noticia se intenta una sola vez por arranque del servidor
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 EcuaNewsBot/1.0';

const decodificar = s => String(s).replace(/&amp;/g, '&').replace(/&#38;/g, '&').replace(/&quot;/g, '"').replace(/&#x2F;/g, '/').trim();
function hostPermitido(u) {
  try {
    const p = new URL(u);
    if (!/^https?:$/.test(p.protocol)) return false;
    return !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(p.hostname);   // nunca direcciones internas
  } catch (e) { return false; }
}

function extraerImagen(html, base) {
  const h = String(html).slice(0, 300000);
  const pats = [
    /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]*?content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name)=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+(?:property|name)=["']twitter:image(?::src)?["'][^>]*?content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*?(?:property|name)=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]*?href=["']([^"']+)["']/i,
  ];
  for (const re of pats) {
    const m = h.match(re);
    if (!m) continue;
    try {
      const u = new URL(decodificar(m[1]), base);
      if (u.protocol === 'http:') u.protocol = 'https:';          // evita contenido mixto
      const archivo = u.pathname.split('/').pop();
      if (/logo|favicon|placeholder|sprite|default[-_]/i.test(archivo)) continue;
      if (u.href.length <= 900) return u.href;
    } catch (e) { /* siguiente patrón */ }
  }
  return null;
}

async function completarImagenes(max = 60) {
  try {
    const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase.from('noticias').select('id,url')
      .is('img_url', null).neq('tipo', 'youtube').gte('publicado_en', desde)
      .order('publicado_en', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const cola = (data || []).filter(n => !probados.has(n.id) && hostPermitido(n.url)).slice(0, max);
    if (probados.size > 6000) probados.clear();
    let ok = 0;
    const trabajar = async n => {
      probados.add(n.id);
      try {
        const r = await axios.get(n.url, { timeout: 7000, maxRedirects: 3, responseType: 'text', maxContentLength: 2500000, headers: { 'User-Agent': UA, Accept: 'text/html' }, validateStatus: s => s < 400 });
        const img = extraerImagen(r.data, n.url);
        if (img) { const { error: e2 } = await supabase.from('noticias').update({ img_url: img }).eq('id', n.id); if (!e2) ok++; }
      } catch (e) { /* sitio lento o bloqueado: se omite */ }
    };
    for (let i = 0; i < cola.length; i += 5) await Promise.all(cola.slice(i, i + 5).map(trabajar));   // 5 a la vez
    if (cola.length) console.log(`🖼️  Imágenes completadas: ${ok}/${cola.length}`);
  } catch (e) { console.error('Imágenes:', e.message); }
}

module.exports = { completarImagenes, extraerImagen };
