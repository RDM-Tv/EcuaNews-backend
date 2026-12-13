// ─── PANEL ADMINISTRATIVO: noticias, clasificación, reportes, duplicados, indicadores, avisos, sistema y seguridad ──
const { supabase, diagnostico } = require('./db');
const { auth, auditar, PERMISOS, DESCRIPCION, claves, tiene } = require('./roles');
const { CATEGORIAS, CIUDADES, limpiarBusqueda, entero, idFuente, idNoticia } = require('./seguridad');
const { cityLabel, normalize } = require('./classifier');
const { getEstado } = require('./fetcher');
const { actualizarIndicadores } = require('./indicadores');
const { actualizarMercados, esClaveMercado } = require('./mercados');
const { resumirFuentes } = require('./monitor');

const COLS = 'id,titulo,resumen,url,img_url,fuente_id,fuente_nombre,ciudad,ciudad_label,categoria,tipo,publicado_en';

function registrarRutas(app) {
  // Quién soy y qué puedo hacer (lo usa el panel para mostrar solo las pestañas permitidas)
  app.get('/api/admin/yo', auth('ping'), (req, res) => {
    const todos = ['resumen', 'audiencia', 'contenido', 'fuentes', 'probar', 'publicidad', 'noticias', 'reportes', 'duplicados', 'indicadores', 'notificar', 'sistema', 'seguridad', 'exportar', 'clasificar', 'retirar'];
    res.json({ ok: true, rol: req.rol, descripcion: DESCRIPCION[req.rol], permisos: todos.filter(p => tiene(req.rol, p)) });
  });

  // ── Noticias ──
  app.get('/api/admin/noticias', auth('noticias'), async (req, res) => {
    let q = supabase.from('noticias').select(COLS, { count: 'exact' }).order('publicado_en', { ascending: false }).order('id', { ascending: true });
    const t = limpiarBusqueda(req.query.q), c = String(req.query.ciudad || ''), k = String(req.query.categoria || ''), f = idFuente(req.query.fuente);
    if (CIUDADES.has(c)) q = q.eq('ciudad', c); if (CATEGORIAS.has(k)) q = q.eq('categoria', k); if (f) q = q.eq('fuente_id', f);
    if (t) q = q.or(`titulo.ilike.%${t}%,resumen.ilike.%${t}%,fuente_nombre.ilike.%${t}%`);
    const off = entero(req.query.offset, 0, 0, 20000), lim = entero(req.query.limit, 30, 1, 100);
    const { data, error, count } = await q.range(off, off + lim - 1);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo consultar' });
    res.json({ ok: true, total: count, noticias: data || [] });
  });

  app.patch('/api/admin/noticias/:id', auth('clasificar'), async (req, res) => {
    const id = idNoticia(req.params.id); if (!id) return res.status(400).json({ ok: false, error: 'Identificador inválido' });
    const cambios = {}, { ciudad, categoria } = req.body || {};
    if (ciudad !== undefined) { if (!CIUDADES.has(ciudad)) return res.status(400).json({ ok: false, error: 'Ciudad inválida' }); cambios.ciudad = ciudad; cambios.ciudad_label = cityLabel(ciudad); }
    if (categoria !== undefined) { if (!CATEGORIAS.has(categoria)) return res.status(400).json({ ok: false, error: 'Categoría inválida' }); cambios.categoria = categoria; }
    if (!Object.keys(cambios).length) return res.status(400).json({ ok: false, error: 'Nada que cambiar' });
    const { error } = await supabase.from('noticias').update(cambios).eq('id', id);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo guardar' });
    await auditar(req, 'corregir_noticia', id, cambios);
    res.json({ ok: true });
  });

  app.delete('/api/admin/noticias/:id', auth('retirar'), async (req, res) => {
    const id = idNoticia(req.params.id); if (!id) return res.status(400).json({ ok: false, error: 'Identificador inválido' });
    const { error } = await supabase.from('noticias').delete().eq('id', id);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo retirar' });
    await auditar(req, 'retirar_noticia', id);
    res.json({ ok: true });
  });

  // ── Reportes de lectores ──
  app.get('/api/admin/reportes', auth('reportes'), async (req, res) => {
    const estado = ['pendiente', 'resuelto', 'descartado'].includes(req.query.estado) ? req.query.estado : 'pendiente';
    let { data, error } = await supabase.from('reportes').select('id,noticia_id,motivo,nota,estado,creado_en').eq('estado', estado).order('creado_en', { ascending: false }).limit(100);
    if (error) {   // la columna "estado" aún no existe (falta ejecutar el SQL)
      ({ data, error } = await supabase.from('reportes').select('id,noticia_id,motivo,nota,creado_en').order('creado_en', { ascending: false }).limit(100));
      if (error) return res.json({ ok: true, reportes: [], aviso: 'La tabla de reportes aún no existe. Ejecuta supabase_seguridad.sql.' });
    }
    const ids = [...new Set((data || []).map(r => r.noticia_id))];
    const titulos = {};
    if (ids.length) { const n = await supabase.from('noticias').select('id,titulo,url,fuente_nombre,ciudad,categoria').in('id', ids); (n.data || []).forEach(x => { titulos[x.id] = x; }); }
    res.json({ ok: true, reportes: (data || []).map(r => ({ ...r, noticia: titulos[r.noticia_id] || null })) });
  });

  app.post('/api/admin/reportes/:id', auth('reportes'), async (req, res) => {
    const id = entero(req.params.id, 0, 0, 1e12), estado = String(req.body?.estado || '');
    if (!id || !['resuelto', 'descartado'].includes(estado)) return res.status(400).json({ ok: false, error: 'Datos inválidos' });
    const { error } = await supabase.from('reportes').update({ estado, resuelto_por: req.rol, resuelto_en: new Date().toISOString() }).eq('id', id);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo actualizar (¿ejecutaste el SQL nuevo?)' });
    await auditar(req, 'atender_reporte', String(id), { estado });
    res.json({ ok: true });
  });

  // ── Duplicados: mismas notas publicadas por varios medios (mismo titular normalizado) ──
  app.get('/api/admin/duplicados', auth('duplicados'), async (req, res) => {
    const desde = new Date(Date.now() - 48 * 3600000).toISOString();
    const { data, error } = await supabase.from('noticias').select('id,titulo,url,fuente_nombre,ciudad_label,publicado_en').gte('publicado_en', desde).neq('tipo', 'youtube').order('publicado_en', { ascending: false }).order('id', { ascending: true }).limit(3000);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo consultar' });
    const clave = t => normalize(t).split(' ').filter(w => w.length > 3).slice(0, 7).join(' ');
    const grupos = new Map();
    for (const n of data || []) { const k = clave(n.titulo); if (k.split(' ').length < 4) continue; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(n); }
    const lista = [...grupos.values()].filter(g => g.length > 1).sort((x, y) => y.length - x.length);
    res.json({ ok: true, grupos: lista.slice(0, 40) });
  });

  // Actualización manual bajo demanda (la tarea diaria también se ejecuta desde index.js).
  app.post('/api/admin/indicadores/actualizar', auth('indicadores'), async (req, res) => {
    const r = await actualizarIndicadores();
    res.status(r.ok ? 200 : 503).json(r);
  });

  // ── Indicadores económicos (los que ve el público en Servicios → Economía) ──
  app.get('/api/admin/indicadores', auth('indicadores'), async (req, res) => {
    const { data, error } = await supabase.from('indicadores').select('clave,etiqueta,valor,unidad,nota,orden,actualizado_en').order('orden', { ascending: true });
    if (error) return res.json({ ok: true, indicadores: [], aviso: 'La tabla de indicadores aún no existe. Ejecuta supabase_seguridad.sql.' });
    res.json({ ok: true, indicadores: (data || []).filter(x => !esClaveMercado(x.clave)) });
  });
  // Mercados (cripto, metales, acciones): actualización manual bajo demanda.
  app.post('/api/admin/mercados/actualizar', auth('indicadores'), async (req, res) => {
    const r = await actualizarMercados({ historial: true });
    res.status(r.ok ? 200 : 503).json(r);
  });
  app.put('/api/admin/indicadores/:clave', auth('indicadores'), async (req, res) => {
    const clave = String(req.params.clave || '');
    const clavesPermitidas = new Set(['riesgo_pais','gasolina_extra','gasolina_ecopais','gasolina_super','diesel','sbu','canasta_basica','petroleo_wti','inflacion']);
    if (!clavesPermitidas.has(clave)) return res.status(400).json({ ok: false, error: 'Indicador no permitido' });
    const valor = String(req.body?.valor ?? '').trim(), nota = String(req.body?.nota ?? '').trim().replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 500);
    if (valor && (!/^-?\d{1,8}(?:[.,]\d{1,4})?$/.test(valor) || !Number.isFinite(Number(valor.replace(',', '.'))))) return res.status(400).json({ ok: false, error: 'El valor debe ser numérico (máximo 8 enteros y 4 decimales)' });
    const previo = await supabase.from('indicadores').select('unidad').eq('clave', clave).maybeSingle();
    const actualizado = new Date().toISOString();
    const { error } = await supabase.from('indicadores').update({ valor: valor ? valor.replace(',', '.') : null, nota: nota || null, actualizado_en: actualizado }).eq('clave', clave);
    if (error) return res.status(500).json({ ok: false, error: 'No se pudo guardar' });
    if (valor) { const h = await supabase.from('indicadores_historial').insert({ clave, valor: valor.replace(',', '.'), unidad: previo.data?.unidad || null, fuente: 'Edición administrativa', registrado_en: actualizado }); if (h.error && !/does not exist|schema cache/i.test(h.error.message || '')) console.warn('Historial indicador:', h.error.message); }
    await auditar(req, 'editar_indicador', clave, { valor, nota });
    res.json({ ok: true });
  });

  // ── Aviso push manual a los suscriptores ──
  app.post('/api/admin/notificar', auth('notificar'), async (req, res) => {
    const titulo = String(req.body?.titulo || '').trim().slice(0, 80), cuerpo = String(req.body?.cuerpo || '').trim().slice(0, 160);
    let url = String(req.body?.url || '').trim();
    if (!titulo || !cuerpo) return res.status(400).json({ ok: false, error: 'Escribe título y mensaje' });
    if (url) { try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw 0; url = u.href; } catch (e) { return res.status(400).json({ ok: false, error: 'El enlace no es válido' }); } }
    const ciudades = Array.isArray(req.body?.ciudades) ? req.body.ciudades.filter(c => CIUDADES.has(c)).slice(0, 12) : [];
    try {
      const r = await require('./push').enviarManual({ titulo, cuerpo, url, ciudades });
      await auditar(req, 'enviar_aviso', titulo, { ciudades, ...r });
      res.json({ ok: true, ...r });
    } catch (e) { res.status(500).json({ ok: false, error: 'No se pudo enviar' }); }
  });

  // ── Sistema y seguridad ──
  app.get('/api/admin/sistema', auth('sistema'), async (req, res) => {
    const cuenta = async (tabla, f) => { try { let q = supabase.from(tabla).select('*', { count: 'exact', head: true }); if (f) q = f(q); const r = await q; return r.error ? null : r.count; } catch (e) { return null; } };
    const hace24 = new Date(Date.now() - 864e5).toISOString();
    const [total, ult24, rep, subs] = await Promise.all([cuenta('noticias'), cuenta('noticias', q => q.gte('publicado_en', hace24)), cuenta('reportes', q => q.eq('estado', 'pendiente')), cuenta('push_subs')]);
    const monitor = resumirFuentes(getEstado() || []);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, version: require('../package.json').version, uptime_s: Math.floor(process.uptime()), escritura: diagnostico, noticias_total: total, noticias_24h: ult24, reportes_pendientes: rep, suscriptores_push: subs,
      fuentes_total: monitor.total, fuentes_con_falla: monitor.conteo.fallando + monitor.conteo.degradadas + monitor.conteo.desactualizadas,
      fuentes_monitor: monitor, node: process.version });
  });

  app.get('/api/admin/seguridad', auth('seguridad'), async (req, res) => {
    const { data, error } = await supabase.from('auditoria').select('id,creado_en,rol,accion,objetivo,detalle,ip').order('creado_en', { ascending: false }).limit(100);
    const configurados = claves().map(c => c[0]);
    res.json({ ok: true, roles: Object.keys(PERMISOS).map(r => ({ rol: r, descripcion: DESCRIPCION[r], clave_configurada: configurados.includes(r), permisos: PERMISOS[r] })), auditoria: error ? [] : (data || []), aviso: error ? 'La tabla de auditoría aún no existe. Ejecuta supabase_seguridad.sql.' : null });
  });
}

module.exports = { registrarRutas };
