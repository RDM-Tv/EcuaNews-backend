const test = require('node:test');
const assert = require('node:assert/strict');
const { verificarGrupo, numerosConUnidad, discrepancias } = require('../src/verificacion');

const n = (id, medio, titulo, en, resumen = '') => ({ id, fuente_nombre: medio, fuente_id: medio, titulo, resumen, publicado_en: en, url: 'https://x/' + id });
const grupo = items => ({ comparacion: items, cantidad_medios: new Set(items.map(i => i.fuente_id)).size, cantidad_publicaciones: items.length, ultima_actualizacion: items.map(i => i.publicado_en).sort().at(-1) });

test('verificación: extrae cifras con unidad', () => {
  assert.deepEqual(numerosConUnidad('Accidente deja 3 heridos y 12 fallecidos'), [{ unidad: 'herido', valor: 3 }, { unidad: 'fallecido', valor: 12 }]);
});
test('verificación: detecta cifras distintas entre medios y las muestra sin decidir cuál es cierta', () => {
  const d = discrepancias([n(1, 'A', 'Bus cae a un abismo: 5 muertos', '2026-12-06T10:00:00Z'), n(2, 'B', 'Bus cae a un abismo: 7 muertos', '2026-12-06T11:00:00Z')]);
  assert.equal(d.length, 1);
  assert.deepEqual(d[0].cifras.map(c => c.valor), [5, 7]);
});
test('verificación: primera publicación, línea de tiempo ordenada y fuente oficial', () => {
  const g = grupo([n(2, 'Primicias', 'Sismo de magnitud 5 sacude Esmeraldas', '2026-12-06T10:30:00Z'), n(1, 'IG-EPN', 'Sismo de magnitud 5 en Esmeraldas', '2026-12-06T10:00:00Z')]);
  const v = verificarGrupo(g, Date.parse('2026-12-06T12:00:00Z'));
  assert.equal(v.primera_publicacion.medio, 'IG-EPN');
  assert.deepEqual(v.fuentes_oficiales, ['IG-EPN']);
  assert.deepEqual(v.linea_tiempo.map(x => x.medio), ['IG-EPN', 'Primicias']);
  assert.ok(v.coincidencias.includes('sismo'));
  assert.match(v.aviso, /no prueban/);
});
test('verificación: estado en desarrollo si hay publicaciones muy recientes', () => {
  const g = grupo([n(1, 'A', 'Incendio forestal en Loja', '2026-12-06T11:00:00Z'), n(2, 'B', 'Incendio forestal en Loja avanza', '2026-12-06T11:20:00Z'), n(3, 'C', 'Incendio forestal Loja', '2026-12-06T11:40:00Z')]);
  assert.equal(verificarGrupo(g, Date.parse('2026-12-06T12:00:00Z')).estado, 'en_desarrollo');
});
