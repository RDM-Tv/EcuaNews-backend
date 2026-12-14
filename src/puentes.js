'use strict';
// ─── PUENTES SOCIALES GRATUITOS (X y Facebook) ────────────────────────────────────────────────────────────────
// X y Facebook no ofrecen RSS. Las únicas vías gratuitas son servicios de terceros con límites y que cambian de un mes a otro.
// Este módulo permite declarar, por fuente, varias vías de respaldo SIN tocar feeds.config.js: se escriben en
// backend/fuentes_sociales.json y se aplican al arrancar. Si una vía cae, la fuente sigue con la siguiente.
//
//   { "fuentes": { "emergencias_ec": { "x": "usuario_de_x", "feeds": ["https://…feed1.xml", "https://…feed2.xml"] } } }
//
//  · "x"     → se prueba en cada puente gratuito de X (instancias Nitter, fxtwitter…). Solo el nombre de usuario, sin @.
//  · "feeds" → direcciones de feeds ya creados por ti en servicios gratuitos (PolitePol, FetchRSS, rss.app…).
const fs = require('fs');
const path = require('path');

// Puentes de X reportados como funcionales en pruebas públicas de noviembre-diciembre de 2026. Cambian de semana en semana:
// se pueden reemplazar con la variable X_PUENTES (plantillas separadas por coma, con {u} para el usuario).
const PUENTES_X = [
  'https://nitter.meowing.monster/{u}/rss',
  'https://nitter.pp.ua/{u}/rss',
  'https://fxtwitter.com/{u}/feed.xml',
];
const plantillasX = () => (process.env.X_PUENTES ? process.env.X_PUENTES.split(',').map(s => s.trim()).filter(s => /^https:\/\/[^{}\s]+\{u\}[^{}\s]*$/.test(s)) : PUENTES_X);
const usuarioValido = u => /^[A-Za-z0-9_]{1,15}$/.test(String(u || '').replace(/^@/, ''));
const urlsX = usuario => usuarioValido(usuario) ? plantillasX().map(t => t.replace('{u}', String(usuario).replace(/^@/, ''))) : [];
const urlValida = u => { try { const x = new URL(u); return x.protocol === 'https:'; } catch (e) { return false; } };

// Aplica el archivo de vías sociales sobre la lista de fuentes. Devuelve un resumen de lo aplicado.
function aplicarSociales(FEEDS, ruta = path.join(__dirname, '..', 'fuentes_sociales.json')) {
  const resumen = { aplicadas: [], ignoradas: [] };
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(ruta, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') resumen.ignoradas.push({ id: '(archivo)', motivo: 'JSON inválido: ' + e.message }); return resumen; }
  for (const [id, v] of Object.entries((cfg && cfg.fuentes) || {})) {
    const f = FEEDS.find(x => x.id === id);
    if (!f) { resumen.ignoradas.push({ id, motivo: 'no existe esa fuente en feeds.config.js' }); continue; }
    const propios = (Array.isArray(v.feeds) ? v.feeds : []).filter(urlValida);
    const x = v.x ? urlsX(v.x) : [];
    if (v.x && !x.length) { resumen.ignoradas.push({ id, motivo: 'usuario de X inválido (solo letras, números y _; máx. 15)' }); }
    const candidatas = [...propios, ...x];
    if (!candidatas.length) { if (!v.x) resumen.ignoradas.push({ id, motivo: 'sin feeds ni usuario de X' }); continue; }
    f.url = candidatas[0]; f.alt = candidatas.slice(1); f.social = { x: v.x || null, feeds: propios.length };
    f.activo = true; delete f.pausada;
    resumen.aplicadas.push({ id, vias: candidatas.length });
  }
  return resumen;
}
module.exports = { PUENTES_X, plantillasX, urlsX, usuarioValido, aplicarSociales };
