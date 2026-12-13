// ─── ALERTAS DE ÚLTIMA HORA (Web Push) ──────────────────────────────────────
// Envía notificaciones push a quienes activaron 🔔 en la web/app.
// Una noticia es "última hora" si:
//   A) su titular contiene una palabra clave de emergencia (sismo, apagón, cierre vial…), o
//   B) 3 o más medios distintos publican sobre el mismo hecho (titulares parecidos).
// Cada hecho se avisa UNA sola vez. Máximo 3 alertas por ciclo (cada 15 min).
//
// CONFIGURACIÓN: variable en Render  VAPID_PRIVATE_KEY  (la clave pública va aquí abajo).

const webpush = require('web-push');
const { limitador, endpointPushValido, b64url, CATEGORIAS, CIUDADES } = require('./seguridad');
const { normalizarPrefs, coincide } = require('./alertas_config');

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BLng9s1ZuhpVkUXWzg8_XlLzbZHE3_dSUTK36Q3MPUjvsSp8wnpTdk7G0Y2_H5StAlWaAHOBJyi2tmJ0lY96osM';
const { supabase } = require('./db');
const activo = !!process.env.VAPID_PRIVATE_KEY;
if (activo) webpush.setVapidDetails('https://rdm-tv.github.io/EcuaNews/', VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

const VENTANA_HORAS = 3;
const MAX_ALERTAS_POR_CICLO = 3;
const MIN_MEDIOS = 3;

// ── Criterios ────────────────────────────────────────────────────────────────
const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

const KEYWORDS = new RegExp('\\b(' + [
  'sismo', 'sismos', 'temblor', 'terremoto', 'tsunami', 'erupcion', 'alerta', 'emergencia',
  'cierre vial', 'via cerrada', 'vias cerradas', 'cierran la via', 'apagon', 'apagones',
  'corte de luz', 'cortes de luz', 'incendio', 'deslave', 'derrumbe', 'inundacion', 'desbordamiento',
  'evacuacion', 'evacuan', 'explosion', 'atentado', 'balacera', 'estado de excepcion', 'toque de queda', 'paro nacional',
].join('|') + ')\\b');

const STOP = new Set('para como esta este esto estos estas desde hasta entre sobre tras segun luego aunque porque cuando donde tambien tiene tienen sera seran fue fueron han hay ante bajo cada otro otra otros otras mas menos muy ecuador ecuatoriano ecuatoriana'.split(' '));
const tokens = t => new Set(norm(t).split(' ').filter(w => w.length >= 4 && !STOP.has(w)));

function similares(a, b) {
  let comunes = 0;
  for (const w of a) if (b.has(w)) comunes++;
  return comunes >= 3 && comunes / Math.min(a.size, b.size) >= 0.5;
}

function esClaveUrgente(titulo) { return KEYWORDS.test(norm(titulo)); }

// Agrupa noticias que hablan del mismo hecho
function agrupar(noticias) {
  const grupos = [];
  for (const n of noticias) {
    const tk = tokens(n.titulo);
    const g = grupos.find(g => g.miembros.some(m => similares(tk, m.tk)));
    if (g) g.miembros.push({ n, tk });
    else grupos.push({ miembros: [{ n, tk }] });
  }
  return grupos.map(g => g.miembros.map(m => m.n));
}

// Decide qué grupos merecen alerta (ignora los que ya se avisaron)
function evaluar(noticias, notificadas) {
  const alertas = [];
  for (const grupo of agrupar(noticias)) {
    if (grupo.some(n => notificadas.has(n.id))) continue;               // ya avisado
    const medios = new Set(grupo.map(n => n.fuente_id)).size;
    const clave = grupo.find(n => esClaveUrgente(n.titulo));
    if (!clave && medios < MIN_MEDIOS) continue;
    const rep = clave || grupo[0];
    alertas.push({ rep, grupo, medios, motivo: clave ? 'palabra clave' : `${medios} medios` });
  }
  return alertas;
}

// ── Envío ────────────────────────────────────────────────────────────────────
const notificadas = new Set();
const avisadasPalabra = new Set();   // dispositivo|noticia ya avisada por palabra clave
let primed = false;

async function enviarA(sub, payload) {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload));
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) {
      await supabase.from('push_subs').delete().eq('endpoint', sub.endpoint);   // suscripción caducada
    } else {
      console.error('🔔 push:', e.statusCode || '', (e.body || e.message || '').toString().slice(0, 120));
    }
    return false;
  }
}

async function enviarAlertasUrgentes() {
  if (!activo) return;
  const desde = new Date(Date.now() - VENTANA_HORAS * 3600 * 1000).toISOString();
  const { data, error } = await supabase
    .from('noticias')
    .select('id,titulo,url,ciudad,ciudad_label,categoria,fuente_id,fuente_nombre,tipo,publicado_en')
    .gte('publicado_en', desde)
    .neq('tipo', 'youtube')
    .neq('categoria', 'internacional')   // un sismo en otro país no es alerta para Ecuador
    .order('publicado_en', { ascending: false })
    .limit(300);
  if (error) { console.error('🔔 Supabase:', error.message); return; }
  const noticias = data || [];

  // Primer ciclo tras arrancar: solo memoriza lo existente
  if (!primed) {
    primed = true;
    noticias.forEach(n => notificadas.add(n.id));
    console.log(`🔔 Alertas listas (${noticias.length} noticias memorizadas)`);
    return;
  }

  const alertas = evaluar(noticias, notificadas).slice(0, MAX_ALERTAS_POR_CICLO);
  // Memoriza todo lo visto para no reevaluar; los grupos que aún no califican se reevalúan igual
  alertas.forEach(a => a.grupo.forEach(n => notificadas.add(n.id)));

  let { data: subs, error: e2 } = await supabase.from('push_subs').select('endpoint,p256dh,auth,ciudades,categorias,prefs');
  if (e2 && /prefs/i.test(e2.message)) ({ data: subs, error: e2 } = await supabase.from('push_subs').select('endpoint,p256dh,auth,ciudades,categorias'));   // aún sin supabase_v45.sql
  if (e2 && /categorias/i.test(e2.message)) ({ data: subs, error: e2 } = await supabase.from('push_subs').select('endpoint,p256dh,auth,ciudades'));   // aún sin la columna de temas
  if (e2) { console.error('🔔 push_subs:', e2.message); return; }
  if (!subs?.length) { if (alertas.length) console.log(`🔔 ${alertas.length} alertas, sin suscriptores`); return; }

  let enviadas = 0;
  for (const a of alertas) {
    const n = a.rep;
    const payload = {
      title: '🚨 Última hora — ' + (n.ciudad_label || 'Ecuador'),
      body: n.titulo,
      url: n.url,
      tag: 'ultima-hora-' + n.id,
    };
    const destino = subs.filter(s =>
      (!s.ciudades?.length || !n.ciudad || n.ciudad === 'nacional' || s.ciudades.includes(n.ciudad)) &&
      (!s.categorias?.length || !n.categoria || n.categoria === 'general' || s.categorias.includes(n.categoria)) &&
      (!s.prefs || !!coincide(s.prefs, n, a.medios)));   // v4.5: tipos, provincias, palabras clave y magnitud mínima elegidos por el lector
    const res = await Promise.all(destino.map(s => enviarA(s, payload)));
    enviadas += res.filter(Boolean).length;
    console.log(`🔔 Alerta (${a.motivo}): "${n.titulo.slice(0, 70)}" → ${destino.length} dispositivos`);
  }

  // Palabras clave propias: avisan aunque solo un medio publique la nota (máx. 2 por dispositivo y ciclo)
  const conPalabras = subs.filter(s => s.prefs && s.prefs.palabras && s.prefs.palabras.length);
  for (const s of conPalabras) {
    let enviadasSub = 0;
    for (const grupo of agrupar(noticias)) {
      if (enviadasSub >= 2) break;
      const rep = grupo[0], clave = s.endpoint.slice(-24) + '|' + rep.id;
      if (avisadasPalabra.has(clave) || grupo.some(n => avisadasPalabra.has(s.endpoint.slice(-24) + '|' + n.id))) continue;
      const c = coincide({ palabras: s.prefs.palabras, provincias: s.prefs.provincias }, rep, grupo.length);
      if (!c || c.motivo !== 'palabra clave') continue;
      grupo.forEach(n => avisadasPalabra.add(s.endpoint.slice(-24) + '|' + n.id));
      if (await enviarA(s, { title: '🔔 Tu seguimiento — ' + (rep.ciudad_label || 'Ecuador'), body: rep.titulo, url: rep.url, tag: 'seg-' + rep.id })) { enviadas++; enviadasSub++; }
    }
  }
  if (avisadasPalabra.size > 5000) avisadasPalabra.clear();
  if (enviadas) console.log(`🔔 Push: ${enviadas} notificaciones enviadas`);
}

// Aviso manual desde el panel administrativo
async function enviarManual({ titulo, cuerpo, url, ciudades }) {
  const { data: subs, error } = await supabase.from('push_subs').select('endpoint,p256dh,auth,ciudades');
  if (error) throw new Error(error.message);
  const destino = (subs || []).filter(s => !ciudades?.length || !s.ciudades?.length || s.ciudades.some(c => ciudades.includes(c)));
  const payload = { title: titulo, body: cuerpo, url: url || 'https://rdm-tv.github.io/EcuaNews/', tag: 'aviso-' + Date.now() };
  let enviadas = 0;
  for (let i = 0; i < destino.length; i += 50) enviadas += (await Promise.all(destino.slice(i, i + 50).map(s => enviarA(s, payload)))).filter(Boolean).length;
  return { dispositivos: destino.length, enviadas };
}

// ── Rutas API ────────────────────────────────────────────────────────────────
function registrarRutas(app) {
  app.get('/api/push/key', (req, res) => res.json({ ok: true, publicKey: VAPID_PUBLIC_KEY, activo }));

  const limSub = limitador({ nombre: 'push-sub', max: 20, ms: 3600000 });

  app.post('/api/push/subscribe', limSub, async (req, res) => {
    try {
      const { subscription, ciudades, categorias, prefs } = req.body || {};
      const k = subscription?.keys || {};
      if (!endpointPushValido(subscription?.endpoint) || !b64url(k.p256dh, 200) || !b64url(k.auth, 100))
        return res.status(400).json({ ok: false, error: 'Suscripción inválida' });
      const lista = Array.isArray(ciudades) ? [...new Set(ciudades.map(String).filter(c => CIUDADES.has(c)))].slice(0, 12) : [];
      const temas = Array.isArray(categorias) ? [...new Set(categorias.map(String).filter(c => CATEGORIAS.has(c)))].slice(0, 12) : [];
      const fila = { endpoint: subscription.endpoint, p256dh: k.p256dh, auth: k.auth, ciudades: lista };
      let { error } = await supabase.from('push_subs').upsert({ ...fila, categorias: temas }, { onConflict: 'endpoint' });
      if (error && /categorias/i.test(error.message)) ({ error } = await supabase.from('push_subs').upsert(fila, { onConflict: 'endpoint' }));   // columna de temas aún no creada
      if (!error && prefs) { const r = await supabase.from('push_subs').update({ prefs: normalizarPrefs(prefs) }).eq('endpoint', subscription.endpoint); if (r.error && !/prefs/i.test(r.error.message)) console.error('🔔 prefs:', r.error.message); }   // columna prefs: ver supabase_v45.sql
      if (error) return res.status(500).json({ ok: false, error: 'No se pudo guardar la suscripción' });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ ok: false, error: 'Error interno' }); }
  });

  // Cambiar las preferencias de un dispositivo ya suscrito (tipos, provincias, palabras clave, magnitud mínima)
  app.post('/api/push/prefs', limSub, async (req, res) => {
    try {
      const { endpoint, prefs } = req.body || {};
      if (!endpointPushValido(endpoint)) return res.status(400).json({ ok: false, error: 'Suscripción inválida' });
      const { error } = await supabase.from('push_subs').update({ prefs: normalizarPrefs(prefs) }).eq('endpoint', endpoint);
      if (error) return res.status(/prefs/i.test(error.message) ? 501 : 500).json({ ok: false, error: /prefs/i.test(error.message) ? 'Falta ejecutar supabase_v45.sql (columna prefs)' : 'No se pudo guardar' });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ ok: false, error: 'Error interno' }); }
  });

  app.post('/api/push/unsubscribe', limSub, async (req, res) => {
    const { endpoint } = req.body || {};
    if (!endpointPushValido(endpoint)) return res.status(400).json({ ok: false });
    await supabase.from('push_subs').delete().eq('endpoint', endpoint);
    res.json({ ok: true });
  });

  // Envía una notificación de prueba SOLO al dispositivo que la pide
  app.post('/api/push/test', limitador({ nombre: 'push-test', max: 5, ms: 3600000 }), async (req, res) => {
    if (!activo) return res.status(503).json({ ok: false, error: 'VAPID_PRIVATE_KEY no configurada' });
    const { endpoint } = req.body || {};
    if (!endpointPushValido(endpoint)) return res.status(400).json({ ok: false, error: 'Suscripción inválida' });
    const { data } = await supabase.from('push_subs').select('endpoint,p256dh,auth').eq('endpoint', endpoint).single();
    if (!data) return res.status(404).json({ ok: false, error: 'Suscripción no encontrada' });
    const ok = await enviarA(data, { title: '✅ Alertas activadas', body: 'Recibirás las noticias de última hora de EcuaNews.', url: 'https://rdm-tv.github.io/EcuaNews/', tag: 'prueba' });
    res.json({ ok });
  });
}

module.exports = { enviarAlertasUrgentes, enviarManual, registrarRutas, evaluar, agrupar, esClaveUrgente };
