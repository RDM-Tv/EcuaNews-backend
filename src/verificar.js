// ─── VERIFICACIÓN DE FUENTES ──────────────────────────────────────────────────
// Evita que una noticia se publique con el nombre de OTRO medio:
//  1) Feeds de Facebook (FetchRSS): se comprueba que el feed realmente pertenezca a la página esperada
//     (por el título del canal, la descripción y los enlaces). Si pertenece a otra fuente conocida,
//     las notas se guardan con el nombre correcto; si no se puede comprobar, queda una advertencia en el panel.
//  2) Feeds normales: si una nota enlaza al sitio de OTRO medio configurado, se descarta.

const hostDe = u => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } };

// host → ids de las fuentes que legítimamente publican en ese sitio
// Sitios que NO pertenecen a ningún medio (redes sociales, acortadores, generadores de RSS): nunca descartan una nota
const COMPARTIDOS = new Set(['x.com', 'twitter.com', 'facebook.com', 'fb.com', 'instagram.com', 'youtube.com', 'youtu.be', 't.co', 'tiktok.com', 'bit.ly', 'politepaul.com', 'fetchrss.com']);
function construirDuenos(FEEDS) {
  const m = new Map();
  const add = (h, id) => { h = String(h || '').toLowerCase().replace(/^www\./, ''); if (!h || COMPARTIDOS.has(h)) return; if (!m.has(h)) m.set(h, new Set()); m.get(h).add(id); };
  for (const f of FEEDS) {
    if (f.fb) continue;                              // las páginas de Facebook enlazan a facebook.com: no se usan para esta regla
    add(f.bing, f.id); add(f.html && f.html.host, f.id); add(hostDe(f.url), f.id);
    (f.alt || []).forEach(u => add(hostDe(u), f.id));
  }
  return m;
}

// true si el enlace pertenece al sitio de otra fuente y no al de esta
function hostDesalineado(feed, link, duenos) {
  if (feed.fb) return false;
  const h = hostDe(link);
  if (!h) return false;
  for (const [dom, ids] of duenos) {
    if ((h === dom || h.endsWith('.' + dom)) && !ids.has(feed.id)) {
      // el propio sitio de esta fuente también coincide (p. ej. subdominios compartidos): no es un error
      const propio = [...duenos].some(([d, s]) => s.has(feed.id) && (h === d || h.endsWith('.' + d)));
      if (!propio) return true;
    }
  }
  return false;
}

function textoDelFeed(parsed) {
  const items = (parsed.items || []).slice(0, 15);
  return [parsed.title, parsed.description, parsed.link, parsed.feedUrl, parsed.creator,
    ...items.map(i => `${i.link || ''} ${i.creator || ''} ${i.author || ''} ${(i.categories || []).join(' ')}`)].filter(Boolean).join(' ');
}

// → { ok: true | false | null, duenio: feed | null, motivo }
function verificarFacebook(feed, parsed, FEEDS) {
  if (!feed.verifica) return { ok: true, duenio: feed, motivo: '' };
  const h = textoDelFeed(parsed);
  if (feed.verifica.test(h)) return { ok: true, duenio: feed, motivo: '' };
  const otros = FEEDS.filter(f => f.id !== feed.id && f.verifica && f.verifica.test(h));
  if (otros.length === 1) return { ok: false, duenio: otros[0], motivo: `la URL configurada para "${feed.name}" en realidad pertenece a "${otros[0].name}"` };
  return { ok: null, duenio: feed, motivo: `no se pudo comprobar que esta URL pertenezca a "${feed.name}" (el canal se llama "${String(parsed.title || 'sin título').slice(0, 60)}")` };
}

module.exports = { hostDe, construirDuenos, hostDesalineado, verificarFacebook, textoDelFeed };
