// ─── CONEXIÓN ÚNICA A SUPABASE ──────────────────────────────────────────────
// El servidor ESCRIBE noticias, suscripciones y reportes. Para eso debe usar la clave secreta "service_role"
// (variable SUPABASE_SERVICE_KEY en Render), NO la clave pública "anon" (que cualquiera puede ver en /api/config).
// Si SUPABASE_SERVICE_KEY falta o es inválida, se usa la clave pública solo para lecturas
// sujetas a RLS. Las escrituras privilegiadas no funcionarán hasta configurar service_role.
const { createClient } = require('@supabase/supabase-js');

function rolDe(k) {
  try { return JSON.parse(Buffer.from(String(k).split('.')[1], 'base64').toString('utf8')).role || null; }
  catch (e) { return /^sb_secret_/.test(String(k)) ? 'service_role' : null; }
}

const clave = String(process.env.SUPABASE_SERVICE_KEY || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');   // sin comillas, espacios ni saltos de línea
const usaServicio = !!clave && rolDe(clave) === 'service_role';
const supabase = createClient(
  process.env.SUPABASE_URL,
  usaServicio ? clave : process.env.SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

// Diagnóstico visible en /api/health y en los registros de Render
let diagnostico;
if (usaServicio) diagnostico = 'service_role';
else if (!clave) diagnostico = 'FALTA la variable SUPABASE_SERVICE_KEY en Render';
else if (rolDe(clave) === 'anon') diagnostico = 'SUPABASE_SERVICE_KEY contiene la clave anon (publica): pega la service_role';
else diagnostico = 'SUPABASE_SERVICE_KEY no se reconoce como service_role (revisa que este completa, sin comillas)';

if (usaServicio) console.log('🔐 Supabase: el servidor escribe con la clave service_role');
else console.warn(`⚠️  Supabase: el servidor escribe con la clave publica (anon). Motivo: ${diagnostico}`);

module.exports = { supabase, usaServicio, diagnostico };
