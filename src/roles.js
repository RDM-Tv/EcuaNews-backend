// ─── ROLES Y PERMISOS DEL PANEL ADMINISTRATIVO ──────────────────────────────
// • ADMIN_TOKEN (Render) = superadministrador: puede todo.
// • ROLE_TOKENS (Render, opcional) = claves para otros roles, en formato JSON, cada clave de 12+ caracteres:
//       {"editor":"clave-larga-1","moderador":"clave-larga-2","comercial":"clave-larga-3","analista":"clave-larga-4"}
// Cada persona entra con la clave de su rol y solo ve y puede usar lo que ese rol permite. Las acciones sensibles
// (corregir, retirar, notificar, editar indicadores) quedan registradas en la tabla "auditoria".
const crypto = require('crypto');
const { supabase } = require('./db');

const PERMISOS = {
  superadmin: ['*'],
  editor:     ['ping', 'resumen', 'contenido', 'fuentes', 'probar', 'noticias', 'clasificar', 'retirar', 'reportes', 'duplicados', 'indicadores', 'notificar', 'control'],
  moderador:  ['ping', 'noticias', 'retirar', 'reportes', 'duplicados'],
  comercial:  ['ping', 'resumen', 'audiencia', 'publicidad'],
  analista:   ['ping', 'resumen', 'audiencia', 'contenido', 'fuentes', 'exportar', 'publicidad', 'control'],
};
const DESCRIPCION = {
  superadmin: 'Todo, incluida la seguridad y el sistema', editor: 'Noticias, clasificación, reportes, duplicados, indicadores y avisos',
  moderador: 'Revisar noticias, atender reportes y retirar contenido', comercial: 'Ver publicidad y audiencia',
  analista: 'Solo lectura de estadísticas y exportación',
};

function claves() {
  const lista = [];
  if (process.env.ADMIN_TOKEN) lista.push(['superadmin', String(process.env.ADMIN_TOKEN)]);
  try {
    const r = JSON.parse(process.env.ROLE_TOKENS || '{}');
    for (const [rol, tok] of Object.entries(r)) if (PERMISOS[rol] && rol !== 'superadmin' && String(tok).length >= 12) lista.push([rol, String(tok)]);
  } catch (e) { /* ROLE_TOKENS mal escrito: se ignora */ }
  return lista;
}
const h = s => crypto.createHash('sha256').update(String(s)).digest();
function identificar(dado) {
  let rol = null;
  for (const [r, t] of claves()) if (crypto.timingSafeEqual(h(dado), h(t)) && !rol) rol = r;   // se recorren todas, para no revelar cuál coincide por tiempo
  return rol;
}
const tiene = (rol, p) => { const l = PERMISOS[rol] || []; return l.includes('*') || l.includes(p); };

const intentos = new Map();   // ip -> {n, fin}
function demasiados(ip) { const c = intentos.get(ip); return c && Date.now() < c.fin && c.n >= 12; }
function fallo(ip) { const c = intentos.get(ip); if (!c || Date.now() > c.fin) intentos.set(ip, { n: 1, fin: Date.now() + 10 * 60000 }); else c.n++; }
setInterval(() => { const t = Date.now(); for (const [k, c] of intentos) if (t > c.fin) intentos.delete(k); }, 60000).unref();

// auth('noticias') → exige que el rol de quien entra tenga ese permiso
function auth(permiso = 'ping') {
  return (req, res, next) => {
    const ip = req.ip || 'x';
    if (!claves().length) return res.status(503).json({ ok: false, error: 'ADMIN_TOKEN no está configurado en Render' });
    if (demasiados(ip)) return res.status(429).json({ ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
    const rol = identificar(String(req.headers['x-admin-token'] || ''));
    if (!rol) { fallo(ip); return res.status(401).json({ ok: false, error: 'Clave incorrecta' }); }
    intentos.delete(ip);
    if (!tiene(rol, permiso)) return res.status(403).json({ ok: false, error: `Tu rol (${rol}) no tiene permiso para esto` });
    req.rol = rol;
    next();
  };
}

// Registro de acciones sensibles (si la tabla "auditoria" aún no existe, no se interrumpe nada)
async function auditar(req, accion, objetivo, detalle) {
  try {
    await supabase.from('auditoria').insert({ rol: req.rol || '?', accion, objetivo: String(objetivo || '').slice(0, 200), detalle: detalle ? JSON.stringify(detalle).slice(0, 500) : null, ip: req.ip || null });
  } catch (e) { /* best-effort */ }
}

module.exports = { auth, auditar, tiene, PERMISOS, DESCRIPCION, claves };
