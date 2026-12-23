'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/combustibles');
const { serieCurada, CLAVES_CURADAS } = require('../src/serie_curada');
const { enriquecerFrescura } = require('../src/frescura_indicadores');
const { extraerInflacionAlt, extraerCanastaAlt } = require('../src/indicadores');
const { extraerCanastaBoletin, urlBoletin } = require('../src/inec_boletines');

const AHORA = Date.parse('2026-12-14T15:00:00Z');   // sábado 12 ya pasó

test('combustibles: el periodo empieza el día 12 a las 00:00 de Ecuador', () => {
  assert.equal(C.periodoVigente(Date.parse('2026-12-12T04:59:00Z')).desde, '2026-11-12');   // 23:59 del 11 en Ecuador
  assert.equal(C.periodoVigente(Date.parse('2026-12-12T05:00:00Z')).desde, '2026-12-12');
  assert.equal(C.periodoVigente(Date.parse('2027-01-05T15:00:00Z')).desde, '2026-12-12');
  assert.equal(C.periodoVigente(Date.parse('2027-01-12T05:00:00Z')).hasta, '2027-02-11');
});

test('combustibles: lee el precio nuevo en titulares reales del 12 de diciembre de 2026', () => {
  const casos = [
    ['Gasolina Extra: pasará de USD 3,12 a USD 3,08 por galón. Diésel prémium: disminuirá de USD 3,06 a USD 3,02 por galón.', { gasolina_extra: 3.08, diesel: 3.02 }],
    ['Desde las 00:00 del sábado 12 de diciembre de 2026, el galón de gasolina Extra y Ecopaís costará USD 3,08. El diésel prémium para vehículos costará USD 3,02.', { gasolina_extra: 3.08, gasolina_ecopais: 3.08, diesel: 3.02 }],
    ['La Extra y Ecopaís bajarán de USD 3,124 a USD 3,08, mientras que el diésel pasará de USD 3,063 a USD 3,02.', { gasolina_extra: 3.08, gasolina_ecopais: 3.08, diesel: 3.02 }],
    ['La gasolina Súper de 95 octanos pasa de US$5.45 a US$4.70 por galón.', { gasolina_super: 4.7 }],
  ];
  for (const [t, esperado] of casos) assert.deepEqual(C.extraerPreciosTexto(t), esperado, t.slice(0, 50));
  assert.deepEqual(C.extraerPreciosTexto('Hasta el 11 de diciembre el galón de Extra cuesta USD 3,12.'), {}, 'el precio viejo no cuenta');
  assert.deepEqual(C.extraerPreciosTexto('Con 10 galones de gasolina Extra pagará USD 30,80, frente a USD 26,71'), {}, 'montos de ejemplo no son precios');
});

test('combustibles: la banda (+5 % / −10 %) frena lecturas absurdas', () => {
  assert.ok(C.enBandaOk('gasolina_extra', 3.124, 3.08));
  assert.ok(!C.enBandaOk('gasolina_extra', 3.124, 30.8));
  assert.ok(!C.enBandaOk('diesel', 3.063, 2.5), 'baja de más del 10 %');
  assert.ok(C.enBandaOk('gasolina_super', 5.45, 4.70), 'la Súper (liberada) puede bajar 13,8 %');
});

test('combustibles: decide con 2 fuentes, o con una fiable, o espera', () => {
  const d1 = C.decidirPrecio({ clave: 'gasolina_extra', previo: 3.124, horasDesdePeriodo: 5, candidatos: [{ fuente: 'primicias', prioridad: 3, valor: 3.08 }, { fuente: 'eluniverso', prioridad: 3, valor: 3.08 }] });
  assert.equal(d1.aceptar, true); assert.equal(d1.valor, 3.08);
  const d2 = C.decidirPrecio({ clave: 'gasolina_extra', previo: 3.124, horasDesdePeriodo: 5, candidatos: [{ fuente: 'primicias', prioridad: 3, valor: 3.08 }] });
  assert.equal(d2.aceptar, false, 'una sola nota de prensa a las 5 h: se espera');
  assert.equal(C.decidirPrecio({ clave: 'gasolina_extra', previo: 3.124, horasDesdePeriodo: 30, candidatos: [{ fuente: 'primicias', prioridad: 3, valor: 3.08 }] }).aceptar, true);
  assert.equal(C.decidirPrecio({ clave: 'gasolina_extra', previo: 3.124, horasDesdePeriodo: 1, candidatos: [{ fuente: 'Precios.ec', prioridad: 2, valor: 3.08 }] }).aceptar, true);
  assert.equal(C.decidirPrecio({ clave: 'gasolina_extra', previo: 3.124, horasDesdePeriodo: 1, candidatos: [] }).aceptar, false);
  const d3 = C.decidirPrecio({ clave: 'diesel', previo: 3.063, horasDesdePeriodo: 5, candidatos: [{ fuente: 'a', prioridad: 3, valor: 3.02 }, { fuente: 'b', prioridad: 3, valor: 3.02 }, { fuente: 'c', prioridad: 3, valor: 3.06 }] });
  assert.equal(d3.valor, 3.02, 'gana el valor con más fuentes');
});

test('frescura: un combustible NO está vigente si pasó el día 12 sin verificar el nuevo periodo', () => {
  const viejo = { clave: 'gasolina_extra', valor: '3.12', actualizado_en: '2026-12-14T06:15:00Z', nota: 'Precios.ec · Consultado: 2026-12-14' };   // el bug: se "miró" hoy pero el precio es el de noviembre
  assert.equal(enriquecerFrescura(viejo, AHORA).estado_frescura, 'desactualizado');
  const nuevo = { clave: 'gasolina_extra', valor: '3.08', actualizado_en: '2026-12-12T11:00:00Z', nota: 'x · Vigencia desde: 2026-12-12 hasta 2027-01-11' };
  assert.equal(enriquecerFrescura(nuevo, AHORA).estado_frescura, 'vigente');
  assert.equal(enriquecerFrescura(viejo, Date.parse('2026-12-12T08:00:00Z')).estado_frescura, 'vigente', 'primeras 36 h del periodo: margen para que se publique');
  assert.equal(enriquecerFrescura({ clave: 'inflacion', valor: '2.00', actualizado_en: '2026-12-10T00:00:00Z' }, AHORA).estado_frescura, 'vigente', 'otros indicadores siguen igual');
});

// Supabase de mentira que registra lo escrito
function fakeSupabase({ filas, noticias, historial = [] }) {
  const log = { updates: [], inserts: [] };
  const from = tabla => {
    const q = { tabla, filtros: {}, op: 'select' };
    const api = {
      select() { return api; }, in() { return api; }, gte() { return api; }, or() { return api; }, order() { return api; }, limit() { return api; },
      eq(c, v) { q.filtros[c] = v; return api; },
      update(v) { q.op = 'update'; q.vals = v; return api; },
      insert(v) { log.inserts.push({ tabla, ...v }); return Promise.resolve({ error: null }); },
      then(res) {
        if (q.op === 'update') { log.updates.push({ tabla, clave: q.filtros.clave, ...q.vals }); return Promise.resolve({ error: null }).then(res); }
        if (tabla === 'indicadores') return Promise.resolve({ data: filas, error: null }).then(res);
        if (tabla === 'noticias') return Promise.resolve({ data: noticias, error: null }).then(res);
        return Promise.resolve({ data: historial.filter(h => h.clave === q.filtros.clave && h.registrado_en === q.filtros.registrado_en), error: null }).then(res);
      },
    };
    return api;
  };
  return { from, log };
}

test('combustibles: tras el día 12 actualiza solo con la prensa recopilada y guarda el escalón en su fecha', async () => {
  const filas = [
    { clave: 'gasolina_extra', valor: '3.124', nota: 'x · Vigencia desde: 2026-11-12', actualizado_en: '2026-11-12T10:00:00Z' },
    { clave: 'gasolina_ecopais', valor: '3.124', nota: 'x · Vigencia desde: 2026-11-12', actualizado_en: '2026-11-12T10:00:00Z' },
    { clave: 'diesel', valor: '3.063', nota: 'x · Vigencia desde: 2026-11-12', actualizado_en: '2026-11-12T10:00:00Z' },
    { clave: 'gasolina_super', valor: '5.45', nota: 'x', actualizado_en: '2026-11-12T10:00:00Z' },
  ];
  const noticias = [
    { titulo: 'Extra, Ecopaís y diésel bajan cuatro centavos desde el 12 de diciembre', resumen: 'La gasolina Extra y Ecopaís costará USD 3,08. El diésel prémium costará USD 3,02.', fuente_id: 'elmercurio' },
    { titulo: 'Precio de la gasolina en Ecuador desde el 12 de diciembre', resumen: 'Gasolina Extra: pasará de USD 3,12 a USD 3,08. Diésel prémium: de USD 3,06 a USD 3,02.', fuente_id: 'teleamazonas' },
    { titulo: 'La gasolina Súper bajará de precio desde el 12 de diciembre', resumen: 'La gasolina Súper pasa de US$5.45 a US$4.70 por galón.', fuente_id: 'primicias' },
    { titulo: 'Gasolina Súper: nuevo precio sugerido', resumen: 'El galón de Súper se comercializará a USD 4,70.', fuente_id: 'eluniverso' },
  ];
  const sb = fakeSupabase({ filas, noticias });
  const r = await C.actualizarCombustibles({ supabase: sb, pagina: async () => { throw new Error('precios.ec caído'); }, extraerCombustible: () => null, urlPrecios: 'x', ahora: AHORA });
  const por = Object.fromEntries(r.map(x => [x.clave, x]));
  assert.equal(por.gasolina_extra.valor, '3.081'); assert.equal(por.diesel.valor, '3.019'); assert.equal(por.gasolina_super.valor, '4.7');   // el valor con más decimales de las fuentes que coinciden
  const up = Object.fromEntries(sb.log.updates.filter(u => u.tabla === 'indicadores').map(u => [u.clave, u]));
  assert.match(up.gasolina_extra.nota, /Vigencia desde: 2026-12-12 hasta 2027-01-11/);
  const h = sb.log.inserts.filter(i => i.tabla === 'indicadores_historial' && i.clave === 'gasolina_extra');
  assert.equal(h.length, 1); assert.equal(h[0].registrado_en, '2026-12-12T05:00:00.000Z');
  assert.equal(enriquecerFrescura({ clave: 'gasolina_extra', valor: up.gasolina_extra.valor, nota: up.gasolina_extra.nota, actualizado_en: up.gasolina_extra.actualizado_en }, AHORA).estado_frescura, 'vigente');
});

test('historial: combustibles, inflación y canasta tienen al menos un año de historia verificada', () => {
  for (const k of ['gasolina_extra', 'gasolina_ecopais', 'diesel', 'gasolina_super', 'inflacion']) {
    const s = serieCurada(k), dias = (Date.parse(s.at(-1).registrado_en) - Date.parse(s[0].registrado_en)) / 864e5;
    assert.ok(dias >= 365, `${k}: ${Math.round(dias)} días`); assert.ok(s.length >= 12, `${k}: ${s.length} puntos`);
  }
  assert.ok(CLAVES_CURADAS.includes('canasta_basica'));
  const ext = serieCurada('gasolina_extra'), eco = serieCurada('gasolina_ecopais');
  assert.deepEqual(ext.map(p => p.valor), eco.map(p => p.valor));
  assert.equal(serieCurada('gasolina_extra').at(-1).valor, 3.081);
  assert.equal(serieCurada('gasolina_super').at(-1).valor, 4.7);
  assert.equal(serieCurada('inflacion').at(-1).valor, 2);
  const m = serieCurada('canasta_basica').map(p => p.fuente);
  assert.ok(m.some(x => /CFB \(metodología anterior\)/.test(x)) && m.some(x => /CFBC/.test(x)), 'las dos canastas llevan rótulo distinto');
  const orden = serieCurada('diesel').map(p => Date.parse(p.registrado_en)); assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});

test('inflación y canasta: respaldo con la ficha pública cuando el INEC cambia de formato', () => {
  const i = extraerInflacionAlt('Ficha del dato ## 2,00 % Inflación anual · noviembre de 2026. Es la variación del IPC');
  assert.equal(i.valor, '2'); assert.equal(i.periodoISO, '2026-11-30T17:00:00.000Z');
  const c = extraerCanastaAlt('## $838,28 Costo de la canasta familiar básica de consumo · noviembre de 2026. Es el costo nacional.');
  assert.equal(c.valor, '838.28'); assert.match(c.fecha, /noviembre de 2026/);
  assert.equal(extraerInflacionAlt('sin datos'), null);
});

test('canasta: lee el costo en boletines del INEC (CFB y CFBC) y arma la dirección del PDF', () => {
  assert.deepEqual(extraerCanastaBoletin('Como se observa en la tabla 6, la Canasta Bá-sica familiar en enero de 2026 costó USD 821,80; lo cual implica'), { valor: 821.8, metodo: 'CFB' });
  assert.deepEqual(extraerCanastaBoletin('la Canasta Básica familiar en junio de 2026 costó USD 824,85; lo cual'), { valor: 824.85, metodo: 'CFB' });
  assert.equal(extraerCanastaBoletin('La Canasta Familiar Básica de Consumo (CFBC) se ubicó en USD 838,28 para el hogar de cuatro miembros').metodo, 'CFBC');
  assert.equal(extraerCanastaBoletin('texto sin canasta'), null);
  assert.equal(urlBoletin(2026, 11), 'https://www.ecuadorencifras.gob.ec/documentos/web-inec/Inflacion/2026/noviembre/BOLETIN_TECNICO_IPC_2026_11.pdf');
});

test('historial: el último punto de la curva es el valor vigente (no lecturas viejas del actualizador anterior)', () => {
  const { construirSerie } = require('../src/historial');
  const externos = serieCurada('gasolina_ecopais');
  // filas que dejó el actualizador anterior: una por día, con el precio de noviembre, a las 06:15 locales
  const viejas = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'].map(d => ({ valor: '3.124', unidad: 'USD/galón', fuente: 'Precios.ec', registrado_en: `${d}T11:15:00Z` }));
  const actual = { valor: '3.081', unidad: 'USD/galón', actualizado_en: '2026-12-15T19:00:00Z' };
  const s = construirSerie({ filas: viejas, externos, actual, clave: 'gasolina_ecopais' });
  assert.equal(s.at(-1).valor, 3.081, 'la curva termina en el valor actual');
  assert.ok(!s.some(p => p.valor === 3.124 && Date.parse(p.registrado_en) >= Date.parse('2026-12-12T00:00:00Z')), 'sin lecturas viejas después del día 12');
  // para indicadores no escalonados también manda el valor vigente aunque haya una fila del mismo día
  const rp = construirSerie({ filas: [{ valor: '600', registrado_en: '2026-12-16T05:00:00Z' }], actual: { valor: '605.14', actualizado_en: '2026-12-16T17:00:00Z' }, clave: 'riesgo_pais' });
  assert.equal(rp.at(-1).valor, 605.14); assert.equal(rp.length, 1);
  // y nada puede ser más nuevo que el valor vigente
  assert.equal(construirSerie({ filas: [{ valor: '9', registrado_en: '2026-12-20T00:00:00Z' }], actual: { valor: '5', actualizado_en: '2026-12-16T00:00:00Z' }, clave: 'riesgo_pais' }).at(-1).valor, 5);
});


const PRENSA_DIC = [
  { titulo: 'Extra, Ecopaís y diésel bajan desde el 12 de diciembre', resumen: 'La gasolina Extra y Ecopaís costará USD 3,081. El diésel prémium costará USD 3,019.', fuente_id: 'elmercurio' },
  { titulo: 'Precio de la gasolina desde el 12 de diciembre', resumen: 'Gasolina Extra: pasará de USD 3,124 a USD 3,081. Diésel prémium: de USD 3,063 a USD 3,019.', fuente_id: 'teleamazonas' },
];
const sinPrecios = async () => { throw new Error('precios.ec caído'); };
const precioViejo = async () => 'x';   // se usa con extraerCombustible que devuelve el precio anterior (página atrasada)

test('combustibles (regresión 22-dic): una página de precios atrasada NO pisa un precio ya confirmado en el periodo', async () => {
  const filas = ['gasolina_extra', 'gasolina_ecopais'].map(clave => ({ clave, valor: '3.081', nota: 'a + b · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.124 · Verificado: 15/12/2026', actualizado_en: '2026-12-15T10:00:00Z' }));
  const sb = fakeSupabase({ filas, noticias: [] });   // la prensa de ese día ya no está en la ventana; solo precios.ec, que sigue en 3,124
  const r = await C.actualizarCombustibles({ supabase: sb, pagina: precioViejo, extraerCombustible: () => 3.124, urlPrecios: 'x', ahora: Date.parse('2026-12-22T15:00:00Z') });
  const ex = r.find(x => x.clave === 'gasolina_extra');
  assert.ok(ex.ok === false || ex.sinCambio, 'no debe cambiar'); assert.equal(sb.log.updates.filter(u => u.tabla === 'indicadores' && u.clave === 'gasolina_extra' && u.valor === '3.124').length, 0, 'jamás escribe el precio viejo');
});

test('combustibles (regresión 22-dic): si ya se escribió el precio viejo, el sistema se corrige solo con la serie verificada y la prensa', async () => {
  const filas = [{ clave: 'gasolina_extra', valor: '3.124', nota: 'Precios.ec · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Fuente de precios dentro de lo plausible', actualizado_en: '2026-12-21T10:00:00Z' }];
  const historial = [{ clave: 'gasolina_extra', valor: '3.124', registrado_en: '2026-12-12T05:00:00.000Z' }];
  const sb = fakeSupabase({ filas, noticias: PRENSA_DIC, historial });
  const r = await C.actualizarCombustibles({ supabase: sb, pagina: precioViejo, extraerCombustible: () => 3.124, urlPrecios: 'x', ahora: Date.parse('2026-12-22T15:00:00Z') });
  assert.equal(r.find(x => x.clave === 'gasolina_extra').valor, '3.081');
  const u = sb.log.updates.find(x => x.tabla === 'indicadores' && x.clave === 'gasolina_extra');
  assert.equal(u.valor, '3.081'); assert.match(u.nota, /Anterior: 3\.124/);
  const h = sb.log.updates.find(x => x.tabla === 'indicadores_historial');
  assert.ok(h && h.valor === '3.081', 'también corrige el punto equivocado del historial');
});

test('combustibles: al empezar un periodo, una página que repite el precio anterior no cuenta hasta tener confirmación', () => {
  const base = { clave: 'gasolina_extra', previo: 3.124, anterior: null, yaVerificado: false };
  const stale = [{ fuente: 'Precios.ec', prioridad: 2, valor: 3.124 }];
  assert.equal(C.decidirPrecio({ ...base, candidatos: stale, horasDesdePeriodo: 6 }).aceptar, false);
  assert.equal(C.decidirPrecio({ ...base, candidatos: stale, horasDesdePeriodo: 80 }).aceptar, true, 'tras 72 h se asume que el precio no cambió');
  assert.equal(C.decidirPrecio({ ...base, candidatos: [...stale, { fuente: 'primicias', prioridad: 3, valor: 3.081 }, { fuente: 'eluniverso', prioridad: 3, valor: 3.081 }], horasDesdePeriodo: 6 }).valor, 3.081);
  // ya verificado: solo 2+ fuentes o una verificada cambian el valor
  const v = { clave: 'gasolina_extra', previo: 3.081, anterior: 3.124, yaVerificado: true, horasDesdePeriodo: 200 };
  assert.equal(C.decidirPrecio({ ...v, candidatos: stale }).aceptar, false);
  assert.equal(C.decidirPrecio({ ...v, candidatos: [{ fuente: 'x', prioridad: 3, valor: 3.1 }] }).aceptar, false);
  assert.equal(C.decidirPrecio({ ...v, candidatos: [{ fuente: 'a', prioridad: 3, valor: 3.09 }, { fuente: 'b', prioridad: 3, valor: 3.09 }] }).aceptar, true);
});


test('combustibles: una página de precios atrasada NO puede devolver el precio al del periodo anterior', async () => {
  const AHORA22 = Date.parse('2026-12-22T15:00:00Z');   // 10 días después del ajuste: ya no hay notas de prensa recientes en la ventana
  const filas = [
    { clave: 'gasolina_extra', valor: '3.081', nota: 'eluniverso + elmercurio · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.124', actualizado_en: '2026-12-15T10:00:00Z' },
    { clave: 'gasolina_ecopais', valor: '3.081', nota: 'x · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.124', actualizado_en: '2026-12-15T10:00:00Z' },
    { clave: 'diesel', valor: '3.019', nota: 'x · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 3.063', actualizado_en: '2026-12-15T10:00:00Z' },
    { clave: 'gasolina_super', valor: '4.7', nota: 'x · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Anterior: 5.45', actualizado_en: '2026-12-15T10:00:00Z' },
  ];
  const sb = fakeSupabase({ filas, noticias: [] });
  const textoViejo = 'Gasolina Extra 3.124 Gasolina Ecopaís 3.124 Diésel Premium 3.063 Gasolina Súper 5.45';
  const viejo = (t, nombre) => ({ 'Gasolina Extra': 3.124, 'Gasolina Ecopaís': 3.124, 'Diésel Premium': 3.063, 'Gasolina Súper': 5.45 }[nombre]);
  const r = await C.actualizarCombustibles({ supabase: sb, pagina: async () => textoViejo, extraerCombustible: viejo, urlPrecios: 'x', ahora: AHORA22 });
  assert.equal(sb.log.updates.length, 0, 'no se escribió nada: se conservan los precios vigentes');
  assert.ok(r.every(x => x.ok !== false || /verificado|Ya/i.test(x.motivo || '') || x.sinCambio !== undefined || x.ok === true));
});

test('combustibles: se autocorrige si un valor erróneo ya quedó marcado como verificado', async () => {
  const filas = [{ clave: 'gasolina_extra', valor: '3.124', nota: 'Precios.ec · Vigencia desde: 2026-12-12 hasta 2027-01-11 · Fuente de precios dentro de lo plausible', actualizado_en: '2026-12-21T10:00:00Z' }];
  const sb = fakeSupabase({ filas, noticias: [] });
  const r = await C.actualizarCombustibles({ supabase: sb, pagina: async () => 'x', extraerCombustible: () => 3.124, urlPrecios: 'x', ahora: Date.parse('2026-12-22T15:00:00Z') });
  const e = r.find(x => x.clave === 'gasolina_extra');
  assert.equal(e.valor, '3.081', 'la serie verificada (prioridad 1) corrige la lectura atrasada');
  assert.match(sb.log.updates.find(u => u.clave === 'gasolina_extra').nota, /Anterior: 3\.124/);
});

test('combustibles: al empezar un periodo, una sola página que repite el precio viejo no lo "verifica"', () => {
  const base = { clave: 'gasolina_extra', previo: 3.081, candidatos: [{ fuente: 'Precios.ec', prioridad: 2, valor: 3.081 }] };
  assert.equal(C.decidirPrecio({ ...base, horasDesdePeriodo: 6 }).aceptar, false, 'a las 6 h: se espera');
  assert.equal(C.decidirPrecio({ ...base, horasDesdePeriodo: 80 }).aceptar, true, 'a las 80 h: el precio pudo no cambiar');
  assert.equal(C.decidirPrecio({ ...base, horasDesdePeriodo: 6, candidatos: [{ fuente: 'a', prioridad: 3, valor: 3.081 }, { fuente: 'b', prioridad: 3, valor: 3.081 }] }).aceptar, true, 'dos fuentes que coinciden sí');
});
