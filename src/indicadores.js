// Actualización automática de indicadores económicos.
// Solo persiste valores cuando la fuente y el patrón esperado se verifican.
// Los indicadores sin extracción oficial fiable permanecen intactos (nunca se inventan).
const axios = require('axios');

const FUENTES = {
  riesgo_pais: 'https://contenido.bce.fin.ec/estadisticas-de-publicaciones-generales/',
  inflacion: 'https://www.ecuadorencifras.gob.ec/indice-de-precios-al-consumidor-ipc/',
  canasta_basica: 'https://www.ecuadorencifras.gob.ec/indice-de-precios-al-consumidor-ipc/',
  sbu: 'https://www.trabajo.gob.ec/despues-de-casi-una-decada-hay-consenso-gobierno-empleadores-y-trabajadores-acuerdan-fijar-el-salario-basico-unificado-de-2026-en-usd-482-no-hay-imposicion-hay-union/',
  sbu2027: 'https://www.trabajo.gob.ec/el-gobierno-de-daniel-noboa-acoge-el-pedido-de-los-trabajadores-el-salario-basico-subira-a-usd-500/',
  wti: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO',
};
const UA = 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0; +https://rdm-tv.github.io/EcuaNews/)';
async function pagina(url) {
  const r = await axios.get(url, { timeout: 18000, maxRedirects: 5, responseType: 'text', transformResponse: [x => x],
    headers: { 'User-Agent': UA, 'Accept-Language': 'es-EC,es;q=0.9' } });
  return String(r.data || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&aacute;/g,'á').replace(/&eacute;/g,'é')
    .replace(/&iacute;/g,'í').replace(/&oacute;/g,'ó').replace(/&uacute;/g,'ú').replace(/&ntilde;/g,'ñ').replace(/\s+/g, ' ').trim();
}
const num = s => String(s).replace(/\./g, '').replace(',', '.');
function fechaEcuador() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function extraerRiesgo(texto) {
  const m = /Riesgo\s+Pa[ií]s[\s\S]{0,1100}?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]{2,5}(?:,[0-9]{1,2})?)[\s\S]{0,180}?(\d{1,2}\s+[A-Za-zÁÉÍÓÚáéíóú]+\s+20\d{2})/i.exec(texto);
  return m ? { valor: num(m[1]), fecha: m[2] } : null;
}
function extraerInflacion(texto) {
  const m = /Variaci[oó]n\s+anual[\s\S]{0,180}?(-?\d{1,2}[,.]\d{1,2})\s*%?/i.exec(texto);
  return m ? num(m[1]) : null;
}
function extraerCanasta(texto) {
  const m = /(?:Canasta Familiar B[aá]sica(?: de Consumo)?|costo de la Canasta Familiar B[aá]sica)[\s\S]{0,260}?(?:USD\s*)?\$?\s*([0-9]{1,2}(?:\.[0-9]{3})*,[0-9]{2}|[0-9]{3,4}[,.][0-9]{2})/i.exec(texto);
  return m ? num(m[1]) : null;
}
function extraerSbu(texto) {
  const m = /Salario B[aá]sico Unificado[\s\S]{0,900}?USD\s*482(?:[,.]00)?/i.exec(texto);
  return m ? '482.00' : null;
}
function extraerSbu2027(texto) {
  return /Salario B[aá]sico Unificado[\s\S]{0,500}?USD\s*500(?:[,.]00)?/i.test(texto) ? '500.00' : null;
}
function extraerWti(csv) {
  const filas = String(csv || '').split(/\r?\n/).map(x => x.trim()).filter(x => /^20\d{2}-\d{2}-\d{2},(?:\d+(?:\.\d+)?|\.)$/.test(x) && !x.endsWith(', .'));
  if (!filas.length) return null;
  // FRED marca días sin cotización con punto; buscar el último dato numérico real.
  const fila = [...filas].reverse().find(x => !x.endsWith(', .'));
  if (!fila) return null;
  const [fecha, valor] = fila.split(',');
  return { valor, fecha };
}
async function actualizarIndicadores() {
  const { supabase, usaServicio } = require('./db');
  if (!usaServicio) return { ok: false, omitido: true, motivo: 'Se requiere SUPABASE_SERVICE_KEY service_role para la actualización automática.' };
  const resultados = [];
  const tareas = [
    ['riesgo_pais', FUENTES.riesgo_pais, extraerRiesgo, 'puntos', 'BCE · Riesgo país · publicación oficial'],
    ['inflacion', FUENTES.inflacion, extraerInflacion, '%', 'INEC · IPC · variación anual'],
    ['canasta_basica', FUENTES.canasta_basica, extraerCanasta, 'USD', 'INEC · Canasta Familiar Básica de Consumo'],
    ['sbu', FUENTES.sbu, extraerSbu, 'USD', 'Ministerio del Trabajo · SBU 2026'],
    ['petroleo_wti', FUENTES.wti, extraerWti, 'USD/barril', 'FRED · WTI Cushing · serie DCOILWTICO'],
  ];
  for (const [clave, url, extraer, unidad, fuente] of tareas) {
    try {
      let texto = await pagina(url);
      let dato = extraer(texto);
      if (clave === 'sbu' && fechaEcuador() >= '2027-01-01') {
        const texto2027 = await pagina(FUENTES.sbu2027);
        const nuevo = extraerSbu2027(texto2027);
        if (nuevo) { dato = nuevo; texto = texto2027; }
      }
      const valor = dato && typeof dato === 'object' ? dato.valor : dato;
      if (valor == null || !Number.isFinite(Number(valor))) { resultados.push({ clave, ok: false, motivo: 'No se encontró un valor verificable; se conserva el anterior.' }); continue; }
      const periodo = dato && typeof dato === 'object' && dato.fecha ? ` · Dato publicado: ${dato.fecha}` : '';
      const nota = `${fuente}${periodo} · Verificado: ${new Date().toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })} · ${url}`;
      const { error } = await supabase.from('indicadores').update({ valor: String(valor), unidad, nota, actualizado_en: new Date().toISOString() }).eq('clave', clave);
      if (error) throw error;
      resultados.push({ clave, ok: true, valor: String(valor) });
    } catch (e) { resultados.push({ clave, ok: false, motivo: String(e.message || e).slice(0, 180) }); }
  }
  // Combustibles y WTI no se sobreescriben sin un endpoint oficial/fiable y comprobable.
  for (const clave of ['gasolina_extra', 'gasolina_ecopais', 'gasolina_super', 'diesel'])
    resultados.push({ clave, ok: false, motivo: 'Pendiente de una fuente de datos estable; se conserva el valor existente.' });
  const ok = resultados.filter(x => x.ok).length;
  console.log(`📈 Indicadores automáticos: ${ok} actualizados / ${resultados.length} revisados`);
  return { ok: true, actualizados: ok, resultados };
}
module.exports = { actualizarIndicadores, extraerRiesgo, extraerInflacion, extraerCanasta, extraerSbu, extraerSbu2027, extraerWti, fechaEcuador };
