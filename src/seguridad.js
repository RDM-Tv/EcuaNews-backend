// ─── SEGURIDAD: límites de solicitudes y validaciones ───────────────────────
const crypto = require('crypto');

// Límite por clave (normalmente la IP). Memoria local: suficiente para un solo servidor en Render.
const cubetas = new Map();
function dentroDelLimite(clave, max, ms) {
  const ahora = Date.now();
  const c = cubetas.get(clave);
  if (cubetas.size > 10000) { for (const [k, v] of cubetas) if (ahora > v.fin) cubetas.delete(k); if (cubetas.size > 12000) cubetas.clear(); }
  if (!c || ahora > c.fin) { cubetas.set(clave, { n: 1, fin: ahora + ms }); return true; }
  c.n++;
  return c.n <= max;
}
setInterval(() => { const t = Date.now(); for (const [k, c] of cubetas) if (t > c.fin) cubetas.delete(k); }, 60000).unref();

// Middleware: máximo `max` solicitudes cada `ms` por IP (y por nombre de límite)
function limitador({ nombre, max, ms }) {
  return (req, res, next) => {
    if (dentroDelLimite(`${nombre}:${req.ip || 'x'}`, max, ms)) return next();
    res.set('Retry-After', String(Math.ceil(ms / 1000)));
    res.status(429).json({ ok: false, error: 'Demasiadas solicitudes. Intenta de nuevo en unos minutos.' });
  };
}

function tokenAdminValido(req) {
  const esperado = process.env.ADMIN_TOKEN || '';
  if (!esperado) return false;
  const dado = String(req.headers['x-admin-token'] || '');
  const a = crypto.createHash('sha256').update(dado).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

// ── Validaciones ─────────────────────────────────────────────────────────────
const CATEGORIAS = new Set(['seguridad', 'politica', 'economia', 'transito', 'salud', 'deportes', 'tecnologia', 'farandula', 'educacion', 'internacional', 'general']);
const CIUDADES = new Set(['quito', 'guayaquil', 'manta', 'portoviejo', 'cuenca', 'ambato', 'loja', 'esmeraldas', 'santo domingo', 'machala', 'ibarra', 'riobamba', 'nacional', 'internacional']);

// Texto de búsqueda seguro para filtros PostgREST (sin comas, paréntesis, comodines ni comillas)
function limpiarBusqueda(q) {
  const t = String(q == null ? '' : q).slice(0, 80).replace(/[,()%*\\"'`:;<>{}\[\]|]/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 2 ? t : '';
}
function entero(v, def, min, max) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}
const idFuente = v => (/^[a-z0-9_-]{2,60}$/i.test(String(v || '')) ? String(v) : '');
const idNoticia = v => (/^[a-zA-Z0-9_-]{4,80}$/.test(String(v || '')) ? String(v) : '');

// Servicios de notificaciones push reales (evita que alguien registre direcciones arbitrarias)
const HOSTS_PUSH = [
  /(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/, /(^|\.)push\.samsung\.com$/,
];
function endpointPushValido(e) {
  try {
    const u = new URL(String(e));
    return String(e).length <= 700 && u.protocol === 'https:' && HOSTS_PUSH.some(r => r.test(u.hostname));
  } catch (err) { return false; }
}
const b64url = (s, max) => typeof s === 'string' && s.length > 10 && s.length <= max && /^[A-Za-z0-9_\-+/=]+$/.test(s);

module.exports = { dentroDelLimite, limitador, tokenAdminValido, CATEGORIAS, CIUDADES, limpiarBusqueda, entero, idFuente, idNoticia, endpointPushValido, b64url };
