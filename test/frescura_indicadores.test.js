const test = require('node:test');
const assert = require('node:assert/strict');
const { enriquecerFrescura } = require('../src/frescura_indicadores');

const ahora = Date.parse('2026-12-06T12:00:00.000Z');

test('marca como vigente un riesgo país verificado hace menos de 72 horas', () => {
  const r = enriquecerFrescura({ clave: 'riesgo_pais', valor: '650', actualizado_en: '2026-12-05T12:00:00.000Z' }, ahora);
  assert.equal(r.estado_frescura, 'vigente');
  assert.equal(r.edad_horas, 24);
});

test('marca como desactualizado un WTI con verificación de hace más de 7 días', () => {
  const r = enriquecerFrescura({ clave: 'petroleo_wti', valor: '58.2', actualizado_en: '2026-11-20T12:00:00.000Z' }, ahora);
  assert.equal(r.estado_frescura, 'desactualizado');
});

test('no presenta como vigente un indicador sin valor o sin fecha de verificación', () => {
  assert.equal(enriquecerFrescura({ clave: 'inflacion', valor: null }, ahora).estado_frescura, 'sin_dato');
  assert.equal(enriquecerFrescura({ clave: 'inflacion', valor: '1.2' }, ahora).estado_frescura, 'sin_dato');
});

test('no permite edad negativa si el reloj de la fuente está adelantado', () => {
  const r = enriquecerFrescura({ clave: 'sbu', valor: '482', actualizado_en: '2026-12-07T12:00:00.000Z' }, ahora);
  assert.equal(r.edad_horas, 0);
  assert.equal(r.estado_frescura, 'vigente');
});
