const test = require('node:test');
const assert = require('node:assert');
process.env.SUPABASE_URL = 'http://x.co'; process.env.SUPABASE_ANON_KEY = 'k';
process.env.ADMIN_TOKEN = 'super-secreto-123';
process.env.ROLE_TOKENS = JSON.stringify({ editor: 'editor-clave-larga-1', analista: 'corta' });
const { tiene, claves, PERMISOS } = require('../src/roles');
const { sitemapXml } = require('../src/seo');

test('roles: el superadmin puede todo y el moderador no puede notificar ni ver seguridad', () => {
  assert.ok(tiene('superadmin', 'seguridad'));
  assert.ok(!tiene('moderador', 'notificar'));
  assert.ok(!tiene('editor', 'seguridad'));
  assert.ok(tiene('analista', 'exportar') && !tiene('analista', 'retirar'));
});
test('roles: solo se aceptan claves de rol de 12+ caracteres', () => {
  const roles = claves().map(c => c[0]);
  assert.deepStrictEqual(roles.sort(), ['editor', 'superadmin']);
  assert.ok(Object.keys(PERMISOS).includes('comercial'));
});
test('seo: el sitemap escapa caracteres especiales', () => {
  const x = sitemapXml([{ loc: 'https://e.com/n/1?a=1&b=2', lastmod: '2026-12-03T00:00:00Z' }]);
  assert.ok(x.includes('a=1&amp;b=2') && x.includes('<lastmod>2026-12-03T00:00:00.000Z</lastmod>'));
});
