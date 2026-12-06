// ─── CUENTAS DE X VÍA POLITEPAUL (puro, sin base de datos) ─────────────────────
// Los feeds de politepaul.com/fd/… vienen sucios. Al abrirlos se vio que:
//  · en algunas cuentas el <title> es el NOMBRE de la cuenta ("Emergencias Ec") repetido en todas las notas;
//    el texto real del tuit está en <description>;
//  · hay notas vacías (solo "Delivered by PolitePaul service") repetidas;
//  · el enlace puede ser x.com/cuenta#códigoUnico o el perfil de OTRA cuenta (retuits): para el sistema todas serían la
//    misma noticia y solo se guardaría una;
//  · la imagen del item suele ser la FOTO DE PERFIL de la cuenta, no una foto de la nota.
// Aquí se limpia todo eso y cada tuit queda con título, resumen, enlace único e imagen propios.
const crypto = require('crypto');

const PIE = /\s*Delivered by PolitePaul service\s*$/i;
const hayPie = i => PIE.test(String((i && (i.content || i.description || i.contentSnippet || i.summary)) || '').replace(/[\u200b-\u200f\ufeff]/g, '').trim());
const esPolitePaul = parsed => (parsed.items || []).some(hayPie);

const limpiar = s => String(s || '').replace(/[\u200b-\u200f\ufeff]/g, '').replace(PIE, '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const sinSimbolosAlInicio = s => s.replace(/^[^\p{L}\p{N}¡¿"“#\[]+/u, '').trim();

// Primera línea con sentido (sin emojis iniciales ni enlaces); si es muy corta se le suma la siguiente
function titular(texto, max = 150) {
  const lineas = String(texto || '').split('\n').map(l => sinSimbolosAlInicio(l.trim())).filter(Boolean);
  let t = lineas[0] || '';
  for (let i = 1; i < lineas.length && t.length < 45 && i < 3; i++) t += ' — ' + lineas[i];   // una ubicación sola ("Manabí | San Vicente") no es un titular
  t = t.replace(/(?:https?:\/\/|ow\.ly\/|bit\.ly\/)\S+/gi, '').replace(/[➡️▶️👉⬇️\s]+$/u, '').replace(/\s+/g, ' ').trim();
  if (t.length > max) { const c = t.slice(0, max - 1); t = c.slice(0, Math.max(c.lastIndexOf(' '), 60)).trim() + '…'; }
  return t;
}

// Enlace único por tuit: status → x.com/cuenta/status/ID (sin /photo/1); perfil, #código o retuit → ?t=huella del contenido
function linkUnico(link, texto) {
  try {
    const u = new URL(link);
    if (!/^(x|twitter)\.com$/i.test(u.hostname.replace(/^www\./, ''))) return link;
    const m = /^\/([^/]+)\/status\/(\d+)/.exec(u.pathname);
    if (m) return `https://x.com/${m[1]}/status/${m[2]}`;
    const h = crypto.createHash('sha256').update(`${u.hash}|${u.pathname}|${texto}`).digest('hex').slice(0, 16);
    return `https://x.com${u.pathname.replace(/\/+$/, '')}?t=${h}`;
  } catch (e) { return link; }
}

const esAvatar = u => /profile_images|_normal\.(?:jpe?g|png)/i.test(String(u || ''));
const imagenDeTuit = it => { const u = it && it.enclosure && it.enclosure.url; return u && !esAvatar(u) ? u : null; };

function adaptarPolitePaul(parsed) {
  const cuenta = String(parsed.title || '').replace(/\s*\(@.*$/, '').trim();
  const out = [];
  for (const it of parsed.items || []) {
    const desc = limpiar(it.content || it.description || it.contentSnippet || it.summary || '');
    const tit = limpiar(it.title || '');
    let texto = tit && norm(tit) !== norm(cuenta) ? tit : desc;          // título = nombre de la cuenta → se usa el texto del tuit
    if (desc.length > texto.length && norm(desc).startsWith(norm(texto).slice(0, 30))) texto = desc;   // el título venía cortado
    if (!texto || texto.length < 10) continue;                          // nota vacía (solo el pie de politepaul)
    const t = titular(texto);
    if (t.length < 24) continue;                                        // restos sin contenido (p. ej. solo "Manabí | San Vicente")
    const resumen = (desc.length >= 10 ? desc : texto).replace(/\s*\n\s*/g, ' ').slice(0, 400);
    const link = linkUnico(it.link || it.guid, texto);
    const img = imagenDeTuit(it);
    out.push({ ...it, title: t, link, guid: link, content: resumen, contentSnippet: resumen, summary: resumen, enclosure: img ? { url: img, type: 'image/jpeg' } : undefined, mediaContent: undefined, mediaThumbnail: undefined });
  }
  return out;
}

module.exports = { esPolitePaul, adaptarPolitePaul, titular, linkUnico, esAvatar };
