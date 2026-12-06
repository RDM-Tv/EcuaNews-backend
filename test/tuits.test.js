const test = require('node:test');
const assert = require('node:assert/strict');
const Parser = require('rss-parser');
const { esPolitePaul, adaptarPolitePaul, titular, linkUnico, esAvatar } = require('../src/tuits');
const { urlCanonica, idsDuplicados, Indice, esSocial } = require('../src/dedup');
const { evaluar, OFICIALES, CUENTAS_ALERTA } = require('../src/emergencias');
const { verificarFacebook } = require('../src/verificar');
const { extractImage } = (() => { try { return require('../src/fetcher'); } catch (e) { return {}; } })();
const { FEEDS } = require('../src/feeds.config');
const F = require('./fixtures/politepaul_real');
const parse = xml => new Parser().parseString(xml);

test('politepaul: se reconoce por su pie y se descartan las notas vacías', async () => {
  const p = await parse(F.riesgos);
  assert.equal(esPolitePaul(p), true);
  const a = adaptarPolitePaul(p);
  assert.equal(a.length, 4);                                   // 7 items: 2 vacíos repetidos + 1 solo con emoji se descartan
  assert.ok(a.every(x => x.title.length >= 10 && !/Delivered by/i.test(x.content)));
  assert.equal(esPolitePaul(await parse('<rss version="2.0"><channel><title>x</title><item><title>a</title></item></channel></rss>')), false);
});
test('cuenta con título = nombre de la cuenta: el titular sale del texto del tuit', async () => {
  const a = adaptarPolitePaul(await parse(F.emergencias));
  assert.equal(a.length, 4);
  assert.equal(a[1].title, 'Accidente de tránsito bajando el puente de la Av. Juan Tanca Marengo, vehículo volcado.');
  assert.ok(a.every(x => x.title !== 'Emergencias Ec'));
  assert.equal(a[3].title, 'Manabí vive un desastre sin precedentes por los estragos del fenómeno de El Niño.');
  assert.ok(a.every(x => !x.enclosure));                       // la foto de perfil NO es la imagen de la nota
});
test('enlaces únicos: #código, perfil de retuit y /photo/1 no hacen que todas parezcan la misma nota', async () => {
  for (const k of ['riesgos', 'informado', 'emergencias', 'marcador']) {
    const a = adaptarPolitePaul(await parse(F[k]));
    const canon = a.map(x => urlCanonica(x.link));
    assert.equal(new Set(canon).size, canon.length, k);
  }
  assert.equal(linkUnico('https://x.com/ecuainformado/status/2129403639215104085/photo/5', 't'), 'https://x.com/ecuainformado/status/2129403639215104085');
  assert.notEqual(urlCanonica(linkUnico('https://x.com/PoliciaEcuador', 'texto uno')), urlCanonica(linkUnico('https://x.com/PoliciaEcuador', 'texto dos')));
  assert.equal(linkUnico('https://www.primicias.ec/nota/', 't'), 'https://www.primicias.ec/nota/');   // no toca sitios que no son X
});
test('titulares: sin emojis iniciales, una sola línea, sin enlaces y de largo razonable', () => {
  assert.equal(titular('🔵 ⚖️ El TCE amplía la suspensión de Revolución Ciudadana\n\n📄 El juez extendió…'), 'El TCE amplía la suspensión de Revolución Ciudadana');
  assert.equal(titular('Aucas empata con Universidad Católica y deja para la última fecha la definición 🏆\n\n➡️ ow.ly/k1Pl510csUp'), 'Aucas empata con Universidad Católica y deja para la última fecha la definición 🏆');
  assert.equal(titular('¡Recuerda!\nAnte el Fenómeno El Niño, elige zonas seguras'), '¡Recuerda! — Ante el Fenómeno El Niño, elige zonas seguras');
  assert.ok(titular('palabra '.repeat(60)).length <= 150);
  assert.equal(titular('📍 Manabí | San Vicente\n\nLa SNGR, en coordinación con la'), 'Manabí | San Vicente — La SNGR, en coordinación con la');
});
test('imágenes: la foto de perfil se descarta; la foto del tuit se conserva', async () => {
  assert.equal(esAvatar('https://pbs.twimg.com/profile_images/1/abc_normal.jpg'), true);
  assert.equal(esAvatar('https://pbs.twimg.com/media/HY0pUkCXcAAjPEF?format=jpg&name=large'), false);
  const a = adaptarPolitePaul(await parse(F.informado));
  const conFoto = a.filter(x => x.enclosure);
  assert.equal(conFoto.length, 1);
  assert.match(conFoto[0].enclosure.url, /pbs\.twimg\.com\/media\//);
  const m = adaptarPolitePaul(await parse(F.marcador));
  assert.match(m[1].enclosure.url, /card_img/);
});
test('descripción vacía: el titular sale del título del tuit', async () => {
  const m = adaptarPolitePaul(await parse(F.marcador));
  assert.equal(m[0].title, 'Aucas empata con Universidad Católica y deja para la última fecha la definición de su cupo a la Copa Libertadores 2027 🏆');
  assert.match(m[1].title, /^#EnVivo/);
});
test('Emergencias Ec: la publicidad se excluye y los avisos se evalúan', () => {
  const f = FEEDS.find(x => x.id === 'emergencias_ec');
  assert.ok(f.excluir.test('¡Potencia tu marca con los expertos! Cobertura Multiplataforma'));
  assert.ok(!f.excluir.test('Accidente de tránsito bajando el puente'));
  assert.equal(evaluar('Un vehículo se incendió en vía a la costa, tráfico pesado.', '').nivel, 1);
  assert.equal(evaluar('Manabí vive un desastre sin precedentes por los estragos del fenómeno de El Niño.', '').nivel, 3);
  assert.equal(evaluar('Accidente de tránsito bajando el puente de la Av. Juan Tanca Marengo, vehículo volcado.', '').nivel, 0);
  assert.deepEqual(CUENTAS_ALERTA, ['emergencias_ec']);
  assert.ok(!OFICIALES.includes('emergencias_ec'));              // no es un organismo oficial: se rotula distinto
});
test('titular: una ubicación sola se une con la primera frase del tuit', async () => {
  const a = adaptarPolitePaul(await parse(F.riesgos));
  const orellana = a.find(x => /Orellana/.test(x.title));
  assert.match(orellana.title, /^Orellana \| Francisco de Orellana — La SNGR capacitó/);
  assert.equal(evaluar(orellana.title, orellana.content).nivel, 0);       // capacitación: no es emergencia
  const sanVicente = a.find(x => /Ante las fuertes lluvias/.test(x.title));
  assert.equal(evaluar(sanVicente.title, sanVicente.content).nivel, 2);
});
test('Riesgos Ec: capacitaciones no son emergencias; las evacuaciones sí', () => {
  assert.equal(evaluar('Orellana | Francisco de Orellana — La SNGR capacitó a Jóvenes en Acción en prevención de incendios forestales y evacuación', '').nivel, 0);
  assert.equal(evaluar('Manabí | San Vicente — Ante las fuertes lluvias, la SNGR participa en las labores de evacuación de familias', '').nivel, 2);
});
test('seis cuentas nuevas: URLs exactas, Riesgos Ec = Gestión de Riesgos y cada título solo coincide con su regla', () => {
  const u = { emergencias_ec: '9b19tI6YYR3H', ecuadoraldia365: '4trctBhBNaUw', riesgos_ec: '4hBIutQr9vh8', notivirales: 'ETjfs0soR1Fq', ecuadorinformado: 'KP3aGgeXZCBh', marcadorec: 'NIzGyyijrtXo' };
  for (const [id, c] of Object.entries(u)) assert.equal(FEEDS.find(f => f.id === id).url, `https://politepaul.com/fd/${c}.xml`, id);
  assert.equal(FEEDS.find(f => f.id === 'riesgos_ec').comparte, 'gestion_riesgos');
  assert.ok(OFICIALES.includes('gestion_riesgos'));
  const real = { emergencias_ec: 'Emergencias Ec (@EmergenciasEc) / X', ecuadoraldia365: 'Ecuador Al Día 365 (@ecuadoraldia365) / X', riesgos_ec: 'Riesgos Ecuador (@Riesgos_Ec) / X', notivirales: 'NotiVirales (@NotiViralesEc) / X', ecuadorinformado: 'Ecuador Informado (@ecuainformado) / X', marcadorec: 'Marcador (@marcadorec) / X' };
  for (const [id, t] of Object.entries(real)) for (const otro of Object.keys(real)) assert.equal(FEEDS.find(f => f.id === otro).verifica.test(t), otro === id, `título de ${id} contra ${otro}`);
  // y ninguna regla de las anteriores se confunde con estas cuentas
  for (const f of FEEDS.filter(x => x.verifica && !u[x.id])) for (const t of Object.values(real)) assert.equal(f.verifica.test(t), false, `${f.id} no debe coincidir con "${t}"`);
});
test('copia de un tuit nunca desplaza a la nota original del medio', () => {
  const t = 'Alias Cangrejo y 11 procesados de Tiguerones Fénix quedan en prisión preventiva';
  const tuit = { id: 'a', titulo: t, url: 'https://x.com/ecuadoraldia365/status/1', fuente_id: 'x', resumen: t, img_url: 'https://pbs.twimg.com/media/z', publicado_en: '2026-12-06T06:00:00Z' };
  const nota = { id: 'b', titulo: t, url: 'https://www.primicias.ec/nota-1/', fuente_id: 'primicias', resumen: '', img_url: null, publicado_en: '2026-12-06T06:30:00Z' };
  assert.deepEqual(idsDuplicados([tuit, nota]), ['a']);          // se borra el tuit, aunque tuviera foto
  assert.equal(esSocial(tuit.url), true);
  const ix = new Indice(); ix.agregar(tuit);
  assert.equal(ix.esDuplicada(nota), false);                     // el tuit llegó primero: la nota del medio SÍ se guarda
  const ix2 = new Indice(); ix2.agregar(nota);
  assert.equal(ix2.esDuplicada(tuit), true);                     // al revés: el tuit sobra
});
