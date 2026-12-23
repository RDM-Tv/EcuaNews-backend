const test = require('node:test');
const assert = require('node:assert/strict');
const { parseUsgs, parseEmsc, parseGeofon, combinar, enEcuador } = require('../src/sismos');
const { filasDeTabla } = require('../src/html');
const { evaluar, OFICIALES } = require('../src/emergencias');
const { verificarFacebook, construirDuenos, hostDesalineado } = require('../src/verificar');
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
// Desde la 4.5 el usuario puede reemplazar la URL de una fuente en backend/fuentes_sociales.json (FetchRSS, PolitePol…): se acepta esa URL o la de feeds.config.js
const urlEs = (f, esperada) => f.social ? /^https:\/\//.test(f.url) : f.url === esperada;
test('fuentes nuevas: configuradas, sin ids repetidos y las de alerta se evalúan', () => {
  const ids = FEEDS.map(f => f.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['inocar_eventos', 'igepn_ultimos', 'tsunami_ptwc', 'ecu911', 'defensa', 'salud_msp', 'iess', 'informanta', 'poderinformativo_fb']) assert.ok(ids.includes(id), id);
  assert.deepEqual([...SOLO_ALERTAS].sort(), ['igepn_ultimos', 'igepn_x', 'inocar_eventos', 'tsunami_ptwc']);
  for (const id of SOLO_ALERTAS) assert.ok(OFICIALES.includes(id));
  assert.ok(!OFICIALES.includes('iess'));              // el IESS es solo noticias
  assert.ok(urlEs(FEEDS.find(f => f.id === 'olamanta_fb'), 'https://rss.app/feeds/J94cASkIt8B6u8Hv.xml'));
  assert.ok(urlEs(FEEDS.find(f => f.id === 'informatemanabi_fb'), 'https://rss.app/feeds/lXd0FHlZZWDQuCqB.xml'));
  assert.ok(urlEs(FEEDS.find(f => f.id === 'poderinformativo_fb'), 'https://rss.app/feeds/VoPa3ratOfUj9d0Y.xml'));
  const inf = FEEDS.find(f => f.id === 'informanta');
  assert.ok(urlEs(inf, 'https://rss.app/feeds/Sv2kzLivq8Y271Q7.xml'));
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

const urlDe = f => [f.url, ...(f.alt || [])];   // v4.5: las fuentes con sitio propio conservan el feed de politepaul como último alterno
test('feeds de politepaul: nueve direcciones, sin repetir y cada una con su medio', () => {
  const esperadas = { igepn_x: 'Nf7rnxlIeE1u', andersonboscan: 'Pym9AQN1EOqv', ecuavisa_x: 'MCaSdyjSkxh8', teleamazonas_x: 'GwBmAqKhRy1Z', ecuadorinmediato: 'siOjozbuhXDl', lahistoria: 'ZnLwyWxtCWPj', laposta: 'nvGeo8S8uAUr', eldato: 'aHiq4EZnJSOO', expreso_x: 'SFjYYrM2B1s8' };
  for (const [id, code] of Object.entries(esperadas)) assert.ok(urlDe(FEEDS.find(f => f.id === id)).includes(`https://politepaul.com/fd/${code}.xml`), id);
  const urls = FEEDS.filter(f => f.url.includes('politepaul')).map(f => f.url);
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(FEEDS.find(f => f.id === 'igepn_x').soloAlertas, true);
  // Ecuavisa, Teleamazonas y Expreso ya existían: el feed nuevo guarda las notas con el medio original
  for (const [id, base] of [['ecuavisa_x', 'ecuavisa'], ['teleamazonas_x', 'teleamazonas'], ['expreso_x', 'expreso']]) { assert.equal(FEEDS.find(f => f.id === id).comparte, base); assert.ok(FEEDS.find(f => f.id === base)); }
});
test('politepaul: un feed cruzado (Teleamazonas en la URL de Ecuavisa) se guarda con el medio correcto', () => {
  const eva = FEEDS.find(f => f.id === 'ecuavisa_x');
  const v = verificarFacebook(eva, { title: 'Teleamazonas', items: [{ link: 'https://x.com/teleamazonasec/status/1' }] }, FEEDS);
  assert.equal(v.ok, false); assert.equal(v.duenio.id, 'teleamazonas_x');
  assert.equal(verificarFacebook(eva, { title: 'Ecuavisa', items: [] }, FEEDS).ok, true);
});
test('emergencias: un tuit del IG-EPN con "evento sísmico" y magnitud se evalúa', () => {
  assert.equal(evaluar('Evento sísmico M 5.1 Esmeraldas #IGEPN', '').nivel, 3);
  assert.equal(evaluar('Evento sísmico, magnitud 4.5, cerca de Quito', '').nivel, 2);
});
test('guardar de nuevo una noticia no borra la imagen ya completada', () => {
  const { separarPorImagen } = require('../src/imgutil');
  const lotes = separarPorImagen([{ id: 1, img_url: 'https://i/a.jpg', titulo: 'a' }, { id: 2, img_url: null, titulo: 'b' }]);
  assert.equal(lotes.length, 2);
  assert.ok('img_url' in lotes[0][0]);
  assert.ok(!('img_url' in lotes[1][0]));          // sin imagen → la columna no se envía, así no se pisa
  assert.equal(separarPorImagen([]).length, 0);
});

test('enlace de cada nota: usa <link>, <guid> o la dirección del texto; nunca la del feed', () => {
  const { enlaceDeItem } = require('../src/enlaces');
  assert.equal(enlaceDeItem({ link: 'https://x.com/a/status/1' }), 'https://x.com/a/status/1');
  assert.equal(enlaceDeItem({ link: '', guid: 'https://x.com/a/status/2' }), 'https://x.com/a/status/2');
  assert.equal(enlaceDeItem({ guid: '1234567', content: '<p>Nota: <a href="https://www.ecuavisa.com/noticias/n-1">leer</a></p>' }), 'https://www.ecuavisa.com/noticias/n-1');
  assert.equal(enlaceDeItem({ guid: 'abc', contentSnippet: 'Mira esto https://www.expreso.ec/nota-9. pic.twitter.com/zzz' }), 'https://www.expreso.ec/nota-9');
  assert.equal(enlaceDeItem({ guid: 'abc', contentSnippet: 'solo texto y pic.twitter.com/zzz https://pbs.twimg.com/m.jpg' }), null);
  assert.equal(enlaceDeItem({}), null);
});
test('red: los fallos pasajeros se reintentan, los demás no', () => {
  const { esErrorDeRed } = require('../src/http');
  assert.equal(esErrorDeRed({ code: 'ETIMEDOUT' }), true);
  assert.equal(esErrorDeRed({ code: 'ENETUNREACH', message: 'x' }), true);
  assert.equal(esErrorDeRed({ message: 'stream has been aborted' }), true);
  assert.equal(esErrorDeRed({ message: 'Request failed with status code 403' }), false);
});

test('feeds de politepaul de organismos: ocho direcciones y Presidencia solo como portal', () => {
  const esperadas = { inamhi_x: 'nZRPtDI93ekM', iess_x: 'Cj4ByjqApdfz', salud_msp_x: 'XarIMFm3Ijhf', policia_nacional: '6X5hq6h3EPzO', defensa_x: 'UOCHQK8Up4As', biess: '9AWjQGK3o5sL', ant: '0CF39k8nDJmh' };
  for (const [id, code] of Object.entries(esperadas)) assert.ok(urlDe(FEEDS.find(f => f.id === id)).includes(`https://politepaul.com/fd/${code}.xml`), id);
  for (const [id, base] of [['inamhi_x', 'inamhi'], ['iess_x', 'iess'], ['salud_msp_x', 'salud_msp'], ['defensa_x', 'defensa']]) { assert.equal(FEEDS.find(f => f.id === id).comparte, base); assert.ok(FEEDS.find(f => f.id === base)); }
  const pres = FEEDS.find(f => f.id === 'presidencia');
  assert.equal(pres.referencia, true);                        // x.com/Presidencia_Ec no es un feed: no se intenta leer
  const urls = FEEDS.filter(f => f.url.includes('politepaul')).map(f => f.url);
  assert.equal(new Set(urls).size, urls.length);
});
test('x.com no es "de" ningún medio: los tuits de un feed no se descartan por existir el perfil de Presidencia', () => {
  const d = construirDuenos(FEEDS);
  assert.equal(d.has('x.com'), false);
  assert.equal(hostDesalineado(FEEDS.find(f => f.id === 'laposta'), 'https://x.com/laposta_ec/status/1', d), false);
  assert.equal(hostDesalineado(FEEDS.find(f => f.id === 'inamhi'), 'https://www.inamhi.gob.ec/alerta-1/', d), false);
});
test('verificación de los feeds de organismos', () => {
  const iess = FEEDS.find(f => f.id === 'iess_x');
  assert.ok(iess.verifica.test('https://x.com/iess_ecuador/status/1'));
  assert.ok(!iess.verifica.test('https://x.com/biess_ec/status/1'));
  const ant = FEEDS.find(f => f.id === 'ant');
  assert.ok(ant.bing && ant.html, 'ANT se lee por su sitio con respaldo Bing y portada');
  const v = verificarFacebook(FEEDS.find(f => f.id === 'biess'), { title: 'BIESS', items: [] }, FEEDS);
  assert.equal(v.ok, true);
});

test('frescura: mide la antigüedad de lo más reciente y reconoce los feeds generados', () => {
  const { edadUltimoContenidoHoras, esGenerado } = require('../src/frescura');
  const ahora = Date.parse('2026-12-05T18:30:00Z');
  const h = edadUltimoContenidoHoras([{ pubDate: 'Fri, 04 Dec 2026 22:48:21 +0000' }, { isoDate: '2026-12-05T00:00:31.000Z' }], ahora);
  assert.ok(h > 18 && h < 18.6, String(h));               // el caso real de Poder Informativo
  assert.equal(edadUltimoContenidoHoras([], ahora), null);
  assert.equal(edadUltimoContenidoHoras([{ title: 'sin fecha' }], ahora), null);
  assert.equal(esGenerado(FEEDS.find(f => f.id === 'poderinformativo_fb')), true);
  assert.equal(esGenerado(FEEDS.find(f => f.id === 'laposta')), true);
  assert.equal(esGenerado(FEEDS.find(f => f.id === 'elcomercio')), false);
});

test('Facebook: cinco páginas, y cada título real solo coincide con su propia fuente', () => {
  const real = { olamanta_fb: 'OlaManta Page', informatemanabi_fb: 'Infórmate Manabí Page', informanta: 'InforManta Page', poderinformativo_fb: 'Poder Informativo Page', noticiasmanta_fb: 'Noticias Manta  Page' };
  const urls = { olamanta_fb: 'J94cASkIt8B6u8Hv', informatemanabi_fb: 'lXd0FHlZZWDQuCqB', informanta: 'Sv2kzLivq8Y271Q7', poderinformativo_fb: 'VoPa3ratOfUj9d0Y', noticiasmanta_fb: 'Qimtkn3KgNuMEEgb' };
  for (const [id, titulo] of Object.entries(real)) {
    const f = FEEDS.find(x => x.id === id);
    assert.ok(urlEs(f, `https://rss.app/feeds/${urls[id]}.xml`), id);
    assert.equal(f.fb, true);
    for (const otro of Object.keys(real)) assert.equal(FEEDS.find(x => x.id === otro).verifica.test(titulo), otro === id, `título de ${id} contra la regla de ${otro}`);
  }
});
test('Facebook vía rss.app: un feed cruzado (contenido de Noticias Manta en la URL de InforManta) se guarda con su medio', () => {
  const cruzado = { title: 'Noticias Manta  Page', items: [{ link: 'https://m.facebook.com/permalink.php?id=61571624485499&story_fbid=pfbid0zP', creator: 'Noticias Manta ' }] };
  const v = verificarFacebook(FEEDS.find(f => f.id === 'informanta'), cruzado, FEEDS);
  assert.equal(v.ok, false); assert.equal(v.duenio.id, 'noticiasmanta_fb');
  assert.equal(verificarFacebook(FEEDS.find(f => f.id === 'noticiasmanta_fb'), cruzado, FEEDS).ok, true);
});
test('publicaciones de Facebook: dos permalinks distintos no se funden en uno solo', () => {
  const { urlCanonica } = require('../src/dedup');
  const a = urlCanonica('https://m.facebook.com/permalink.php?id=100064763736343&story_fbid=pfbid031QpDN');
  const b = urlCanonica('https://m.facebook.com/permalink.php?id=100064763736343&story_fbid=pfbid02rJ27G');
  assert.notEqual(a, b);
  assert.equal(urlCanonica('https://www.facebook.com/reel/2250193115564356/'), urlCanonica('https://facebook.com/reel/2250193115564356'));
});
test('frescura: si el generador está al día pero la página no publica, no es falla del generador', () => {
  const { generadorVivo } = require('../src/frescura');
  const ahora = Date.parse('2026-12-06T01:40:00Z');
  assert.equal(generadorVivo({ lastBuildDate: 'Sun, 06 Dec 2026 01:33:23 GMT' }, ahora), true);     // OlaManta en rss.app
  assert.equal(generadorVivo({ lastBuildDate: 'Sat, 05 Dec 2026 17:45:27 -0000' }, ahora), false);  // 8 h atrás
  assert.equal(generadorVivo({}, ahora), false);                                                     // FetchRSS no trae lastBuildDate
  const { esGenerado } = require('../src/frescura');
  assert.equal(esGenerado(FEEDS.find(f => f.id === 'olamanta_fb')), true);
});
