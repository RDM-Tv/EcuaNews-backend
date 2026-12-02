// Ejecutar con:  npm test
const test = require('node:test');
const assert = require('node:assert');
const { detectCategory: cat, detectCity: ciudad, esInternacional } = require('../src/classifier');
const { limpiarBusqueda, endpointPushValido, entero } = require('../src/seguridad');

test('lo del exterior es Internacional y no cae en ciudades', () => {
  assert.strictEqual(cat('Putin y Zelenski se reunirán en Estambul para hablar de paz', ''), 'internacional');
  assert.strictEqual(ciudad('Trump anuncia aranceles a México y Canadá', '', 'guayaquil'), 'internacional');
  assert.strictEqual(ciudad('Papa León XIV pide paz en Gaza', '', 'quito'), 'internacional');
});
test('si el titular nombra Ecuador sigue siendo nacional', () => {
  assert.strictEqual(esInternacional('Ecuador y España firman acuerdo', ''), false);
  assert.notStrictEqual(ciudad('Noboa viaja a España', '', null), 'internacional');
});
test('Deportes agrupa todo lo deportivo', () => {
  assert.strictEqual(cat('Real Madrid golea al Barcelona en Liga de España', ''), 'deportes');
  assert.strictEqual(cat('LDU y Emelec empatan sin goles en Quito', ''), 'deportes');
});
test('Educación', () => {
  assert.strictEqual(cat('Universidad de Cuenca abre matrículas para el nuevo ciclo', ''), 'educacion');
  assert.strictEqual(cat('Becas Senescyt: estos son los requisitos', ''), 'educacion');
});
test('Salud solo para temas médicos reales', () => {
  assert.strictEqual(cat('Brote de dengue en Manabí: Ministerio de Salud confirma casos', ''), 'salud');
  assert.notStrictEqual(cat('Cantante cae en pleno escenario y es llevada a un hospital', ''), 'salud');
});
test('Tecnología no incluye seguridad policial', () => {
  assert.strictEqual(cat('Robot humanoide aprende a cocinar', ''), 'tecnologia');
  assert.strictEqual(cat('Detienen a banda que robaba celulares', ''), 'seguridad');
  assert.strictEqual(cat('Ciberataque deja sin sistema a la Municipalidad', ''), 'tecnologia');
});
test('palabras completas: "noticia" no activa IA', () => {
  assert.notStrictEqual(cat('La noticia del día', ''), 'tecnologia');
});
test('seguridad: búsqueda y notificaciones', () => {
  assert.strictEqual(limpiarBusqueda('a'), '');
  assert.ok(!/[,()%*]/.test(limpiarBusqueda('hola,(mundo)%*')));
  assert.strictEqual(entero('abc', 50, 1, 250), 50);
  assert.strictEqual(entero('9999', 50, 1, 250), 250);
  assert.ok(endpointPushValido('https://fcm.googleapis.com/fcm/send/abc'));
  assert.ok(!endpointPushValido('http://fcm.googleapis.com/x'));
  assert.ok(!endpointPushValido('https://evil.example.com/x'));
});
