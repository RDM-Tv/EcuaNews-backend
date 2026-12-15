// Actualización automática de indicadores económicos.
// Solo persiste valores cuando la fuente y el patrón esperado se verifican.
// Los indicadores sin extracción oficial fiable permanecen intactos (nunca se inventan).
const axios = require('axios');
let actualizacionEnCurso = null;
const FUENTES = {
riesgo_pais: 'https://contenido.bce.fin.ec/estadisticas-de-publicaciones-generales/',
inflacion: 'https://www.ecuadorencifras.gob.ec/indice-de-precios-al-consumidor-ipc/',
canasta_basica: 'https://www.ecuadorencifras.gob.ec/canasta-familiar-basica-de-consumo-cfbc/',
sbu: 'https://www.trabajo.gob.ec/despues-de-casi-una-decada-hay-consenso-gobierno-empleadores-y-trabajadores-acuerdan-fijar-el-salario-basico-unificado-de-2026-en-usd-482-no-hay-imposicion-hay-union/',
sbu2027: 'https://www.trabajo.gob.ec/el-gobierno-de-daniel-noboa-acoge-el-pedido-de-los-trabajadores-el-salario-basico-subira-a-usd-500/',
wti: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO',
combustibles: 'https://precios.ec/gasolina/',
inflacion_alt: 'https://tagline-soluciones.com/indicadores/inflacion/',
canasta_alt: 'https://tagline-soluciones.com/indicadores/canasta-basica/',
};
const UA = 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0; +https://rdm-tv.github.io/EcuaNews/)';
async function pagina(url) {
const r = await axios.get(url, {  timeout: 18000, maxRedirects: 5, responseType: 'text', transformResponse: [x => x],
headers: { 'User-Agent': UA, 'Accept-Language': 'es-EC,es;q=0.9' } });
return String(r.data || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é')
.replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
.replace(/&Aacute;/g, 'Á').replace(/&Eacute;/g, 'É').replace(/&Iacute;/g, 'Í').replace(/&Oacute;/g, 'Ó').replace(/&Uacute;/g, 'Ú').replace(/&Ntilde;/g, 'Ñ')
.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, ' ').trim();
}
const num = s => {
const v = String(s).trim();
if (v.includes(',') && v.includes('.')) return String(Number(v.replace(/\./g, '').replace(',', '.')));
if (v.includes(',')) return String(Number(v.replace(',', '.')));
return String(Number(v));
};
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
const m = /Costo mensual nacional[\s\S]{0,160}?(?:USD|\$)?\s*([0-9]{3,4}[,.][0-9]{2})/i.exec(texto) 
|| /Canasta Familiar B[aá]sica(?: de Consumo)?[\s\S]{0,500}?(?:USD|\$)\s*([0-9]{3,4}[,.][0-9]{2})/i.exec(texto);
return m ? num(m[1]) : null;
}
function extraerCombustible(texto, nombre) {
const re = new RegExp(nombre + '[\\s\\S]{0,180}?(?:\\$|USD)?\\s*([0-9]{1,2}[,.][0-9]{2,3})', 'i');
const m = re.exec(texto);
return m ? num(m[1]) : null;
}
const MES_N = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
function periodoIso(mesTxt, anio) { const m = MES_N[String(mesTxt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')]; if (!m) return null; return new Date(Date.UTC(Number(anio), m, 0, 17)).toISOString(); }
// Respaldo: ficha pública que regenera el dato desde el boletín del INEC (se usa solo si la página del INEC cambió de formato)
function extraerInflacionAlt(texto) {
const m = /(-?\d{1,2},\d{2})\s*%\s*Inflaci[oó]n anual\s*·\s*([A-Za-záéíóúñ]+) de (20\d{2})/i.exec(texto);
return m ? { valor: num(m[1]), fecha: `${m[2]} de ${m[3]}`, periodoISO: periodoIso(m[2], m[3]) } : null;
}
function extraerCanastaAlt(texto) {
const m = /\$\s?(\d{3,4},\d{2})\s+Costo de la canasta[^·]{0,50}·\s*([A-Za-záéíóúñ]+) de (20\d{2})/i.exec(texto);
return m ? { valor: num(m[1]), fecha: `${m[2]} de ${m[3]}`, periodoISO: periodoIso(m[2], m[3]) } : null;
}
function extraerSbu(texto) {
const m = /Salario B[aá]sico Unificado[\s\S]{0,900}?USD\s482(?:[,.]00)?/i.exec(texto);
return m ? '482.00' : null;
}
function extraerSbu2027(texto) {
return /Salario B[aá]sico Unificado[\s\S]{0,500}?USD\s500(?:[,.]00)?/i.test(texto) ? '500.00' : null;
}
function extraerWti(csv) {
const filas = String(csv || '').split(/\r?\n/).map(x => x.trim());
for (let i = filas.length - 1; i >= 0; i--) {
const m = /^(20\d{2}-\d{2}-\d{2}),((?:\d+(?:\.\d+)?)|(?:\.\d+))$/.exec(filas[i]);
if (!m) continue; // FRED usa "." para días sin cotización.
const valor = Number(m[2]);
if (!Number.isFinite(valor) || valor <= 0) continue;
return { valor: valor.toFixed(2), fecha: m[1] };
}
return null;
}
async function ejecutarActualizacion() {
const { supabase, usaServicio } = require('./db');
if (!usaServicio) return { ok: false, omitido: true, motivo: 'Se requiere SUPABASE_SERVICE_KEY service_role para la actualización automática.' };
const resultados = [];
const tareas = [
['riesgo_pais', FUENTES.riesgo_pais, extraerRiesgo, 'puntos', 'BCE · Riesgo país · diaria'],
['inflacion', FUENTES.inflacion, extraerInflacion, '%', 'INEC · IPC · variación anual · mensual'],
['canasta_basica', FUENTES.canasta_basica, extraerCanasta, 'USD', 'INEC · Canasta Familiar Básica de Consumo · mensual'],
['sbu', FUENTES.sbu, extraerSbu, 'USD', 'Ministerio del Trabajo · SBU vigente · anual'],
['petroleo_wti', FUENTES.wti, extraerWti, 'USD/barril', 'FRED · WTI Cushing · diaria'],
];
for (const [clave, url, extraer, unidad, fuente] of tareas) {
try {
const raw = clave === 'petroleo_wti' ? String((await axios.get(url, { timeout: 18000, responseType: 'text' })).data || '') : await pagina(url);
let texto = raw;
let dato = extraer(texto);
if (dato == null && (clave === 'inflacion' || clave === 'canasta_basica')) {   // el INEC cambió de formato en julio de 2026: respaldo con la ficha pública
try { dato = (clave === 'inflacion' ? extraerInflacionAlt : extraerCanastaAlt)(await pagina(clave === 'inflacion' ? FUENTES.inflacion_alt : FUENTES.canasta_alt)); if (dato) texto = 'respaldo'; } catch (e) { /* se informa abajo */ }
}
if (clave === 'sbu' && fechaEcuador() >= '2027-01-01') {
const texto2027 = await pagina(FUENTES.sbu2027);
const nuevo = extraerSbu2027(texto2027);
if (nuevo) { dato = nuevo; texto = texto2027; } else { dato = null; } // no volver a publicar el SBU 2026 si aún no se verifica el nuevo acuerdo
}
const valor = dato && typeof dato === 'object' ? dato.valor : dato;
if (valor == null || !Number.isFinite(Number(valor))) { resultados.push({ clave, ok: false, motivo: 'No se encontró un valor verificable; se conserva el anterior.' }); continue; }
const periodo = dato && typeof dato === 'object' && dato.fecha ? `· Dato publicado: ${dato.fecha}` : '';
const nota = `${fuente}${periodo} · Verificado: ${new Date().toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })} · ${url}`;
const actualizado = new Date().toISOString();
const { error } = await supabase.from('indicadores').update({ valor: String(valor), unidad, nota, actualizado_en: actualizado }).eq('clave', clave);
if (error) throw error;
const registrado = dato && typeof dato === 'object' && dato.periodoISO ? dato.periodoISO : actualizado;   // datos mensuales: se guardan en el mes al que corresponden
if (registrado !== actualizado) { const ya = await supabase.from('indicadores_historial').select('clave').eq('clave', clave).eq('registrado_en', registrado).limit(1); if (!ya.error && (ya.data || []).length) { resultados.push({ clave, ok: true, valor: String(valor) }); continue; } }
await supabase.from('indicadores_historial').insert({ clave, valor: String(valor), unidad, fuente: fuente.split('·')[0].trim(), registrado_en: registrado }).then(({error:e}) => { if(e && !/does not exist|schema cache/i.test(e.message||'')) console.warn('Historial indicador:',e.message); });
resultados.push({ clave, ok: true, valor: String(valor) });
} catch (e) { resultados.push({ clave, ok: false, motivo: String(e.message || e).slice(0, 180) }); }
}
// Precios de venta al público (periodo mensual que empieza el día 12): ver combustibles.js
try {
const { actualizarCombustibles } = require('./combustibles');
resultados.push(...await actualizarCombustibles({ supabase, pagina, extraerCombustible, urlPrecios: FUENTES.combustibles }));
} catch (e) {
for (const clave of ['gasolina_extra','gasolina_ecopais','gasolina_super','diesel'])
resultados.push({ clave, ok: false, motivo: `No se pudo actualizar: ${String(e.message || e).slice(0,120)}` });
}
const ok = resultados.filter(x => x.ok).length;
console.log(`📈 Indicadores automáticos: ${ok} actualizados / ${resultados.length} revisados`);
return { ok: true, actualizados: ok, resultados };
}
// Evita que el cron y una petición manual ejecuten scraping y escrituras simultáneamente.
function actualizarIndicadores() {
if (actualizacionEnCurso) return actualizacionEnCurso;
actualizacionEnCurso = ejecutarActualizacion().finally(() => { actualizacionEnCurso = null; });
return actualizacionEnCurso;
}
module.exports = { extraerInflacionAlt, extraerCanastaAlt, periodoIso, actualizarIndicadores, extraerRiesgo, extraerInflacion, extraerCanasta, extraerCombustible, extraerSbu, extraerSbu2027, extraerWti, fechaEcuador };
