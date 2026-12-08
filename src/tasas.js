// Tasas de interés de Ecuador: hipotecario, cuentas de ahorro y depósitos a plazo fijo, por entidad.
// No existe una API pública con las tasas de cada banco: cada banco las publica en su tarifario (PDF) cada mes.
// Por eso los valores se cargan con su fuente y fecha (SQL inicial + panel admin) y la web muestra su antigüedad.
// Nada se inventa ni se completa por estimación.
const TIPOS = new Set(['hipotecario', 'ahorro', 'plazo_fijo']);
const TIPOS_TASA = new Set(['efectiva', 'nominal']);
const CATEGORIAS = new Set(['sistema', 'banco', 'cooperativa', 'publico']);
const DIAS_VIGENTE = 50; // las entidades publican cada mes; margen de 20 días

const limpio = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const decimal = v => { const t = String(v ?? '').trim().replace(',', '.'); if (!/^\d{1,2}(?:\.\d{1,3})?$/.test(t)) return null; const n = Number(t); return n >= 0 && n <= 40 ? n : null; };
const fechaIso = v => { const t = String(v ?? '').trim(); return /^20\d{2}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t + 'T12:00:00Z')) ? t : null; };
const urlHttps = v => { try { const u = new URL(String(v || '')); return u.protocol === 'https:' ? u.toString().slice(0, 300) : null; } catch (e) { return null; } };

// Valida y normaliza una fila enviada desde el panel. Devuelve { fila } o { error }.
function validarFila(b = {}) {
  const tipo = String(b.tipo || '');
  if (!TIPOS.has(tipo)) return { error: 'Tipo inválido (hipotecario, ahorro o plazo_fijo)' };
  const entidad = limpio(b.entidad, 60), producto = limpio(b.producto, 90);
  if (!entidad || !producto) return { error: 'Entidad y producto son obligatorios' };
  const tasa = decimal(b.tasa);
  if (tasa === null) return { error: 'La tasa debe ser un número entre 0 y 40 (máx. 3 decimales)' };
  let tasa_max = null;
  if (String(b.tasa_max ?? '').trim() !== '') { tasa_max = decimal(b.tasa_max); if (tasa_max === null || tasa_max < tasa) return { error: 'La tasa máxima debe ser un número igual o mayor que la tasa' }; }
  const fecha_dato = fechaIso(b.fecha_dato);
  if (!fecha_dato) return { error: 'La fecha del dato debe tener el formato AAAA-MM-DD' };
  const fuente_url = String(b.fuente_url || '').trim() ? urlHttps(b.fuente_url) : null;
  if (String(b.fuente_url || '').trim() && !fuente_url) return { error: 'La URL de la fuente debe empezar con https://' };
  const categoria_entidad = CATEGORIAS.has(b.categoria_entidad) ? b.categoria_entidad : 'banco';
  const tipo_tasa = TIPOS_TASA.has(b.tipo_tasa) ? b.tipo_tasa : 'efectiva';
  const orden = Math.max(0, Math.min(9999, Number.parseInt(b.orden, 10) || 100));
  return { fila: { tipo, categoria_entidad, entidad, producto, plazo: limpio(b.plazo, 40), tasa, tasa_max, tipo_tasa, condicion: limpio(b.condicion, 220) || null, fuente: limpio(b.fuente, 120) || null, fuente_url, fecha_dato, orden } };
}

function estadoFrescura(fecha, ahora = Date.now()) {
  const ts = Date.parse(String(fecha) + 'T12:00:00Z');
  if (!Number.isFinite(ts)) return { edad_dias: null, estado_frescura: 'sin_dato' };
  const edad = Math.max(0, Math.floor((ahora - ts) / 864e5));
  return { edad_dias: edad, estado_frescura: edad > DIAS_VIGENTE ? 'desactualizado' : 'vigente' };
}

function registrarRutas(app) {
  const { supabase } = require('./db');
  const { auth, auditar } = require('./roles');

  // Público: todas las tasas, ordenadas, con su antigüedad.
  app.get('/api/tasas', async (req, res) => {
    const { data, error } = await supabase.from('tasas_financieras').select('id,tipo,categoria_entidad,entidad,producto,plazo,tasa,tasa_max,tipo_tasa,condicion,fuente,fuente_url,fecha_dato,orden').order('orden', { ascending: true }).order('id', { ascending: true });
    if (error) return res.status(200).json({ ok: true, tasas: [], aviso: 'No se pudo leer la tabla tasas_financieras. Ejecuta supabase_mercados_tasas.sql en Supabase.', codigo: error.code || null });
    const tasas = (data || []).map(x => ({ ...x, tasa: Number(x.tasa), tasa_max: x.tasa_max === null ? null : Number(x.tasa_max), ...estadoFrescura(x.fecha_dato) }));
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600').json({ ok: true, tasas, total: tasas.length, consultado_en: new Date().toISOString() });
  });

  // Panel: lista completa
  app.get('/api/admin/tasas', auth('indicadores'), async (req, res) => {
    const { data, error } = await supabase.from('tasas_financieras').select('*').order('tipo', { ascending: true }).order('orden', { ascending: true }).order('id', { ascending: true });
    if (error) return res.json({ ok: true, tasas: [], aviso: 'La tabla tasas_financieras aún no existe. Ejecuta supabase_mercados_tasas.sql.' });
    res.json({ ok: true, tasas: (data || []).map(x => ({ ...x, ...estadoFrescura(x.fecha_dato) })) });
  });

  // Panel: crear (sin id) o editar (con id)
  app.put('/api/admin/tasas', auth('indicadores'), async (req, res) => {
    const v = validarFila(req.body || {});
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const id = Number.parseInt(req.body && req.body.id, 10);
    const fila = { ...v.fila, actualizado_en: new Date().toISOString() };
    const q = Number.isInteger(id) && id > 0 ? supabase.from('tasas_financieras').update(fila).eq('id', id).select('id') : supabase.from('tasas_financieras').insert(fila).select('id');
    const { data, error } = await q;
    if (error) return res.status(error.code === '23505' ? 409 : 500).json({ ok: false, error: error.code === '23505' ? 'Ya existe esa tasa (mismo tipo, entidad, producto y plazo): edítala en lugar de crearla' : 'No se pudo guardar la tasa' });
    await auditar(req, 'editar_tasa', `${fila.entidad} · ${fila.producto}`, { tasa: fila.tasa, fecha_dato: fila.fecha_dato });
    res.json({ ok: true, id: data && data[0] ? data[0].id : null });
  });

  // Panel: actualizar ahora los promedios oficiales del BCE
  app.post('/api/admin/tasas/actualizar-bce', auth('indicadores'), async (req, res) => {
    const r = await require('./tasas_bce').actualizarTasasBce();
    res.status(r.ok ? 200 : 502).json(r);
  });

  app.delete('/api/admin/tasas/:id', auth('indicadores'), async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, error: 'Identificador inválido' });
    const { error } = await supabase.from('tasas_financieras').delete().eq('id', id);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo eliminar' });
    await auditar(req, 'eliminar_tasa', String(id), null);
    res.json({ ok: true });
  });
}

module.exports = { registrarRutas, validarFila, estadoFrescura, DIAS_VIGENTE };
