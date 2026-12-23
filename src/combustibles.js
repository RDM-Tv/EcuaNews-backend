'use strict';
// ─── PRECIOS DE COMBUSTIBLES: actualización automática ligada al calendario oficial ───────────────────────────
// Realidad del mercado (2026): Extra, Ecopaís y diésel prémium se rigen por un sistema de bandas con un periodo mensual que empieza
// el día 12 a las 00:00 y termina el 11 del mes siguiente (ARCH publica la tabla). La Súper está liberada: Petroecuador publica un valor SUGERIDO
// que cambia también el día 12.  Antes el sistema consultaba una sola página una vez al día y, si fallaba, conservaba el valor viejo marcándolo como "vigente".
// Ahora: (1) se sabe en qué periodo estamos; (2) se consultan varias fuentes (precios.ec y la propia prensa que EcuaNews ya recopila);
// (3) se valida contra la banda (+5 % / −10 % mensual) y se exige coincidencia de 2 fuentes; (4) el dato queda marcado con su vigencia, y si pasa
// el día 12 sin verificar el nuevo precio, el indicador aparece como DESACTUALIZADO en lugar de aparentar estar vigente.
const bitacora = require('./bitacora');
const { serieCurada } = require('./serie_curada');

const CLAVES = ['gasolina_extra', 'gasolina_ecopais', 'diesel', 'gasolina_super'];
const EN_BANDA = new Set(['gasolina_extra', 'gasolina_ecopais', 'diesel']);
const UNIDAD = 'USD/galón';

// ── Calendario: periodo vigente (día 12 a las 00:00, hora de Ecuador UTC-5, sin horario de verano) ──
function partesEc(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
}
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
function periodoVigente(ahora = Date.now()) {
  const { y, m, d } = partesEc(ahora);
  let py = y, pm = m; if (d < 12) { pm = m - 1; if (pm === 0) { pm = 12; py = y - 1; } }
  let ny = py, nm = pm + 1; if (nm === 13) { nm = 1; ny = py + 1; }
  const desdeMs = Date.UTC(py, pm - 1, 12, 5);
  return { desde: iso(py, pm, 12), hasta: iso(ny, nm, 11), desdeMs, horasDesde: (ahora - desdeMs) / 3600000 };
}

// ── Lectura de precios desde texto (titulares, resúmenes, páginas) ──
const sinTildes = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const PRODUCTO = { gasolina_extra: /\bextra\b/, gasolina_ecopais: /ecopais|extra con etanol/, diesel: /diesel/, gasolina_super: /\bsuper\b/ };
const MONTO = /(?:usd|us\$|\$)\s*(\d{1,2}[.,]\d{2,3})(?!\d)/g;
const num = s => Number(String(s).replace(',', '.'));
const enRango = v => Number.isFinite(v) && v >= 1 && v <= 12;
const ANTERIOR = /\b(hasta el 11|vigente hasta|precio anterior|anterior|actualmente|antes|rigio|registraba|desde enero|en enero|en junio|en octubre|en noviembre)\b/;

// → { gasolina_extra: 3.08, diesel: 3.02, ... } con el valor NUEVO que dice el texto (el último monto de la cláusula, p. ej. "de 3,12 a 3,08")
function extraerPreciosTexto(texto) {
  const out = {};
  const t = sinTildes(texto).replace(/\u00a0/g, ' ');
  const clausulas = t.split(/\n|\|\s*\|?|\.\s+|;\s*|,\s+|\s+mientras que\s+|\s+mientras\s+/);
  let contexto = [];   // productos de la cláusula previa (frases como "Extra y Ecopaís ... costará")
  for (const c of clausulas) {
    const prods = Object.keys(PRODUCTO).filter(k => PRODUCTO[k].test(c));
    const montos = [...c.matchAll(MONTO)].map(m => num(m[1])).filter(enRango);
    if (prods.length) contexto = prods;
    if (!montos.length) continue;
    const dest = prods.length ? prods : contexto;
    if (!dest.length) continue;
    const tieneDeA = /\bde\s*(?:usd|us\$|\$)?\s*\d{1,2}[.,]\d{2,3}\s*a\s*(?:usd|us\$|\$)?\s*\d/.test(c);
    if (!tieneDeA && ANTERIOR.test(c) && montos.length === 1) continue;     // "vigente hasta el 11 de diciembre USD 3,12": es el precio viejo
    const nuevo = montos[montos.length - 1];
    for (const k of dest) out[k] = nuevo;
  }
  return out;
}

// ── Validación y decisión ──
function enBandaOk(clave, previo, nuevo) {
  const p = Number(previo), n = Number(nuevo);
  if (!Number.isFinite(n) || n <= 0) return false;
  if (!Number.isFinite(p) || p <= 0) return true;
  const r = n / p;
  return EN_BANDA.has(clave) ? (r >= 0.895 && r <= 1.055) : (r >= 0.55 && r <= 1.8);   // Súper liberada: margen amplio, pero no un error de lectura
}
const r2 = v => Math.round(v * 100) / 100;

// candidatos: [{ fuente, prioridad (1 verificado/oficial, 2 página de precios, 3 prensa), valor }]
// Reglas para NO retroceder (v4.5.3): una página de precios que se queda con el valor del periodo anterior no puede pisar un precio ya confirmado.
//  · Si el periodo YA está verificado: el valor anterior (anterior) se descarta, y solo cambia con 2+ fuentes que coincidan o con una fuente verificada (prioridad 1).
//  · Si el periodo aún NO está verificado: un valor igual al del periodo anterior solo vale con 2+ fuentes o después de 72 h (el precio pudo no cambiar).
function decidirPrecio({ clave, previo, candidatos, horasDesdePeriodo, yaVerificado = false, anterior = null }) {
  let validos = (candidatos || []).filter(c => enRango(c.valor) && enBandaOk(clave, previo, c.valor));
  if (yaVerificado && Number.isFinite(Number(anterior)) && r2(anterior) !== r2(previo)) validos = validos.filter(c => r2(c.valor) !== r2(anterior));
  if (!validos.length) return { aceptar: false, motivo: candidatos && candidatos.length ? 'Los valores leídos son inválidos, quedan fuera de la banda o repiten el precio del periodo anterior; se conserva el actual.' : 'No hay valores nuevos publicados todavía.' };
  const grupos = new Map();
  for (const c of validos) { const k = r2(c.valor); const g = grupos.get(k) || { valor: c.valor, fuentes: new Set(), prioridad: 9, dec: 0 }; g.fuentes.add(c.fuente); g.prioridad = Math.min(g.prioridad, c.prioridad); const dec = (String(c.valor).split('.')[1] || '').length; if (dec > g.dec) { g.dec = dec; g.valor = c.valor; } grupos.set(k, g); }
  const orden = [...grupos.values()].sort((a, b) => b.fuentes.size - a.fuentes.size || a.prioridad - b.prioridad);
  const g = orden[0];
  if (orden.length > 1 && orden[1].fuentes.size === g.fuentes.size && orden[1].prioridad === g.prioridad) return { aceptar: false, motivo: 'Las fuentes discrepan entre sí; se espera confirmación.' };
  const igualAlActual = r2(g.valor) === r2(previo);
  const ok = (motivo) => ({ aceptar: true, valor: g.valor, fuentes: [...g.fuentes], motivo });
  if (g.prioridad === 1) return ok('Serie verificada');
  if (g.fuentes.size >= 2) return ok('Confirmado por varias fuentes');
  if (yaVerificado && !igualAlActual) return { aceptar: false, motivo: 'Ya hay un precio verificado para este periodo; un cambio exige 2 fuentes que coincidan.' };
  if (!yaVerificado && igualAlActual && horasDesdePeriodo < 72) return { aceptar: false, motivo: 'Solo una fuente repite el precio anterior; se espera confirmación (el nuevo precio rige desde el día 12).' };
  if (g.prioridad <= 2) return ok('Fuente de precios dentro de lo plausible');
  if (horasDesdePeriodo >= 24) return ok('Una sola fuente de prensa, dentro de la banda y tras 24 h del inicio del periodo');
  return { aceptar: false, motivo: 'Solo una fuente de prensa; se espera una segunda o que pasen 24 h.' };
}

const vigenciaDe = nota => (/Vigencia desde:\s*(\d{4}-\d{2}-\d{2})/.exec(String(nota || '')) || [])[1] || null;
const anteriorDe = nota => { const m = /Anterior:\s*(\d+(?:\.\d+)?)/.exec(String(nota || '')); return m ? Number(m[1]) : null; };

// ── Orquestador (con E/S) ──
async function actualizarCombustibles({ supabase, pagina, extraerCombustible, urlPrecios, ahora = Date.now() }) {
  const per = periodoVigente(ahora), resultados = [];
  const { data: filas, error } = await supabase.from('indicadores').select('clave,valor,nota,actualizado_en').in('clave', CLAVES);
  if (error) throw error;
  const actual = Object.fromEntries((filas || []).map(f => [f.clave, f]));

  const cand = Object.fromEntries(CLAVES.map(k => [k, []]));
  // 1) página de precios (fuente secundaria, atribuida a ARCH)
  try {
    const texto = await pagina(urlPrecios);
    const nombres = { gasolina_extra: 'Gasolina Extra', gasolina_ecopais: 'Gasolina Ecopaís', diesel: 'Diésel Premium', gasolina_super: 'Gasolina Súper' };
    for (const k of CLAVES) { const v = extraerCombustible(texto, nombres[k]); if (v != null && enRango(Number(v))) cand[k].push({ fuente: 'Precios.ec', prioridad: 2, valor: Number(v) }); }
  } catch (e) { bitacora.registrar('aviso', 'indicadores', 'Precios.ec no respondió: ' + String(e.message).slice(0, 100)); }
  // 2) la prensa que EcuaNews ya recopila (comunicados y notas sobre el ajuste del día 12)
  try {
    const desde = new Date(Math.min(per.desdeMs - 2 * 864e5, ahora - 8 * 864e5)).toISOString();   // desde dos días antes del periodo: ahí están los anuncios del ajuste
    const { data } = await supabase.from('noticias').select('titulo,resumen,fuente_id,fuente_nombre,publicado_en').gte('publicado_en', desde)
      .or('titulo.ilike.%gasolina%,titulo.ilike.%diesel%,titulo.ilike.%di_sel%,titulo.ilike.%combustible%').order('publicado_en', { ascending: false }).limit(500);
    for (const n of data || []) {
      const p = extraerPreciosTexto(`${n.titulo}. ${n.resumen || ''}`);
      for (const [k, v] of Object.entries(p)) cand[k].push({ fuente: n.fuente_id || n.fuente_nombre, prioridad: 3, valor: v });
    }
  } catch (e) { /* la prensa es un apoyo; si falla, se sigue con las otras fuentes */ }

  // 3) serie verificada del repositorio (si ya se cargó el precio de este periodo): sirve de ancla y de autocorrección
  for (const k of CLAVES) { const p = serieCurada(k).find(x => Date.parse(x.registrado_en) === per.desdeMs); if (p) cand[k].push({ fuente: 'Serie verificada', prioridad: 1, valor: Number(p.valor) }); }

  for (const clave of CLAVES) {
    const fila = actual[clave] || {}, previo = Number(fila.valor);
    const vig = vigenciaDe(fila.nota);
    const yaVerificado = vig === per.desde;
    const anterior = anteriorDe(fila.nota);
    const d = decidirPrecio({ clave, previo, candidatos: cand[clave], horasDesdePeriodo: per.horasDesde, yaVerificado, anterior });
    if (!d.aceptar) {
      if (!yaVerificado && per.horasDesde > 12) bitacora.registrar('aviso', 'indicadores', `${clave}: el periodo ${per.desde} ya empezó y aún no se verificó el nuevo precio (${d.motivo})`);
      resultados.push({ clave, ok: false, motivo: yaVerificado ? 'Ya verificado para este periodo.' : d.motivo });
      continue;
    }
    if (yaVerificado && Number(d.valor) === previo) { resultados.push({ clave, ok: true, valor: String(d.valor), sinCambio: true }); continue; }
    const ant = yaVerificado ? (anterior ?? previo) : previo;   // precio del periodo anterior: sirve para no volver a él
    const nota = `${d.fuentes.join(' + ')} · Vigencia desde: ${per.desde} hasta ${per.hasta} · Anterior: ${Number.isFinite(ant) ? ant : '—'} · Verificado: ${new Date(ahora).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })} · ${d.motivo}`;
    const registrado = new Date(per.desdeMs).toISOString(), actualizado = new Date(ahora).toISOString();
    const up = await supabase.from('indicadores').update({ valor: String(d.valor), unidad: UNIDAD, nota, actualizado_en: actualizado }).eq('clave', clave);
    if (up.error) throw up.error;
    // Historial: un punto por periodo, en la fecha en que empezó a regir (así la gráfica muestra el escalón en el día correcto)
    const ex = await supabase.from('indicadores_historial').select('clave,valor').eq('clave', clave).eq('registrado_en', registrado).limit(1);
    if (!ex.error && !(ex.data || []).length) await supabase.from('indicadores_historial').insert({ clave, valor: String(d.valor), unidad: UNIDAD, fuente: d.fuentes.join(' + '), registrado_en: registrado });
    else if (!ex.error && Number(ex.data[0].valor) !== Number(d.valor)) await supabase.from('indicadores_historial').update({ valor: String(d.valor), fuente: d.fuentes.join(' + ') }).eq('clave', clave).eq('registrado_en', registrado);   // corrige un punto erróneo del mismo periodo
    bitacora.registrar('info', 'indicadores', `${clave}: ${previo || '—'} → ${d.valor} (vigente desde ${per.desde}; ${d.motivo})`);
    resultados.push({ clave, ok: true, valor: String(d.valor), anterior: previo || null });
  }
  return resultados;
}

module.exports = { CLAVES, periodoVigente, extraerPreciosTexto, enBandaOk, decidirPrecio, vigenciaDe, anteriorDe, actualizarCombustibles };
