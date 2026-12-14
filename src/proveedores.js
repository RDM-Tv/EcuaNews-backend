'use strict';
// ─── PROVEEDORES EXTERNOS DE FEEDS (politepaul, rss.app, fetchrss…) ───────────
// Muchas fuentes no tienen RSS propio y dependen de un generador externo. Si ese generador deja de servir
// los feeds (todos devuelven 404 a la vez), seguir golpeándolo cada 15 minutos no sirve de nada y llena el panel de errores.
// Aquí se detecta ese caso: si en un ciclo ≥3 fuentes del mismo proveedor fallan y NINGUNA responde, el "circuito" del
// proveedor se abre; mientras esté abierto solo se le sondea 1 de cada 8 ciclos, y se cierra solo cuando vuelve a responder.
const GENERADORES = /(^|\.)(politepaul\.com|rss\.app|fetchrss\.com|fxtwitter\.com)$|^nitter\./i;
const hostDe = u => { try { return new URL(String(u)).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } };
const esGenerador = u => GENERADORES.test(hostDe(u));
const MIN_FUENTES = 3;
const SONDEO_CADA = 8;

// resultados: [{ host, ok }] de un ciclo → nuevo estado de circuitos (Map host → {abierto, desde, fuentes, fallos})
function evaluarCircuitos(previo, resultados, ahora = Date.now()) {
  const por = new Map();
  for (const r of resultados || []) {
    if (!r.host) continue;
    const c = por.get(r.host) || { ok: 0, fallo: 0 };
    r.ok ? c.ok++ : c.fallo++;
    por.set(r.host, c);
  }
  const siguiente = new Map(previo || []);
  const cambios = [];
  for (const [host, c] of por) {
    const antes = siguiente.get(host);
    if (c.ok > 0) {
      if (antes && antes.abierto) cambios.push({ host, evento: 'cerrado', ok: c.ok, fallo: c.fallo });
      siguiente.set(host, { abierto: false, desde: null, fuentes: c.ok + c.fallo, fallos: c.fallo });
    } else if (c.fallo >= MIN_FUENTES) {
      if (!antes || !antes.abierto) cambios.push({ host, evento: 'abierto', ok: 0, fallo: c.fallo });
      siguiente.set(host, { abierto: true, desde: antes && antes.abierto ? antes.desde : ahora, fuentes: c.fallo, fallos: c.fallo });
    }
  }
  return { circuitos: siguiente, cambios };
}
// ¿Se debe omitir esta URL en este ciclo?
function debeOmitir(url, circuitos, ciclo) {
  if (!esGenerador(url)) return false;
  const c = circuitos && circuitos.get(hostDe(url));
  return !!(c && c.abierto && ciclo % SONDEO_CADA !== 0);
}
module.exports = { hostDe, esGenerador, evaluarCircuitos, debeOmitir, MIN_FUENTES, SONDEO_CADA };
