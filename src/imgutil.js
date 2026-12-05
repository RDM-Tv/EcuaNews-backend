// ─── UTILIDADES DE IMAGEN (puras: no usan la base de datos, así se pueden probar sin credenciales) ───
// Imágenes que NO son la foto de la nota (logos, íconos, píxeles de rastreo, avatares…)
const IMG_BASURA = /(logo|favicon|placeholder|sprite|default[-_]|avatar|gravatar|emoji|pixel|1x1|blank|spacer|tracking|badge|\/icons?\/|doubleclick|feedburner)/i;
const absoluta = u => { try { const p = new URL(String(u).replace(/&amp;/g, '&')); return /^https?:$/.test(p.protocol) ? p.href : null; } catch (e) { return null; } };

// Primera imagen real dentro del HTML de la nota: src, data-src (carga diferida) o srcset, con o sin extensión en la URL
function primeraImagenHtml(html) {
  const tags = String(html || '').match(/<img\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const attr = n => { const m = new RegExp(`\\b${n}=["']([^"']+)["']`, 'i').exec(tag); return m ? m[1] : ''; };
    const w = parseInt(attr('width'), 10), h = parseInt(attr('height'), 10);
    if ((w && w < 80) || (h && h < 80)) continue;                      // íconos y píxeles
    const cand = [attr('data-src'), attr('data-lazy-src'), attr('data-original'), attr('src'), (attr('srcset') || attr('data-srcset')).split(',')[0].trim().split(/\s+/)[0]];
    for (const c of cand) { const u = absoluta(c); if (u && !IMG_BASURA.test(u.split('/').pop() || '') && !/^data:/i.test(c)) return u; }
  }
  return null;
}

// Al guardar de nuevo una noticia que ya existe, NO se debe pisar con vacío la imagen que ya se completó
// desde la página de la nota. Las que vienen sin imagen se guardan sin la columna img_url (así no se toca).
function separarPorImagen(noticias) {
  const conImg = [], sinImg = [];
  for (const n of noticias) {
    if (n.img_url) conImg.push(n);
    else { const { img_url, ...resto } = n; sinImg.push(resto); }
  }
  return [conImg, sinImg].filter(l => l.length);
}

module.exports = { IMG_BASURA, absoluta, primeraImagenHtml, separarPorImagen };
