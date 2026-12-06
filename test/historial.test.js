const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFred, construirSerie, PERMITIDAS } = require('../src/historial');

test('historial: FRED ignora días sin cotización y valores malformados', () => {
  const r = parseFred('observation_date,DCOILWTICO\n2026-12-01,58.10\n2026-12-02,.\n2026-12-03,12x3\n2026-12-04,59.25');
  assert.deepEqual(r.map(x => x.valor), [58.1, 59.25]);
});
test('historial: une filas propias, serie externa y valor vigente sin repetir días', () => {
  const s = construirSerie({
    filas: [{ valor: '59.30', registrado_en: '2026-12-04T11:00:00Z', fuente: 'FRED' }],
    externos: [{ valor: 59.25, registrado_en: '2026-12-04T12:00:00Z' }, { valor: 58.1, registrado_en: '2026-12-01T12:00:00Z' }],
    actual: { valor: '60.00', unidad: 'USD/barril', actualizado_en: '2026-12-06T06:15:00Z' },
  });
  assert.deepEqual(s.map(x => x.valor), [58.1, 59.3, 60]);
  assert.ok(s.every((x, i) => i === 0 || Date.parse(x.registrado_en) > Date.parse(s[i - 1].registrado_en)));
});
test('historial: sin datos devuelve lista vacía y descarta valores no numéricos', () => {
  assert.deepEqual(construirSerie({}), []);
  assert.deepEqual(construirSerie({ filas: [{ valor: 'abc', registrado_en: '2026-12-01T00:00:00Z' }] }), []);
});
test('historial: solo claves conocidas', () => {
  assert.ok(PERMITIDAS.has('riesgo_pais'));
  assert.ok(!PERMITIDAS.has('../etc/passwd'));
});
