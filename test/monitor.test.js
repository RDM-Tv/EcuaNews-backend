'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnosticarFuente, resumirFuentes } = require('../src/monitor');

const NOW = Date.parse('2026-12-12T18:00:00.000Z');

test('monitor: feed exitoso reciente se considera operativo', () => {
  const r = diagnosticarFuente({ id: 'igepn', nombre: 'IG-EPN', ok: true, lastOk: NOW - 10 * 60000 }, NOW);
  assert.equal(r.estado, 'operativa');
  assert.equal(r.edad_ultima_lectura_min, 10);
});

test('monitor: una última falla no borra el dato de la última lectura exitosa', () => {
  const r = diagnosticarFuente({ id: 'medio', ok: false, fails: 2, lastOk: NOW - 20 * 60000, error: 'timeout' }, NOW);
  assert.equal(r.estado, 'degradada');
  assert.equal(r.ultima_lectura_exitosa, new Date(NOW - 20 * 60000).toISOString());
  assert.equal(r.error, 'timeout');
});

test('monitor: fuente sin éxito previo y fuente antigua se distinguen', () => {
  assert.equal(diagnosticarFuente({ id: 'nueva', ok: false }, NOW).estado, 'fallando');
  assert.equal(diagnosticarFuente({ id: 'vieja', ok: true, lastOk: NOW - 4 * 3600000 }, NOW).estado, 'desactualizada');
});

test('monitor: ausencia de publicaciones no cambia la salud de la lectura', () => {
  const r = diagnosticarFuente({ id: 'feed', ok: true, lastOk: NOW - 5 * 60000, count: 0 }, NOW);
  assert.equal(r.estado, 'operativa');
});

test('monitor: resumen contabiliza todos los estados', () => {
  const r = resumirFuentes([
    { id: 'a', ok: true, lastOk: NOW - 1 },
    { id: 'b', ok: false },
    { id: 'c' },
  ], NOW);
  assert.equal(r.total, 3);
  assert.deepEqual(r.conteo, { operativas: 1, retrasadas: 0, degradadas: 0, fallando: 1, desactualizadas: 0, sin_verificar: 1, portales_referencia: 0 });
});


test('monitor: los portales de consulta directa no se clasifican como caídos', () => {
  const r = diagnosticarFuente({ id: 'portal', referencia: true, ok: null }, NOW);
  assert.equal(r.estado, 'referencia');
});
