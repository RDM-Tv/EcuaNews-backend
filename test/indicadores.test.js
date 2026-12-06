// Pruebas unitarias de extracción de indicadores: no requieren credenciales de Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(require.resolve('../src/indicadores'), 'utf8');
const sandbox = { module: { exports: {} }, exports: {}, require: name => name === 'axios' ? {} : require(name), console, Date, Intl, Number, String, RegExp };
vm.runInNewContext(src, sandbox, { filename: 'indicadores.js' });
const { extraerInflacion, extraerCanasta, extraerCombustible, extraerWti } = sandbox.module.exports;

test('INEC: extrae inflación anual con decimal español', () => {
  assert.equal(extraerInflacion('Variación mensual 0,33 Variación anual 1,39 Variación acumulada 1,99'), '1.39');
});

test('INEC: extrae costo mensual de canasta familiar', () => {
  assert.equal(extraerCanasta('Costo mensual nacional $ 837,36'), '837.36');
});

test('Combustibles: distingue el precio del surtidor de octanaje', () => {
  const texto = 'Gasolina Extra 85 octanos Precio oficial en bomba $3.124 Gasolina Ecopaís $3.124 Diésel Premium $3.063 Gasolina Súper (sugerido) $5.460';
  assert.equal(extraerCombustible(texto, 'Gasolina Extra'), '3.124');
  assert.equal(extraerCombustible(texto, 'Gasolina Ecopaís'), '3.124');
  assert.equal(extraerCombustible(texto, 'Diésel Premium'), '3.063');
  assert.equal(extraerCombustible(texto, 'Gasolina Súper'), '5.46');
});

test('FRED: ignora puntos de días sin cotización y toma último valor numérico', () => {
  const csv = 'observation_date,DCOILWTICO\n2026-12-02,59.21\n2026-12-03,.\n2026-12-04,58.75';
  const dato = extraerWti(csv);
  assert.equal(dato.valor, '58.75');
  assert.equal(dato.fecha, '2026-12-04');
});

test('FRED: devuelve null si no hay cotización numérica', () => {
  assert.equal(extraerWti('observation_date,DCOILWTICO\n2026-12-03,.'), null);
});

test('FRED: rechaza valores CSV malformados en lugar de interpretarlos como precios', () => {
  assert.equal(extraerWti('observation_date,DCOILWTICO\n2026-12-03,12x3'), null);
});

test('BCE: riesgo país con coma decimal y fecha', () => {
  const { extraerRiesgo } = sandbox.module.exports;
  assert.equal(extraerRiesgo('Riesgo País 575,43 puntos Fecha 04 Diciembre 2026').valor, '575.43');
});
