const test = require('node:test');
const assert = require('node:assert/strict');
const { parseUsgs, parseEmsc, parseGeofon, combinar, enEcuador } = require('../src/sismos');
const { filasDeTabla } = require('../src/html');
const { evaluar, OFICIALES } = require('../src/emergencias');
const { verificarFacebook } = require('../src/verificar');
const { FEEDS, SOLO_ALERTAS } = require('../src/feeds.config');

const t0 = Date.parse('2026-12-04T15:00:00Z');
test('sismos: las tres redes se leen y el mismo sismo no se repite', () => {
  const usgs = parseUsgs({ features: [{ properties: { mag: 4.7, place: '20 km de Esmeraldas', time: t0, url: 'https://usgs/x' }, geometry: { coordinates: [-79.6, 0.9, 12] } }] });
  const emsc = parseEmsc({ features: [{ properties: { mag: 4.6, flynn_region: 'ECUADOR', time: new Date(t0 + 30000).toISOString(), lat: 0.95, lon: -79.5, depth: 10, unid: 'abc123' } }] });
  const geo = parseGeofon('#EventID|Time|Lat|Lon|Depth|Author|Catalog|Contributor|ContribID|MagType|Mag|MagAuthor|Loc\ngfz1|2026-12-04T15:01:00|0.9|-79.6|11|x|y|z|w|mb|4.8|a|Near coast of Ecuador');
  const r = combinar([usgs, emsc, geo]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].fuentes.sort(), ['EMSC', 'GEOFON', 'USGS']);
  assert.equal(r[0].mag, 4.7);                         // se muestra el dato de USGS
  assert.match(parseEmsc({ features: [{ properties: { unid: 'abc123', time: new Date().toISOString(), mag: 4, lat: 0, lon: -78 } }] })[0].url, /emsc-csem\.org.*abc123/);
});
test('sismos: se descartan los de fuera de Ecuador y los menores de 3,5', () => {
  assert.equal(enEcuador(-1.2, -78.5), true);          // continente
  assert.equal(enEcuador(-0.7, -90.4), true);          // Galápagos
  assert.equal(enEcuador(4.6, -74.1), false);          // Colombia
  const lejos = parseUsgs({ features: [{ properties: { mag: 5.5, place: 'Bogotá', time: t0 }, geometry: { coordinates: [-74.1, 4.6, 10] } }, { properties: { mag: 3.0, place: 'Quito', time: t0 }, geometry: { coordinates: [-78.5, -0.2, 10] } }] });
  assert.equal(combinar([lejos]).length, 0);
});
test('tabla de eventos: arma un titular con magnitud y lugar', () => {
  const html = '<table><tr><th>Fecha</th><th>Magnitud</th><th>Referencia</th></tr><tr><td>2026-12-04 10:12:33</td><td>4,6</td><td>Esmeraldas</td></tr><tr><td>2026-12-03 02:00:00</td><td>3.8</td><td>Manabí</td></tr></table>';
  const f = filasDeTabla(html, 'Sismo: ');
  assert.equal(f.length, 2);
  assert.match(f[0].title, /^Sismo de magnitud 4\.6: Esmeraldas/);
  assert.equal(f[0].pubDate, '2026-12-04T10:12:33-05:00');
  assert.equal(evaluar(f[0].title, '').nivel, 2);
  assert.equal(filasDeTabla('<p>sin tabla</p>').length, 0);
});
test('emergencias: tsunamis, avisos en inglés del PTWC y salud', () => {
  assert.equal(evaluar('Tsunami Warning for Ecuador and Peru', '').nivel, 3);
  assert.equal(evaluar('Tsunami Watch in effect for Galapagos', '').nivel, 2);
  assert.equal(evaluar('Tsunami Information Statement', 'No tsunami threat exists for Ecuador').nivel, 0);
  assert.equal(evaluar('Evento de tsunami: 2026-12-04 · sin amenaza para Ecuador', '').nivel, 0);
  assert.equal(evaluar('MSP declara alerta epidemiológica por dengue en Manabí', '').nivel, 2);
  assert.equal(evaluar('Salud inaugura nuevo centro en Cuenca', '').nivel, 0);
});
test('fuentes nuevas: configuradas, sin ids repetidos y las de alerta se evalúan', () => {
  const ids = FEEDS.map(f => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['inocar_eventos', 'igepn_ultimos', 'tsunami_ptwc', 'ecu911', 'defensa', 'salud_msp', 'iess', 'informanta', 'poderinformativo_fb']) assert.ok(ids.includes(id), id);
  assert.deepEqual(SOLO_ALERTAS.sort(), ['igepn_ultimos', 'inocar_eventos', 'tsunami_ptwc']);
  for (const id of SOLO_ALERTAS) assert.ok(OFICIALES.includes(id));
  assert.ok(!OFICIALES.includes('iess'));              // el IESS es solo noticias
  assert.equal(FEEDS.find(f => f.id === 'olamanta_fb').url, 'https://fetchrss.com/feed/1xZZ9vFSPCw61xZZ9F5H414M.rss');
  assert.equal(FEEDS.find(f => f.id === 'informatemanabi_fb').url, 'https://fetchrss.com/feed/1xZZ9vFSPCw61xZZH52NtGiB.rss');
  assert.equal(FEEDS.find(f => f.id === 'poderinformativo_fb').url, 'https://fetchrss.com/feed/1xZZ9vFSPCw61xZda5COzBxy.rss');
  const inf = FEEDS.find(f => f.id === 'informanta');
  assert.equal(inf.url, 'https://fetchrss.com/feed/1xZZ9vFSPCw61xZdb89cm1DO.rss');
  assert.equal(inf.fb, true);
  assert.ok(inf.verifica.test('InforManta on Facebook'));
  assert.ok(!FEEDS.some(f => f.id === 'sondemanta'));
});
test('las fuentes que Render no puede leer son portales de consulta directa, no fallas', () => {
  for (const id of ['iess', 'inocar', 'igepn_ultimos']) assert.equal(FEEDS.find(f => f.id === id).referencia, true, id);
  assert.ok(FEEDS.find(f => f.id === 'igepn_sismos').alt[0].includes('politepaul.com'));
  assert.ok(FEEDS.find(f => f.id === 'igepn').alt[0].includes('politepaul.com'));
});
test('politepaul: si el feed es de InforManta no se publica como IG-EPN', () => {
  const ig = FEEDS.find(f => f.id === 'igepn');
  const deInforManta = { title: 'InforManta', items: [{ link: 'https://www.facebook.com/informanta/posts/1' }] };
  const v = verificarFacebook(ig, deInforManta, FEEDS);
  assert.equal(v.ok, false); assert.equal(v.duenio.id, 'informanta');
  assert.equal(verificarFacebook(ig, { title: 'Noticias IG-EPN', items: [] }, FEEDS).ok, true);
  assert.equal(verificarFacebook(ig, { title: 'Feed', items: [] }, FEEDS).ok, null);   // sin pistas + estricto → no se publica
});
