'use strict';
// ─── Relleno histórico de la canasta desde los boletines técnicos del INEC (PDF) ─────────────────────────────────
// El INEC publica cada mes BOLETIN_TECNICO_IPC_<año>_<mes>.pdf. De ahí se lee el costo mensual de la canasta y se guarda en el historial.
// Hasta junio de 2026: CFB (1982). Desde julio de 2026: CFBC. NO se mezclan: cada punto lleva su rótulo.
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const urlBoletin = (y, m) => `https://www.ecuadorencifras.gob.ec/documentos/web-inec/Inflacion/${y}/${MESES[m - 1]}/BOLETIN_TECNICO_IPC_${y}_${String(m).padStart(2, '0')}.pdf`;
const num = s => Number(String(s).replace(/\./g, '').replace(',', '.'));
const limpiar = t => String(t || '').replace(/([A-Za-záéíóúñ])-\s*([a-záéíóúñ])/g, '$1$2').replace(/\s+/g, ' ');   // "Bá-sica" → "Básica"

// → { valor, metodo: 'CFB' | 'CFBC' } o null
function extraerCanastaBoletin(texto) {
  const t = limpiar(texto);
  let m = /Canasta B[aá]sica familiar en [A-Za-záéíóú]+ de 20\d{2} cost[oó] USD\s*([\d.]+,\d{2})/i.exec(t);
  if (m && num(m[1]) > 500 && num(m[1]) < 1500) return { valor: num(m[1]), metodo: 'CFB' };
  m = /Canasta Familiar B[aá]sica de Consumo[^.]{0,260}?(?:USD|\$)\s*([\d.]+,\d{2})/i.exec(t);
  if (m && num(m[1]) > 500 && num(m[1]) < 1500) return { valor: num(m[1]), metodo: 'CFBC' };
  return null;
}
const finMes = (y, m) => new Date(Date.UTC(y, m, 0, 17)).toISOString();
const ROTULO = { CFB: 'INEC · CFB (metodología anterior)', CFBC: 'INEC · CFBC (desde julio 2026)' };

// Rellena los meses de los últimos `meses` que aún no tengan punto de canasta. Devuelve un resumen.
async function rellenarCanasta({ supabase, axios, ahora = Date.now(), meses = 14, conocidos = [] }) {
  let pdf; try { pdf = require('pdf-parse'); } catch (e) { return { ok: false, motivo: 'Falta la dependencia pdf-parse (npm install).' }; }
  const hoy = new Date(ahora), res = { ok: true, agregados: [], omitidos: [], errores: [] };
  const { data: ya } = await supabase.from('indicadores_historial').select('registrado_en').eq('clave', 'canasta_basica').limit(2000);
  const tiene = new Set([...(ya || []).map(r => String(r.registrado_en).slice(0, 7)), ...conocidos]);
  for (let k = 1; k <= meses; k++) {
    const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - k, 1)), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const clave = `${y}-${String(m).padStart(2, '0')}`;
    if (tiene.has(clave)) { res.omitidos.push(clave); continue; }
    try {
      const r = await axios.get(urlBoletin(y, m), { responseType: 'arraybuffer', timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0)' } });
      const texto = (await pdf(Buffer.from(r.data))).text;
      const c = extraerCanastaBoletin(texto);
      if (!c) { res.errores.push({ mes: clave, motivo: 'No se halló el costo de la canasta en el boletín' }); continue; }
      const { error } = await supabase.from('indicadores_historial').insert({ clave: 'canasta_basica', valor: String(c.valor), unidad: 'USD', fuente: ROTULO[c.metodo], registrado_en: finMes(y, m) });
      if (error) { res.errores.push({ mes: clave, motivo: error.message }); continue; }
      res.agregados.push({ mes: clave, valor: c.valor, metodo: c.metodo });
    } catch (e) { res.errores.push({ mes: clave, motivo: String(e.message || e).slice(0, 100) }); }
  }
  return res;
}
module.exports = { urlBoletin, extraerCanastaBoletin, rellenarCanasta, finMes };
