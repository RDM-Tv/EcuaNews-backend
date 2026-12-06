// ─── FRESCURA DE LOS FEEDS GENERADOS ──────────────────────────────────────────
// Los feeds de Facebook (FetchRSS) y de cuentas de X (politepaul) los arma un servicio externo. Si ese servicio deja de
// refrescarlos, EcuaNews no tiene cómo enterarse: recibe el mismo feed viejo en cada ciclo y todo "funciona".
// Aquí se mide cuántas horas tiene la publicación más reciente del feed, para avisarlo en el panel.
const edadUltimoContenidoHoras = (items, ahora = Date.now()) => {
  const ts = (items || []).map(i => Date.parse((i && (i.isoDate || i.pubDate)) || '')).filter(Number.isFinite);
  return ts.length ? Math.max(0, (ahora - Math.max(...ts)) / 36e5) : null;
};
const esGenerado = feed => /fetchrss\.com|politepaul\.com|rss\.app/i.test([feed.url, ...(feed.alt || [])].join(' '));
// ¿El generador sigue construyendo el feed? (lastBuildDate reciente). Si lo hace pero no hay contenido nuevo,
// la página simplemente no ha publicado: no es una falla del generador.
const generadorVivo = (parsed, ahora = Date.now()) => {
  const t = Date.parse((parsed && parsed.lastBuildDate) || '');
  return Number.isFinite(t) && ahora - t <= 3 * 36e5 && ahora - t > -36e5;
};
module.exports = { edadUltimoContenidoHoras, esGenerado, generadorVivo };
