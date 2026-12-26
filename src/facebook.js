// ─── PUBLICACIÓN AUTOMÁTICA EN LA PÁGINA DE FACEBOOK ─────────────────────────
// Publica el titular + enlace a la página /n/:id de EcuaNews (Facebook toma de ahí la vista previa).
// Variables en Render:  FB_PAGE_ID  y  FB_PAGE_TOKEN  (token de PÁGINA, no de usuario).
// Sin ellas no hace nada. No guarda estado: antes de publicar lee lo último de la Página,
// así que un reinicio de Render no repite noticias ni se salta los límites.

const MAX_POR_DIA = 8;          // en las últimas 24 horas
const ESPERA_MIN = 110;         // minutos mínimos entre publicaciones
const HORA_INICIO = 6, HORA_FIN = 22;   // hora de Ecuador
const VENTANA_HORAS = 3;        // solo noticias recientes

const API = 'https://graph.facebook.com/v27.0';

const env = k => String(process.env[k] || '').trim();
const base = () => (env('PUBLIC_API_URL') || env('RENDER_EXTERNAL_URL')).replace(/\/+$/, '');
const horaEcuador = ahora => (new Date(ahora).getUTCHours() + 19) % 24;   // UTC-5, sin horario de verano

async function graph(ruta, params, method = 'GET') {
  const q = new URLSearchParams({ ...params, access_token: env('FB_PAGE_TOKEN') });
  const url = `${API}/${ruta}`;
  const res = method === 'GET'
    ? await fetch(`${url}?${q}`, { signal: AbortSignal.timeout(15000) })
    : await fetch(url, { method, body: q, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Facebook ${res.status}: ${data.error?.message || 'respuesta no válida'}`);
  return data;
}

async function postToFacebook({ db, soloAlertas, ahora = Date.now() } = {}) {
  const pagina = env('FB_PAGE_ID');
  if (!pagina || !env('FB_PAGE_TOKEN')) return 'sin configurar';
  if (!base()) { console.error('Facebook: falta PUBLIC_API_URL (la URL del backend)'); return 'sin url'; }
  const hora = horaEcuador(ahora);
  if (hora < HORA_INICIO || hora >= HORA_FIN) return 'fuera de horario';

  const previas = (await graph(`${pagina}/published_posts`, { fields: 'message,created_time', limit: '50' })).data || [];
  const edades = previas.map(p => ahora - Date.parse(p.created_time));
  if (edades.some(e => e < ESPERA_MIN * 60000)) return 'en espera';
  if (edades.filter(e => e < 24 * 3600000).length >= MAX_POR_DIA) return 'límite diario';

  db = db || require('./db').supabase;
  soloAlertas = soloAlertas || require('./feeds.config').SOLO_ALERTAS;
  const { data, error } = await db
    .from('noticias')
    .select('id,titulo,ciudad_label,fuente_id,fuente_nombre,publicado_en')
    .gte('publicado_en', new Date(ahora - VENTANA_HORAS * 3600000).toISOString())
    .order('publicado_en', { ascending: false })
    .limit(100);
  if (error) { console.error('Facebook/Supabase:', error.message); return 'error bd'; }

  const yaPublicado = t => previas.some(p => String(p.message || '').includes(t));
  const n = (data || []).find(x => x.titulo && !soloAlertas.includes(x.fuente_id) && !yaPublicado(x.titulo.trim()));
  if (!n) return 'nada nuevo';

  await graph(`${pagina}/feed`, {
    message: `${n.titulo.trim()}\n\n📍 ${n.ciudad_label || 'Nacional'} · ${n.fuente_nombre}`,
    link: `${base()}/n/${encodeURIComponent(n.id)}`,
  }, 'POST');
  console.log('📘 Facebook: 1 publicación');
  return 'publicado';
}

module.exports = { postToFacebook };
