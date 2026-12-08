// Promedios y topes oficiales del Banco Central del Ecuador (se actualizan solos cada mes).
// Fuente: página pública del BCE con las tasas vigentes (hipotecario: inmobiliario, VIP y VIS; ahorro y plazo fijo).
// Si el formato cambia o falta algún dato, NO se escribe nada: se conserva lo anterior y se avisa en el registro.
const axios = require('axios');

const URL_BCE = 'https://contenido.bce.fin.ec/documentos/Estadisticas/SectorMonFin/TasasInteres/Indice.htm';
const ENTIDAD = 'Sistema financiero (BCE)';
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const NOMBRE_MES = m => m.charAt(0) + m.slice(1).toLowerCase();

const sinAcentos = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ENT = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
function aLineas(html) {
  return String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(td|th|tr|p|div|li|h\d)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, m => ENT[m])
    .split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const norm = s => sinAcentos(s).toUpperCase().replace(/[*]+/g, '').trim();
const esNumero = s => /^\d{1,2},\d{1,2}$/.test(String(s).trim());
const aNumero = s => Number(String(s).trim().replace(',', '.'));

// Devuelve { mes, anio, max, ref, pas, plazo } o null si falta algo.
function parsearBce(html) {
  const lineas = aLineas(html);
  if (lineas.length < 20) return null;
  let sec = 'max';
  const out = { max: {}, ref: {}, pas: {}, plazo: {} };
  const cabeceraMes = lineas.map(norm).join(' ').match(new RegExp(`(${MESES.join('|')})\\s+(20\\d{2})`));
  if (!cabeceraMes) return null;
  const siguienteNumero = i => { for (let k = i + 1; k <= i + 3 && k < lineas.length; k++) if (esNumero(lineas[k])) return aNumero(lineas[k]); return null; };
  for (let i = 0; i < lineas.length; i++) {
    const n = norm(lineas[i]);
    if (n.includes('ACTIVAS EFECTIVAS REFERENCIALES')) { sec = 'ref'; continue; }
    if (n.includes('PASIVAS EFECTIVAS PROMEDIO POR INSTRUMENTO')) { sec = 'pas'; continue; }
    if (n.includes('PASIVAS EFECTIVAS REFERENCIALES POR PLAZO')) { sec = 'plazo'; continue; }
    if (n.includes('OTRAS TASAS REFERENCIALES')) { sec = 'otras'; continue; }
    const etiqueta = n.replace(/\d+$/, '').trim();   // quita la nota al pie ("Inmobiliario3")
    if (sec === 'max' || sec === 'ref') {
      const k = etiqueta === 'INMOBILIARIO' ? 'inmobiliario' : etiqueta === 'VIVIENDA DE INTERES PUBLICO' ? 'vip' : etiqueta === 'VIVIENDA DE INTERES SOCIAL' ? 'vis' : null;
      if (k && out[sec][k] === undefined) { const v = siguienteNumero(i); if (v !== null) out[sec][k] = v; }
    } else if (sec === 'pas') {
      const k = etiqueta === 'DEPOSITOS A PLAZO' ? 'plazo' : etiqueta === 'DEPOSITOS DE AHORRO' ? 'ahorro' : null;
      if (k && out.pas[k] === undefined) { const v = siguienteNumero(i); if (v !== null) out.pas[k] = v; }
    } else if (sec === 'plazo') {
      const m = n.match(/^PLAZO (\d+)-(\d+)$/) || (n.match(/^PLAZO 361 Y MAS$/) ? ['', '361', 'mas'] : null);
      if (m) { const v = siguienteNumero(i); if (v !== null && out.plazo[`${m[1]}-${m[2]}`] === undefined) out.plazo[`${m[1]}-${m[2]}`] = v; }
    }
  }
  const faltan = [];
  ['inmobiliario', 'vip', 'vis'].forEach(k => { if (out.max[k] === undefined) faltan.push('max.' + k); if (out.ref[k] === undefined) faltan.push('ref.' + k); });
  ['plazo', 'ahorro'].forEach(k => { if (out.pas[k] === undefined) faltan.push('pas.' + k); });
  ['30-60', '61-90', '91-120', '121-180', '181-360', '361-mas'].forEach(k => { if (out.plazo[k] === undefined) faltan.push('plazo.' + k); });
  if (faltan.length) return { error: 'Faltan datos: ' + faltan.join(', ') };
  const idx = MESES.indexOf(cabeceraMes[1]);
  return { mes: idx + 1, mesNombre: NOMBRE_MES(cabeceraMes[1]), anio: Number(cabeceraMes[2]), ...out };
}

// Filas para la tabla tasas_financieras (mismas claves que el SQL inicial, así reemplazan el mes anterior).
function filasBce(p) {
  const fecha_dato = `${p.anio}-${String(p.mes).padStart(2, '0')}-01`;
  const fuente = `Banco Central del Ecuador · tasas de ${p.mesNombre.toLowerCase()} ${p.anio}`;
  const base = { categoria_entidad: 'sistema', entidad: ENTIDAD, tipo_tasa: 'efectiva', fuente, fuente_url: URL_BCE, fecha_dato, plazo: '', tasa_max: null, condicion: null };
  const r = [];
  r.push({ ...base, tipo: 'hipotecario', producto: 'Inmobiliario (referencial / máxima)', tasa: p.ref.inmobiliario, tasa_max: p.max.inmobiliario, condicion: 'Referencial = promedio ponderado del mes; máxima = tope legal vigente', orden: 10 });
  r.push({ ...base, tipo: 'hipotecario', producto: 'Vivienda de Interés Público (VIP)', tasa: p.ref.vip, tasa_max: p.max.vip, condicion: 'Tasa subsidiada para vivienda de interés público', orden: 11 });
  r.push({ ...base, tipo: 'hipotecario', producto: 'Vivienda de Interés Social (VIS)', tasa: p.ref.vis, tasa_max: p.max.vis, condicion: 'Tasa subsidiada para vivienda de interés social', orden: 12 });
  r.push({ ...base, tipo: 'ahorro', producto: 'Depósitos de ahorro (promedio)', tasa: p.pas.ahorro, condicion: 'Promedio ponderado del sistema financiero', orden: 10 });
  r.push({ ...base, tipo: 'plazo_fijo', producto: 'Depósitos a plazo (promedio general)', tasa: p.pas.plazo, condicion: 'Tasa pasiva referencial', orden: 10 });
  const ETQ = { '30-60': '30 a 60 días', '61-90': '61 a 90 días', '91-120': '91 a 120 días', '121-180': '121 a 180 días', '181-360': '181 a 360 días', '361-mas': '361 días o más' };
  Object.keys(ETQ).forEach((k, i) => r.push({ ...base, tipo: 'plazo_fijo', producto: 'Depósito a plazo', plazo: ETQ[k], tasa: p.plazo[k], orden: 11 + i }));
  return r;
}

async function actualizarTasasBce() {
  const { supabase, usaServicio } = require('./db');
  if (!usaServicio) return { ok: false, omitido: true, motivo: 'Se requiere SUPABASE_SERVICE_KEY (service_role).' };
  let html;
  try { html = (await axios.get(URL_BCE, { timeout: 20000, responseType: 'text', transformResponse: [x => x], headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0)' } })).data; }
  catch (e) { return { ok: false, motivo: 'No se pudo leer la página del BCE: ' + String(e.message || e).slice(0, 120) }; }
  const p = parsearBce(html);
  if (!p || p.error) return { ok: false, motivo: (p && p.error) || 'El formato de la página del BCE cambió; se conservan los datos anteriores.' };
  const filas = filasBce(p).map(f => ({ ...f, actualizado_en: new Date().toISOString() }));
  const { error } = await supabase.from('tasas_financieras').upsert(filas, { onConflict: 'tipo,entidad,producto,plazo' });
  if (error) return { ok: false, motivo: 'No se pudo guardar: ' + error.message };
  console.log(`🏦 Tasas BCE ${p.mesNombre} ${p.anio}: ${filas.length} filas actualizadas`);
  return { ok: true, mes: `${p.mesNombre} ${p.anio}`, filas: filas.length };
}

module.exports = { URL_BCE, parsearBce, filasBce, actualizarTasasBce, aLineas };
