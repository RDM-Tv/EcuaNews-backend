const test = require('node:test');
const assert = require('node:assert/strict');
const { tokenAdminValido } = require('../src/seguridad');

test('el token administrativo no se acepta en parámetros de URL', () => {
  const anterior = process.env.ADMIN_TOKEN;
  process.env.ADMIN_TOKEN = 'una-clave-administrativa-larga-y-unica';
  try {
    assert.equal(tokenAdminValido({ query: { token: process.env.ADMIN_TOKEN }, headers: {} }), false);
    assert.equal(tokenAdminValido({ query: {}, headers: { 'x-admin-token': process.env.ADMIN_TOKEN } }), true);
    assert.equal(tokenAdminValido({ query: {}, headers: { 'x-admin-token': 'incorrecta' } }), false);
  } finally {
    if (anterior === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = anterior;
  }
});

const { hostPrivado } = require('../src/urlsegura');
test('los destinos locales y las IP privadas se bloquean en redirecciones HTTP', () => {
  for (const host of ['localhost', '127.0.0.1', '10.0.0.8', '172.20.1.1', '192.168.1.1', '169.254.169.254', 'metadata.internal', '::1']) {
    assert.equal(hostPrivado(host), true, `${host} debe bloquearse`);
  }
  assert.equal(hostPrivado('feeds.example.org'), false);
});
