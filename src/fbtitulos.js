'use strict';
// ─── Títulos de publicaciones de Facebook (feeds de FetchRSS y similares) ─────────────────────────────────────
// FetchRSS entrega como título solo la primera frase de la publicación ("#MANTA: *¡ATENCIÓN!"), que sola no informa nada.
// Aquí se usa la primera línea completa del texto, sin los adornos de redes (#, *, emojis iniciales) y sin gritar en mayúsculas.
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const aTexto = h => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|nbsp|#39);/g, m => ENT[m]).replace(/\s+/g, ' ').trim();
const EMOJI = /[\p{Extended_Pictographic}\u200d\ufe0f]/gu;
const limpiar = t => String(t || '').replace(EMOJI, ' ').replace(/[*_~]+/g, '').replace(/#(?=\p{L})/gu, '').replace(/\s+/g, ' ').replace(/^[\s:.\-–—]+/, '').trim();
const norm = t => limpiar(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

// Si más del 60 % de las letras son mayúsculas, se pasa a minúsculas conservando siglas conocidas, los lugares (hashtags de la publicación, provincias y
// cantones de Ecuador) y el nombre que sigue a «río», «estero» o «cerro». Se escribe con mayúscula inicial en cada oración.
const SIGLAS = new Set(['SGR', 'ECU', 'IESS', 'BIESS', 'ANT', 'INAMHI', 'IGEPN', 'EPN', 'USGS', 'CNEL', 'EEQ', 'MSP', 'MIES', 'SRI', 'ONU', 'OEA', 'FIFA', 'LDU', 'IDV', 'AMT', 'ATM', 'UCE', 'ESPOL', 'GAD', 'COE', 'ECU911', 'EE', 'UU', 'TV', 'PNC', 'CNT', 'CNEL']);
let LUGARES = null;
function lugares() {
  if (LUGARES) return LUGARES;
  LUGARES = new Set();
  try { const g = require('./geografia'); const add = n => String(n).split(/[\s()\-–,]+/).filter(w => w.length > 3).forEach(w => LUGARES.add(w.toLowerCase())); Object.keys(g.PROVINCIAS).forEach(add); g.CANTONES.forEach(c => add(c[0])); } catch (e) { /* sin geografía: solo hashtags */ }
  return LUGARES;
}
const cap = w => w.replace(/\p{L}/u, c => c.toUpperCase());
function suavizarMayusculas(t, hashtags = []) {
  const letras = t.replace(/[^\p{L}]/gu, ''), mayus = letras.replace(/[^\p{Lu}]/gu, '');
  if (letras.length < 12 || mayus.length / letras.length <= 0.6) return t;
  const lug = lugares(), tags = new Set(hashtags.map(h => h.toLowerCase()));
  let prev = '';
  const pieza = w => {
    const nucleo = w.replace(/[^\p{L}\d]/gu, ''), bajo = w.toLowerCase(), nb = nucleo.toLowerCase();
    const r = SIGLAS.has(nucleo) ? w : (tags.has(nb) || lug.has(nb) || /^(rio|río|estero|cerro|volcan|volcán)$/.test(prev)) ? cap(bajo) : bajo;
    prev = nb; return r;
  };
  const out = t.split(' ').map(w => w.split(/([–—-])/).map(p => (/^[–—-]$/.test(p) ? p : pieza(p))).join('')).join(' ');
  return out.replace(/(^|[.!?¡¿:]\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}
function recortar(t, max = 150) {
  if (t.length <= max) return t;
  const c = t.slice(0, max), i = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.lastIndexOf('? '));
  if (i > 60) return c.slice(0, i + 1);
  return c.slice(0, c.lastIndexOf(' ')).replace(/[,;:\s]+$/, '') + '…';
}
// titulo: el que trae el feed · descripcionHtml: contenido de la publicación
function tituloDeFacebook(titulo, descripcionHtml) {
  const crudoPrimera = String(descripcionHtml || '').split(/<br\s*\/?>|\n/i).map(aTexto).find(l => l.replace(/[^\p{L}]/gu, '').length >= 6) || '';
  const hashtags = [...`${titulo} ${crudoPrimera}`.matchAll(/#(\p{L}+)/gu)].map(m => m[1]);
  const base = limpiar(titulo);
  const primera = String(descripcionHtml || '').split(/<br\s*\/?>|\n/i).map(aTexto).map(limpiar).find(l => l.length >= 8) || '';
  let t = base;
  if (primera && (norm(primera).startsWith(norm(base)) || primera.length > base.length + 10) && norm(primera).startsWith(norm(base).slice(0, 12))) t = primera;
  else if (primera && base.length < 25) t = primera;
  return recortar(suavizarMayusculas(t || base, hashtags));
}
module.exports = { tituloDeFacebook, suavizarMayusculas, aTexto };
