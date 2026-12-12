'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fechaUtc, validarRangoArchivo } = require('../src/archivo');

test('archivo: convierte fechas al inicio y final del día UTC', () => {
  assert.equal(fechaUtc('2026-12-12'), '2026-12-12T05:00:00.000Z');
  assert.equal(fechaUtc('2026-12-12', true), '2026-12-13T04:59:59.999Z');
});

test('archivo: rechaza fechas imposibles y formatos ambiguos', () => {
  assert.equal(fechaUtc('2026-02-30'), null);
  assert.equal(fechaUtc('12/12/2026'), null);
  assert.equal(validarRangoArchivo('2026-02-30', '2026-03-01').ok, false);
});

test('archivo: rechaza rangos invertidos y acepta rangos válidos', () => {
  assert.equal(validarRangoArchivo('2026-12-13', '2026-12-12').ok, false);
  const r = validarRangoArchivo('2026-12-01', '2026-12-12');
  assert.equal(r.ok, true);
  assert.equal(r.desde, '2026-12-01T05:00:00.000Z');
  assert.equal(r.hasta, '2026-12-13T04:59:59.999Z');
});
