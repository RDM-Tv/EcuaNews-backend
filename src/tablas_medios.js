'use strict';
// ─── TABLAS DESDE MEDIOS ECUATORIANOS (Teleamazonas, Extra, Expreso, Primicias, El Universo…) ─────────────────────
// ESPN no publica las fases finales de la LigaPro. Los medios locales sí publican "la tabla acumulada" cada fecha. Como EcuaNews ya recopila
// sus notas, el sistema las busca en su propia base (títulos con "tabla" y "LigaPro"), abre la nota, lee la tabla HTML y la normaliza.
// No hay direcciones fijas: sirve cada temporada sin tocar el código. Si una nota cambia de formato, se descarta y se prueba con la siguiente.
const axios = require('axios');
const { normalize } = require('./classifier');

const CABECERAS = { pos: /^(pos\.?|#|puesto|posicion|n[°º]?)$/, equipo: /^(equipo|club|equipos)$/, pj: /^(pj|jj|partidos jugados)$/, g: /^(pg|g|ganados)$/, e: /^(pe|e|empatados)$/, p: /^(pp|p|perdidos)$/, gf: /^(gf|goles a favor)$/, gc: /^(gc|goles en contra)$/, dif: /^(gd|dg|dif\.?|diferencia|dif gol|\+\/-)$/, pts: /^(pts\.?|puntos|pt)$/, nota: /^(clasificacion|clasificación|zona|estado|observacion|cupo)/ };
const limpiar = h => String(h || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
const texto = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/\s+/g, ' ').trim();
const num = s => { const n = Number(String(s).replace('+', '').replace('−', '-').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : null; };

// → [{ titulo, filas: [{pos, equipo, pj?, ..., pts, dif?, nota?}] }] para cada <table> que parezca una tabla de posiciones
function tablasDeHtml(html) {
  const h = limpiar(html), out = [];
  const re = /<table[\s\S]*?<\/table>/gi; let m;
  while ((m = re.exec(h))) {
    const previo = h.slice(Math.max(0, m.index - 600), m.index);
    const titulos = [...previo.matchAll(/<(h[1-4]|strong|b|caption)[^>]*>([\s\S]*?)<\/\1>/gi)].map(x => texto(x[2])).filter(Boolean);
    const filasHtml = [...m[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => texto(c[1])));
    if (filasHtml.length < 5) continue;
    const cab = filasHtml[0].map(c => normalize(c).replace(/\.$/, ''));
    const mapa = {}; cab.forEach((c, i) => { for (const [k, re2] of Object.entries(CABECERAS)) if (mapa[k] === undefined && re2.test(c)) mapa[k] = i; });
    if (mapa.equipo === undefined || mapa.pts === undefined) continue;
    const filas = [];
    for (const f of filasHtml.slice(1)) {
      const eq = f[mapa.equipo]; const pts = num(f[mapa.pts]); if (!eq || pts === null || /^\d+$/.test(eq)) continue;
      const fila = { pos: mapa.pos !== undefined ? num(f[mapa.pos]) || filas.length + 1 : filas.length + 1, equipo: eq.replace(/\s*\(c\)\s*$/i, '').trim(), pts };
      for (const k of ['pj', 'g', 'e', 'p', 'gf', 'gc', 'dif']) if (mapa[k] !== undefined) { const v = num(f[mapa[k]]); if (v !== null) fila[k] = v; }
      if (mapa.nota !== undefined && f[mapa.nota]) fila.nota = { texto: f[mapa.nota].slice(0, 90), color: colorNota(f[mapa.nota]) };
      filas.push(fila);
    }
    if (filas.length >= 4) out.push({ titulo: titulos[titulos.length - 1] || '', filas });
  }
  return out;
}
function colorNota(t) { const s = normalize(t); if (/descend/.test(s)) return '#dc2626'; if (/libertadores.*(grupos)/.test(s)) return '#16a34a'; if (/libertadores/.test(s)) return '#65a30d'; if (/sudamericana/.test(s)) return '#2563eb'; return null; }

// Dominios de confianza para tablas (medios y portales deportivos ecuatorianos)
const DOMINIOS = /teleamazonas\.com|extra\.ec|expreso\.ec|primicias\.ec|eluniverso\.com|elcomercio\.com|ecuavisa\.com|metroecuador\.com\.ec|eldiario\.ec|lahora\.com\.ec|ligaprodigital|365scores|studiofutbol|revistaestadio|marcador/i;
const TITULO_TABLA = /tabla/i, TITULO_LIGA = /ligapro|liga pro|serie a/i;

async function buscarTablaLigaPro({ supabase, http = axios, ahora = Date.now(), max = 5 }) {
  const desde = new Date(ahora - 25 * 864e5).toISOString();
  const { data, error } = await supabase.from('noticias').select('titulo,url,fuente_nombre,publicado_en').gte('publicado_en', desde).ilike('titulo', '%tabla%').order('publicado_en', { ascending: false }).limit(80);
  if (error) throw new Error(error.message);
  const cand = (data || []).filter(n => TITULO_TABLA.test(n.titulo) && TITULO_LIGA.test(n.titulo) && DOMINIOS.test(n.url || '') && /^https:\/\//.test(n.url || ''))
    .sort((a, b) => (/acumulad/i.test(b.titulo) ? 1 : 0) - (/acumulad/i.test(a.titulo) ? 1 : 0) || new Date(b.publicado_en) - new Date(a.publicado_en)).slice(0, max);
  const intentos = [];
  for (const n of cand) {
    try {
      const r = await http.get(n.url, { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0)' }, responseType: 'text' });
      const tablas = tablasDeHtml(r.data);
      const mejor = tablas.sort((a, b) => b.filas.length - a.filas.length)[0];
      if (mejor && mejor.filas.length >= 10) return { ok: true, filas: mejor.filas, titulo: mejor.titulo, nota: n.titulo, url: n.url, medio: n.fuente_nombre, publicado_en: n.publicado_en, tablas, intentos };
      intentos.push(`${n.fuente_nombre}: sin tabla de 10+ equipos`);
    } catch (e) { intentos.push(`${n.fuente_nombre}: ${e.response ? 'HTTP ' + e.response.status : (e.code || e.message)}`); }
  }
  return { ok: false, intentos: intentos.length ? intentos : ['No hay notas recientes con la tabla en la base de EcuaNews'] };
}
module.exports = { tablasDeHtml, buscarTablaLigaPro, colorNota };
