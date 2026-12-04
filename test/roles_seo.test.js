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

const { extraerRiesgo, extraerInflacion, extraerCanasta, extraerSbu, extraerSbu2027, extraerWti } = require('../src/indicadores');

test('indicadores: extrae riesgo país y fecha del BCE sin confundirlos', () => {
  assert.deepStrictEqual(extraerRiesgo('Riesgo País 573,47 03 Diciembre 2026 Puntos Básicos - Diaria'), { valor: '573.47', fecha: '03 Diciembre 2026' });
});
test('indicadores: extrae inflación anual y canasta desde texto INEC', () => {
  assert.strictEqual(extraerInflacion('Variación mensual 0,33 Variación anual 1,39 Variación acumulada 1,99'), '1.39');
  assert.strictEqual(extraerCanasta('costo de la Canasta Familiar Básica de Consumo se ubicó en USD 833,82'), '833.82');
});
test('indicadores: SBU 2026 y anuncio 2027 se reconocen por separado', () => {
  assert.strictEqual(extraerSbu('Salario Básico Unificado del año 2026, USD 482,00'), '482.00');
  assert.strictEqual(extraerSbu2027('Salario Básico Unificado aumentará a USD 500 desde enero de 2027'), '500.00');
  assert.strictEqual(extraerSbu2027('Salario Básico Unificado actual USD 482'), null);
});

test('fuentes oficiales de emergencias: las diez direcciones solicitadas están activas', () => {
  const { FEEDS } = require('../src/feeds.config');
  const ids = ['igepn','igepn_sismos','igepn_mapa_sismos','gestion_riesgos','alertas_ecuador','alertas_sgr','inamhi','inamhi_alertas','inocar','inocar_tsunamis'];
  for (const id of ids) { const f = FEEDS.find(x => x.id === id); assert.ok(f && f.activo && f.html && f.html.url, `falta fuente ${id}`); }
});

test('indicadores: WTI toma la última observación válida de FRED', () => {
  assert.deepStrictEqual(extraerWti('observation_date,DCOILWTICO\n2026-12-02,59.12\n2026-12-03,60.25\n2026-12-04,'), { valor: '60.25', fecha: '2026-12-03' });
  assert.strictEqual(extraerWti('observation_date,DCOILWTICO\n2026-12-04,'), null);
});
