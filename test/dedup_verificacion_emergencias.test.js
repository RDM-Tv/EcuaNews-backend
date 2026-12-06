const test = require('node:test');
const assert = require('node:assert/strict');
const { urlCanonica, tituloClave, idsDuplicados } = require('../src/dedup');
const { verificarFacebook, hostDesalineado, construirDuenos } = require('../src/verificar');
const { evaluar } = require('../src/emergencias');
const { primeraImagenHtml } = require('../src/imgutil');
const { FEEDS } = require('../src/feeds.config');

const fila = (id, titulo, url, o = {}) => ({ id, titulo, url, fuente_id: 'x', resumen: '', img_url: null, publicado_en: '2026-12-04T10:00:00Z', ...o });

test('URL canónica ignora rastreo, www y barra final', () => {
  assert.equal(urlCanonica('https://www.sitio.com/nota/1/?utm_source=fb&fbclid=abc'), urlCanonica('https://sitio.com/nota/1'));
  assert.notEqual(urlCanonica('https://sitio.com/?p=1'), urlCanonica('https://sitio.com/?p=2'));
});
test('duplicados: misma URL o mismo titular → se conserva la copia con imagen', () => {
  const t = 'Accidente en la vía a la Costa deja tres heridos';
  const r = idsDuplicados([fila('a', t, 'https://x.com/n1?utm_source=fb'), fila('b', t, 'https://www.x.com/n1', { img_url: 'https://i/1.jpg' })]);
  assert.deepEqual(r, ['a']);
  const r2 = idsDuplicados([fila('a', t, 'https://x.com/a'), fila('b', t.toUpperCase() + '.', 'https://y.com/b', { fuente_id: 'y' })]);
  assert.equal(r2.length, 1);
});
test('titulares distintos o muy cortos no se borran', () => {
  assert.deepEqual(idsDuplicados([fila('a', 'Última hora', 'https://x.com/1'), fila('b', 'Última hora', 'https://x.com/2')]), []);
  assert.deepEqual(idsDuplicados([fila('a', 'Gobierno anuncia nuevas medidas económicas hoy', 'https://x.com/1'), fila('b', 'Gobierno anuncia nuevas medidas de seguridad hoy', 'https://x.com/2')]), []);
});
test('Facebook: detecta cuando la URL pertenece a la otra página', () => {
  const ola = FEEDS.find(f => f.id === 'olamanta_fb'), inf = FEEDS.find(f => f.id === 'informatemanabi_fb');
  const delInforma = { title: 'Infórmate Manabí - Facebook', items: [{ link: 'https://www.facebook.com/informatemanabi/posts/1' }] };
  assert.equal(verificarFacebook(inf, delInforma, FEEDS).ok, true);
  const v = verificarFacebook(ola, delInforma, FEEDS);
  assert.equal(v.ok, false); assert.equal(v.duenio.id, 'informatemanabi_fb');
  assert.equal(verificarFacebook(ola, { title: 'Feed', items: [] }, FEEDS).ok, null);
});
test('un medio no publica notas del sitio de otro medio', () => {
  const d = construirDuenos(FEEDS), comercio = FEEDS.find(f => f.id === 'elcomercio');
  assert.equal(hostDesalineado(comercio, 'https://www.elcomercio.com/actualidad/x/', d), false);
  assert.equal(hostDesalineado(comercio, 'https://www.primicias.ec/noticias/x/', d), true);
  assert.equal(hostDesalineado(comercio, 'https://sitio-desconocido.com/x', d), false);
  const marea = FEEDS.find(f => f.id === 'lamarea');
  assert.equal(hostDesalineado(marea, 'https://www.eldiario.ec/manta/x', d), false);
});
test('emergencias: proyectos y talleres no cuentan; sismos y alertas sí', () => {
  assert.equal(evaluar('Proyecto Tsunamis en el Ecuador: Cartas de Inundación', '').nivel, 0);
  assert.equal(evaluar('Taller de capacitación sobre sismos para docentes', '').nivel, 0);
  assert.equal(evaluar('Sismo de magnitud 5.2 sacude Esmeraldas', '').nivel, 3);
  assert.equal(evaluar('Sismo de magnitud 4.6 en Manabí', '').nivel, 2);
  assert.equal(evaluar('IG-EPN: cambio de nivel de alerta en el volcán Sangay', '').nivel, 2);
  assert.equal(evaluar('INAMHI emite alerta roja por lluvias en el litoral', '').nivel, 3);
  assert.equal(evaluar('Informe volcánico semanal', 'Resumen de actividad').nivel, 0);
});
test('imágenes: toma data-src y URLs sin extensión; ignora logos y píxeles', () => {
  const html = '<img src="/logo.png" width="40"><img width="1" height="1" src="https://t.com/p.gif"><img data-src="https://cdn.sitio.com/foto?id=77&w=800" src="data:image/gif;base64,xx">';
  assert.equal(primeraImagenHtml(html), 'https://cdn.sitio.com/foto?id=77&w=800');
});
<<<<<<< HEAD
=======

test('la limpieza de duplicados de producción no borra noticias automáticamente', async () => {
  const { eliminarDuplicados } = require('../src/dedup');
  const filas = [fila('a','Un titular suficientemente largo para una noticia nacional','https://x.com/1'),fila('b','Un titular suficientemente largo para una noticia nacional','https://y.com/2')];
  let eliminaciones = 0;
  const query = { neq(){return this;}, gte(){return this;}, order(){return this;}, range(){return Promise.resolve({data:filas,error:null});} };
  const db = { from(){return {select(){return query;},delete(){eliminaciones++;return this;},in(){eliminaciones++;return Promise.resolve({error:null});}};} };
  const r=await eliminarDuplicados(db);
  assert.equal(r.eliminadas,0);assert.equal(r.modo,'revision_no_destructiva');assert.equal(eliminaciones,0);
});
>>>>>>> d9aa375 (actualizacion EcuaNews)
