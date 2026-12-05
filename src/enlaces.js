// ─── ENLACE DE CADA NOTA (puro, sin base de datos) ─────────────────────────────
// Algunos generadores de RSS (cuentas de redes, etc.) no traen <link> en cada nota. Antes, todas esas notas
// quedaban con la dirección del propio feed: el mismo enlace para todas (y la base de datos rechazaba el lote).
// Ahora se busca la dirección real en el <link>, en el <guid> o dentro del texto; si no hay ninguna, la nota se omite.
const URL_RE = /https?:\/\/[^\s"'<>)\]]+/gi;
const NO_NOTA = /\.(?:jpe?g|png|gif|webp|svg|mp4|mov)(?:[?#]|$)|pic\.twitter\.com|\/hashtag\/|\/search\?|pbs\.twimg\.com|video\.twimg\.com/i;
const limpiar = u => String(u || '').trim().replace(/[.,;:!?]+$/, '');
const esUrl = u => /^https?:\/\/[^\s]+$/i.test(limpiar(u));

function enlaceDeItem(item) {
  if (!item) return null;
  for (const c of [item.link, item.guid]) if (esUrl(c) && !NO_NOTA.test(c)) return limpiar(c);
  const textos = [item['content:encoded'], item.content, item.summary, item.contentSnippet, item.description].filter(Boolean).map(String);
  for (const t of textos) {
    const href = /href=["'](https?:\/\/[^"']+)["']/i.exec(t);
    if (href && !NO_NOTA.test(href[1])) return limpiar(href[1]);
    for (const m of t.match(URL_RE) || []) if (!NO_NOTA.test(m)) return limpiar(m);
  }
  return null;
}

module.exports = { enlaceDeItem };
