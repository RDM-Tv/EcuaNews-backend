const test = require('node:test');
const assert = require('node:assert/strict');

// Credenciales de prueba: no se realizan solicitudes de red en este test.
process.env.SUPABASE_URL ||= 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY ||= 'test-anon-key';

const { cleanOldNews } = require('../src/fetcher');

test('retención histórica: la limpieza automática no elimina noticias', async () => {
  const resultado = await cleanOldNews();
  assert.deepStrictEqual(resultado, {
    eliminadas: 0,
    modo: 'retencion_historica_no_destructiva',
  });
});
