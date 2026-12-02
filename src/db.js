// ─── CONEXIÓN ÚNICA A SUPABASE ──────────────────────────────────────────────
// El servidor ESCRIBE noticias, suscripciones y reportes. Para eso debe usar la clave secreta "service_role"
// (variable SUPABASE_SERVICE_KEY en Render), NO la clave pública "anon" (que cualquiera puede ver en /api/config).
// Si SUPABASE_SERVICE_KEY falta o es la equivocada, se usa la anon como antes y se avisa en el registro,
// así el sitio sigue funcionando mientras lo corriges.
const { createClient } = require('@supabase/supabase-js');

function rolDe(k) {
  try { return JSON.parse(Buffer.from(String(k).split('.')[1], 'base64').toString('utf8')).role || null; }
  catch (e) { return /^sb_secret_/.test(String(k)) ? 'service_role' : null; }
}

const clave = String(process.env.SUPABASE_SERVICE_KEY || '').trim();
const usaServicio = !!clave && rolDe(clave) === 'service_role';
const supabase = createClient(
  process.env.SUPABASE_URL,
  usaServicio ? clave : process.env.SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

if (usaServicio) console.log('🔐 Supabase: el servidor escribe con la clave service_role');
else console.warn('⚠️  Supabase: el servidor escribe con la clave pública (anon). Pon SUPABASE_SERVICE_KEY (service_role) en Render y luego ejecuta supabase_seguridad.sql');

module.exports = { supabase, usaServicio };
