// Pruebas de mercados (cripto, metales, acciones) y tasas de interés. No requieren red ni credenciales.
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../src/mercados');
const t = require('../src/tasas');
const { claveHistorialValida } = require('../src/historial');
const { limiteHoras, enriquecerFrescura } = require('../src/frescura_indicadores');

test('cripto: toma las 3 principales sin stablecoins ni tokens envueltos', () => {
  const lista = [
    { symbol: 'btc', name: 'Bitcoin', current_price: 97000.5, price_change_percentage_24h: 1.234, market_cap: 1.9e12, last_updated: '2026-12-06T12:00:00Z' },
    { symbol: 'eth', name: 'Ethereum', current_price: 3600, price_change_percentage_24h: -0.5, market_cap: 4e11 },
    { symbol: 'usdt', name: 'Tether', current_price: 1.0 },
    { symbol: 'usdc', name: 'USDC', current_price: 1.0 },
    { symbol: 'xrp', name: 'XRP', current_price: 2.1, price_change_percentage_24h: 3.456 },
    { symbol: 'bnb', name: 'BNB', current_price: 700 },
  ];
  const r = m.extraerCripto(lista);
  assert.deepEqual(r.map(x => x.sym), ['BTC', 'ETH', 'XRP']);
  assert.equal(r[0].variacion, 1.23);
  assert.equal(r[2].variacion, 3.46);
});

test('cripto: ignora precios inválidos y entradas vacías', () => {
  assert.deepEqual(m.extraerCripto(null), []);
  assert.deepEqual(m.extraerCripto([{ symbol: 'btc', current_price: 0 }, { symbol: 'eth', current_price: 'abc' }, null]), []);
});

test('Yahoo: precio y variación contra el cierre previo', () => {
  const r = m.extraerYahoo({ chart: { result: [{ meta: { regularMarketPrice: 105, chartPreviousClose: 100, regularMarketTime: 1796000000 } }] } });
  assert.equal(r.precio, 105);
  assert.equal(r.variacion, 5);
  assert.equal(r.t, 1796000000 * 1000);
});

test('Yahoo: respuesta sin datos devuelve null (se conserva el valor anterior)', () => {
  assert.equal(m.extraerYahoo({ chart: { result: null, error: { code: 'Not Found' } } }), null);
  assert.equal(m.extraerYahoo({ chart: { result: [{ meta: { regularMarketPrice: 0 } }] } }), null);
  assert.equal(m.extraerYahoo(null), null);
});

test('Stooq: lee el cierre y rechaza N/D', () => {
  const ok = m.extraerStooq('Symbol,Date,Time,Open,High,Low,Close,Volume\nAAPL.US,2026-12-04,22:00:09,270.1,272.0,269.5,271.25,40000000');
  assert.equal(ok.precio, 271.25);
  assert.equal(m.extraerStooq('Symbol,Date,Time,Open,High,Low,Close,Volume\nXAUUSD,N/D,N/D,N/D,N/D,N/D,N/D,N/D'), null);
  assert.equal(m.extraerStooq(''), null);
});

test('Gold-API: precio válido o null', () => {
  assert.equal(m.extraerOroApi({ name: 'Gold', price: 4210.55, symbol: 'XAU', updatedAt: '2026-12-06T12:00:00Z' }).precio, 4210.55);
  assert.equal(m.extraerOroApi({ price: -1 }), null);
  assert.equal(m.extraerOroApi({}), null);
});

test('formato de precio: más decimales para valores pequeños', () => {
  assert.equal(m.formatoPrecio(97000.456), '97000.46');
  assert.equal(m.formatoPrecio(2.1234), '2.123');
  assert.equal(m.formatoPrecio(0.123456), '0.12346');
  assert.equal(m.pct(110, 100), 10);
  assert.equal(m.pct(110, 0), null);
});

test('bolsa de EE. UU.: abierta en horario de semana, cerrada en fin de semana y de noche', () => {
  assert.equal(m.bolsaAbierta(new Date('2026-12-07T16:00:00Z')), true);   // lunes 11:00 Nueva York
  assert.equal(m.bolsaAbierta(new Date('2026-12-07T22:30:00Z')), false);  // lunes 17:30 Nueva York
  assert.equal(m.bolsaAbierta(new Date('2026-12-06T16:00:00Z')), false);  // domingo
});

test('actualización perezosa: solo marca como vencido lo que corresponde', () => {
  const ahora = Date.parse('2026-12-07T16:00:00Z');
  const hace = min => new Date(ahora - min * 60000).toISOString();
  const filas = [{ clave: 'cripto_1', actualizado_en: hace(30) }, { clave: 'metal_oro', actualizado_en: hace(5) }, { clave: 'accion_aapl', actualizado_en: hace(20) }];
  assert.deepEqual(m.gruposVencidos(filas, ahora, true), ['cripto', 'acciones']);
  assert.deepEqual(m.gruposVencidos(filas, ahora, false), ['cripto']);   // bolsa cerrada: no insiste cada 15 min
  assert.deepEqual(m.gruposVencidos([], ahora, true), ['cripto', 'metales', 'acciones']);
});

test('claves de mercado: separan Economía de Ecuador y habilitan el histórico', () => {
  assert.equal(m.esClaveMercado('cripto_1'), true);
  assert.equal(m.esClaveMercado('riesgo_pais'), false);
  assert.equal(claveHistorialValida('metal_oro'), true);
  assert.equal(claveHistorialValida('accion_nvda'), true);
  assert.equal(claveHistorialValida('cripto_9'), false);
  assert.equal(claveHistorialValida('riesgo_pais'), true);
  assert.equal(claveHistorialValida('x; drop table'), false);
});

test('frescura de mercados: umbrales por tipo', () => {
  assert.equal(limiteHoras('cripto_1'), 3);
  assert.equal(limiteHoras('metal_plata'), 6);
  assert.equal(limiteHoras('accion_msft'), 72);
  assert.equal(limiteHoras('riesgo_pais'), 72);
  const ahora = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(enriquecerFrescura({ clave: 'cripto_1', valor: '1', actualizado_en: '2026-12-06T07:00:00Z' }, ahora).estado_frescura, 'desactualizado');
  assert.equal(enriquecerFrescura({ clave: 'cripto_1', valor: '1', actualizado_en: '2026-12-06T11:00:00Z' }, ahora).estado_frescura, 'vigente');
});

test('tasas: valida y normaliza una fila correcta', () => {
  const r = t.validarFila({ tipo: 'plazo_fijo', entidad: ' Banco  X ', producto: 'Depósito a plazo', plazo: '31 a 60 días', tasa: '3,25', tasa_max: '4.5', fecha_dato: '2026-11-01', fuente_url: 'https://banco.ec/tasas.pdf', categoria_entidad: 'banco' });
  assert.equal(r.error, undefined);
  assert.equal(r.fila.entidad, 'Banco X');
  assert.equal(r.fila.tasa, 3.25);
  assert.equal(r.fila.tasa_max, 4.5);
  assert.equal(r.fila.plazo, '31 a 60 días');
});

test('tasas: rechaza tipos, tasas, fechas y enlaces inválidos', () => {
  const base = { tipo: 'ahorro', entidad: 'Banco X', producto: 'Cuenta', tasa: '1.5', fecha_dato: '2026-11-01' };
  assert.ok(t.validarFila({ ...base, tipo: 'otro' }).error);
  assert.ok(t.validarFila({ ...base, tasa: '85' }).error);
  assert.ok(t.validarFila({ ...base, tasa: 'abc' }).error);
  assert.ok(t.validarFila({ ...base, tasa: '5', tasa_max: '3' }).error);
  assert.ok(t.validarFila({ ...base, fecha_dato: '01/11/2026' }).error);
  assert.ok(t.validarFila({ ...base, fuente_url: 'javascript:alert(1)' }).error);
  assert.ok(t.validarFila({ ...base, fuente_url: 'http://inseguro.ec' }).error);
  assert.ok(t.validarFila({ ...base, entidad: '' }).error);
});

test('tasas: antigüedad del dato (vigente hasta 50 días)', () => {
  const ahora = Date.parse('2026-12-06T12:00:00Z');
  assert.deepEqual(t.estadoFrescura('2026-11-01', ahora), { edad_dias: 35, estado_frescura: 'vigente' });
  assert.equal(t.estadoFrescura('2026-09-01', ahora).estado_frescura, 'desactualizado');
  assert.equal(t.estadoFrescura('no-fecha', ahora).estado_frescura, 'sin_dato');
});

test('Kraken: respaldo de criptomonedas con variación del día', () => {
  const r = m.extraerKraken({ error: [], result: { XXBTZUSD: { c: ['97000.0', '1'], o: '96000.0' }, XETHZUSD: { c: ['3600', '1'], o: '3650' }, XXRPZUSD: { c: ['2.1', '1'], o: '2.0' } } });
  assert.deepEqual(r.map(x => x.sym), ['BTC', 'ETH', 'XRP']);
  assert.equal(r[0].variacion, 1.04);
  assert.deepEqual(m.extraerKraken({ result: {} }), []);
});

test('Nasdaq y Finnhub: extraen precio y variación o devuelven null', () => {
  const n = m.extraerNasdaq({ data: { primaryData: { lastSalePrice: '$1,138.81', percentageChange: '-7.81%' } } });
  assert.equal(n.precio, 1138.81); assert.equal(n.variacion, -7.81);
  assert.equal(m.extraerNasdaq({ data: null }), null);
  assert.equal(m.extraerFinnhub({ c: 110, pc: 100, t: 1796000000 }).variacion, 10);
  assert.equal(m.extraerFinnhub({ c: 0 }), null);
});

// ── BCE: lectura de la página oficial de tasas ──
const bce = require('../src/tasas_bce');
const celda = (...c) => '<tr>' + c.map(x => `<td class="x1">${x}</td>`).join('') + '</tr>';
const HTML_BCE = `<html><body><table>
${celda('TASAS DE INTERÉS ACTIVAS EFECTIVAS MÁXIMAS')}${celda('Diciembre 2026')}
${celda('Productivo Corporativo', '', '', '7,57')}${celda('Vivienda de Interés Público', '', '', '4,99')}${celda('Vivienda de Interés Social', '', '', '4,99')}${celda('Inmobiliario<sup>3</sup>', '', '', '9,16')}${celda('Microcrédito Minorista', '', '', '28,23')}
</table><p>TASAS DE INTERÉS ACTIVAS EFECTIVAS REFERENCIALES</p><table>${celda('Diciembre 2026')}
${celda('1. TASAS DE INTERÉS ACTIVAS EFECTIVAS REFERENCIALES VIGENTES')}
${celda('Productivo Corporativo', '', '', '6,94')}${celda('Vivienda de Interés Público', '', '', '4,99')}${celda('Vivienda de Interés Social', '', '', '4,99')}${celda('Inmobiliario', '', '', '8,37')}
${celda('2. TASAS DE INTERÉS PASIVAS EFECTIVAS PROMEDIO POR INSTRUMENTO')}
${celda('Depósitos a plazo*', '4,91', 'Depósitos de Ahorro', '1,62')}${celda('Depósitos monetarios', '0,99')}
${celda('3. TASAS DE INTERÉS PASIVAS EFECTIVAS REFERENCIALES POR PLAZO')}
${celda('Plazo 30-60', '4,02', 'Plazo 121-180', '4,27')}${celda('Plazo 61-90', '4,31', 'Plazo 181-360', '4,99')}${celda('Plazo 91-120', '4,38', 'Plazo 361 y más', '6,17')}
${celda('4. OTRAS TASAS REFERENCIALES')}${celda('Tasa Pasiva Referencial', '4,91', 'Tasa Legal', '6,94')}
</table></body></html>`;

test('BCE: lee mes, máximas, referenciales y pasivas de la página oficial', () => {
  const p = bce.parsearBce(HTML_BCE);
  assert.equal(p.error, undefined);
  assert.equal(p.mes, 12); assert.equal(p.anio, 2026);
  assert.deepEqual(p.max, { vip: 4.99, vis: 4.99, inmobiliario: 9.16 });
  assert.deepEqual(p.ref, { vip: 4.99, vis: 4.99, inmobiliario: 8.37 });
  assert.equal(p.pas.plazo, 4.91); assert.equal(p.pas.ahorro, 1.62);
  assert.equal(p.plazo['361-mas'], 6.17); assert.equal(p.plazo['30-60'], 4.02);
});

test('BCE: genera 11 filas con las mismas claves del SQL inicial', () => {
  const f = bce.filasBce(bce.parsearBce(HTML_BCE));
  assert.equal(f.length, 11);
  const inm = f.find(x => x.producto === 'Inmobiliario (referencial / máxima)');
  assert.equal(inm.tasa, 8.37); assert.equal(inm.tasa_max, 9.16); assert.equal(inm.fecha_dato, '2026-12-01');
  assert.ok(f.every(x => x.entidad === 'Sistema financiero (BCE)' && x.plazo !== undefined));
});

test('BCE: si el formato cambia no escribe datos parciales', () => {
  assert.ok(bce.parsearBce(HTML_BCE.replace('Inmobiliario', 'Otro')).error);
  assert.equal(bce.parsearBce('<html>mantenimiento</html>'), null);
});

// ── Histórico público externo ──
const he = require('../src/historial_externo');
test('histórico: Stooq, Yahoo, CoinGecko y Kraken se leen y descartan valores inválidos', () => {
  const st = he.parseStooqHist('Date,Open,High,Low,Close,Volume\n2026-12-01,1,2,0.5,4200.5,0\n2026-12-02,1,2,0.5,0,0\nbasura', 'USD/onza');
  assert.equal(st.length, 1); assert.equal(st[0].valor, 4200.5);
  const y = he.parseYahooHist({ chart: { result: [{ timestamp: [1796000000, 1796086400, 1796172800], indicators: { quote: [{ close: [100, null, 102.5] }] } }] } }, 'USD');
  assert.deepEqual(y.map(p => p.valor), [100, 102.5]);
  assert.equal(he.parseCoinGeckoHist({ prices: [[1796000000000, 97000], [1796086400000, 'x']] }, 'USD').length, 1);
  const k = he.parseKrakenHist({ error: [], result: { XXBTZUSD: [[1796000000, '1', '2', '0', '96000.5', '9', '1', 3]], last: 1 } }, 'USD');
  assert.equal(k[0].valor, 96000.5);
  assert.deepEqual(he.parseYahooHist(null, 'USD'), []);
});
test('histórico: SBU oficial y símbolo de cripto desde la etiqueta', () => {
  const s = he.serieSbu();
  assert.equal(s.length, 11); assert.equal(s[0].valor, 366); assert.equal(s.at(-1).valor, 482);   // 2026: USD 482
  assert.equal(he.simboloDe('Bitcoin (BTC)'), 'BTC');
  assert.equal(he.simboloDe('Oro'), null);
});
test('histórico: la serie externa se fusiona con lo registrado por EcuaNews sin duplicar días', () => {
  const { construirSerie } = require('../src/historial');
  const ext = he.serieSbu().slice(-2);
  const r = construirSerie({ filas: [{ valor: 482, unidad: 'USD/mes', fuente: 'Ministerio', registrado_en: '2026-01-03T10:00:00Z' }], externos: ext, actual: { valor: '482', unidad: 'USD/mes', actualizado_en: '2026-01-03T10:00:00Z' } });
  assert.equal(r.length, 3); assert.equal(r.at(-1).valor, 482);
});
