'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test';
const test = require('node:test');
const assert = require('node:assert');
const { clasificarError, construirDiagnostico, aCsv, aTexto, causasRaiz } = require('../src/diagnostico');
const { evaluarCircuitos, debeOmitir, esGenerador } = require('../src/proveedores');
const { agruparHistorias } = require('../src/historias');
const { clasificarEvento, resumirMapa, seleccionarPorTipos } = require('../src/eventos');
const { senalesEditoriales } = require('../src/verificacion');
const { normalizarPrefs, coincide } = require('../src/alertas_config');
const { FEEDS } = require('../src/feeds.config');
const { provinciasDe, cantonesDe } = require('../src/geografia');

const ahora = Date.now(), hace = m => new Date(ahora - m * 60000).toISOString();

test('diagnóstico: clasifica errores HTTP y de red', () => {
  assert.equal(clasificarError('directo: Request failed with status code 404').categoria, 'enlace_roto');
  assert.equal(clasificarError('directo: Request failed with status code 403').categoria, 'bloqueado');
  assert.equal(clasificarError('getaddrinfo ENOTFOUND olamanta.tv').categoria, 'dns');
  assert.equal(clasificarError('bing: 12 resultados, 0 del sitio x.ec').categoria, 'sin_resultados');
  assert.equal(clasificarError('alterno: omitido: proveedor externo caído (circuito abierto)').categoria, 'omitido');
});

test('diagnóstico: detecta causa raíz común de un proveedor externo y exporta CSV/TXT', () => {
  const feeds = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase(), url: `https://politepaul.com/fd/${id}.xml`, alt: [], activo: true }))
    .concat([{ id: 'p', name: 'Pausada', url: 'https://x.ec/f', activo: false, pausada: 'duplicado' }]);
  const estados = new Map(feeds.slice(0, 3).map(f => [f.id, { ok: false, fails: 9, error: 'directo: Request failed with status code 404', detalle: ['directo: Request failed with status code 404'] }]));
  const d = construirDiagnostico({ feeds, estados, version: '4.5.0', ahora });
  assert.equal(d.causas_raiz.length, 1);
  assert.equal(d.causas_raiz[0].cantidad, 3);
  assert.match(d.causas_raiz[0].diagnostico, /politepaul\.com/);
  assert.equal(d.resumen.conteo.pausada, 1);
  const csv = aCsv(d);
  assert.ok(csv.startsWith('\ufeffid,nombre,estado'));
  assert.equal(csv.split('\r\n').length, 5);
  assert.match(aTexto(d), /CAUSAS RAÍZ COMPARTIDAS/);
  assert.match(aTexto(d), /EcuaNews 4\.5\.0/);
});

test('proveedores: el circuito se abre con 3+ fallos sin éxitos y se cierra al recuperarse', () => {
  const fallos = ['politepaul.com', 'politepaul.com', 'politepaul.com'].map(host => ({ host, ok: false }));
  let r = evaluarCircuitos(new Map(), fallos, ahora);
  assert.equal(r.cambios[0].evento, 'abierto');
  assert.ok(debeOmitir('https://politepaul.com/fd/x.xml', r.circuitos, 3));
  assert.ok(!debeOmitir('https://politepaul.com/fd/x.xml', r.circuitos, 8), 'cada 8 ciclos se sondea');
  assert.ok(!debeOmitir('https://eluniverso.com/rss', r.circuitos, 3), 'sitios propios no se omiten');
  r = evaluarCircuitos(r.circuitos, [{ host: 'politepaul.com', ok: true }, { host: 'politepaul.com', ok: false }], ahora);
  assert.equal(r.cambios[0].evento, 'cerrado');
  assert.ok(!debeOmitir('https://politepaul.com/x', r.circuitos, 3));
  assert.ok(esGenerador('https://rss.app/feeds/x.xml'));
});

test('configuración: ninguna fuente activa depende solo de politepaul y las pausadas explican por qué', () => {
  for (const f of FEEDS.filter(f => f.activo)) assert.ok(!/politepaul\.com/.test(f.url), `${f.id} aún usa politepaul como URL principal`);
  for (const f of FEEDS.filter(f => f.pausada)) { assert.equal(f.activo, false); assert.ok(f.pausada.length > 20); }
});

test('historias: agrupa un hecho, separa ampliaciones de repeticiones y calcula estado', () => {
  const n = [
    { id: '1', titulo: 'Incendio forestal consume 40 hectáreas en Loja', resumen: 'Bomberos combaten el fuego', fuente_id: 'a', fuente_nombre: 'A', categoria: 'general', publicado_en: hace(50) },
    { id: '2', titulo: 'Incendio forestal consume 40 hectáreas en Loja', resumen: 'Bomberos combaten el fuego', fuente_id: 'b', fuente_nombre: 'B', categoria: 'general', publicado_en: hace(45) },
    { id: '3', titulo: 'Incendio forestal en Loja ya afecta 120 hectáreas y evacuan dos barrios', resumen: 'Bomberos combaten el fuego en Loja; evacuan familias', fuente_id: 'c', fuente_nombre: 'C', categoria: 'general', publicado_en: hace(10) },
    { id: '9', titulo: 'Selección ecuatoriana convoca a 26 jugadores', resumen: 'Lista para las eliminatorias', fuente_id: 'a', fuente_nombre: 'A', categoria: 'deportes', publicado_en: hace(5) },
  ];
  const hs = agruparHistorias(n, { ahora });
  assert.equal(hs.length, 2);
  const incendio = hs.find(h => h.publicaciones === 3);
  assert.ok(incendio, 'las tres notas del incendio forman un solo hecho');
  assert.deepEqual(incendio.cronologia.map(c => c.tipo), ['primera', 'repeticion', 'ampliacion']);
  assert.equal(incendio.estado, 'en_desarrollo');
  assert.equal(incendio.primera_publicacion, hace(50));
  assert.equal(incendio.ultima_actualizacion, hace(10));
  assert.equal(hs.find(h => h.publicaciones === 1).estado, 'nueva');
});

test('eventos: clasifica tránsito, servicios públicos y alertas', () => {
  assert.ok(clasificarEvento('Accidente de tránsito en la vía Manta-Portoviejo').includes('accidente'));
  assert.ok(clasificarEvento('Cierran la vía por deslizamiento').includes('deslizamiento'));
  assert.ok(clasificarEvento('CNEL anuncia cortes de energía programados').includes('corte_energia'));
  assert.ok(clasificarEvento('Suspensión del servicio de agua potable en Quito').includes('suspension_agua'));
  assert.deepEqual(clasificarEvento('Barcelona vence a Emelec con gol al final'), []);
});

test('mapa: cuenta por provincia y cantón, filtra por tipo y reporta lo que no se pudo ubicar', () => {
  const n = [
    { id: 1, titulo: 'Accidente en Manta deja 2 heridos', publicado_en: hace(10) },
    { id: 2, titulo: 'Choque en Portoviejo', publicado_en: hace(20) },
    { id: 3, titulo: 'Sismo de 4.8 sacude Esmeraldas', publicado_en: hace(30) },
    { id: 4, titulo: 'Incendio en una bodega', publicado_en: hace(40) },
    { id: 5, titulo: 'Precio del dólar hoy', publicado_en: hace(50) },
  ];
  const r = resumirMapa(n);
  assert.equal(r.provincias.find(p => p.nombre === 'Manabí').total, 2);
  assert.deepEqual(r.provincias.find(p => p.nombre === 'Manabí').cantones.map(c => c.nombre).sort(), ['Manta', 'Portoviejo']);
  assert.equal(r.sin_ubicar, 1);
  assert.equal(resumirMapa(n, { tipo: 'sismo' }).provincias.length, 1);
  assert.deepEqual(cantonesDe('derrumbe en banos de agua santa').map(c => c.provincia), ['Tungurahua']);
  assert.ok(provinciasDe('accidente en quito').includes('Pichincha'));
});

test('movilidad: la categoría tránsito sin palabras clave igual aparece', () => {
  const sel = seleccionarPorTipos([{ id: 1, titulo: 'Operativo especial por feriado', categoria: 'transito', fuente_nombre: 'ANT' }], ['accidente', 'estado_vial'], { soloCategoria: 'transito' });
  assert.equal(sel.length, 1);
  assert.deepEqual(sel[0].tipos, ['estado_vial']);
});

test('verificación: correcciones, lenguaje condicional y fuente original probable', () => {
  const r = senalesEditoriales([
    { fuente_nombre: 'Medio X', publicado_en: hace(60), titulo: 'Presunto robo en banco, según fuentes', url: 'a' },
    { fuente_nombre: 'Policía Nacional del Ecuador', publicado_en: hace(50), titulo: 'Policía confirma robo', url: 'b' },
    { fuente_nombre: 'Medio Y', publicado_en: hace(10), titulo: 'Se corrige: el monto robado es menor', url: 'c' },
  ]);
  assert.equal(r.correcciones[0].tipo, 'correccion');
  assert.equal(r.no_confirmado.length, 1);
  assert.equal(r.estado_confirmacion, 'fuente_institucional_publico');
  assert.equal(r.fuente_original_probable.medio, 'Policía Nacional del Ecuador');
  assert.equal(senalesEditoriales([{ fuente_nombre: 'Z', publicado_en: hace(5), titulo: 'Posible apagón', url: 'z' }]).estado_confirmacion, 'sin_fuente_institucional');
});

test('alertas: filtra por tipo, provincia, palabras clave y magnitud mínima', () => {
  const p = normalizarPrefs({ tipos: ['sismos', 'deportes', 'invalido'], provincias: ['Manabí'], palabras: ['Asamblea', 'ab'], sismo_min: '4.5' });
  assert.deepEqual(p.tipos, ['sismos', 'deportes']);
  assert.deepEqual(p.palabras, ['Asamblea']);
  assert.ok(coincide(p, { titulo: 'Sismo de magnitud 5.2 sacude Manta' }));
  assert.ok(!coincide(p, { titulo: 'Sismo de magnitud 3.1 en Manta' }), 'bajo la magnitud mínima');
  assert.ok(!coincide(p, { titulo: 'Sismo de magnitud 6.0 en Quito' }), 'otra provincia');
  assert.equal(coincide(p, { titulo: 'La Asamblea debate en Manta' }).motivo, 'palabra clave');
  assert.ok(!coincide(p, { titulo: 'Final de liga', categoria: 'deportes' }, 2), 'deportes exige 3 medios');
  assert.ok(coincide(p, { titulo: 'Final de liga', categoria: 'deportes' }, 3));
});

test('retención: la recopilación no borra noticias', async () => {
  const f = require('../src/fetcher');
  assert.deepEqual(await f.cleanOldNews(), { eliminadas: 0, modo: 'retencion_historica_no_destructiva' });
  assert.ok(f.EDAD_MAX_DIAS >= 1);
});

test('diagnóstico: HTTP 402 se explica como pago requerido', () => {
  const c = clasificarError('directo: Request failed with status code 402');
  assert.equal(c.categoria, 'pago_requerido');
  assert.ok(FEEDS.filter(f => /rss\.app/.test(f.url)).every(f => f.activo === false && f.pausada), 'los feeds de rss.app (402) están pausados');
});

test('puentes sociales: aplica vías gratuitas, valida usuarios y reactiva la fuente', () => {
  const { aplicarSociales, urlsX, usuarioValido } = require('../src/puentes');
  const fs = require('fs'), os = require('os'), path = require('path');
  assert.ok(usuarioValido('@Emergencias_Ec') && !usuarioValido('no valido!') && !usuarioValido('a'.repeat(16)));
  assert.ok(urlsX('Emergencias_Ec')[0].includes('/Emergencias_Ec/'));
  const ruta = path.join(os.tmpdir(), 'soc-' + Date.now() + '.json');
  fs.writeFileSync(ruta, JSON.stringify({ fuentes: { f1: { x: 'cuenta_x', feeds: ['https://politepol.example/fd/a.xml', 'http://inseguro.example/x.xml'] }, f2: { x: 'mal usuario!' }, nada: { x: 'abc' } } }));
  const feeds = [{ id: 'f1', url: 'u', alt: [], activo: false, pausada: 'x' }, { id: 'f2', url: 'u', alt: [], activo: false, pausada: 'x' }];
  const r = aplicarSociales(feeds, ruta);
  assert.equal(feeds[0].activo, true); assert.equal(feeds[0].pausada, undefined);
  assert.equal(feeds[0].url, 'https://politepol.example/fd/a.xml');       // primero tus feeds propios
  assert.ok(feeds[0].alt.some(u => u.includes('/cuenta_x/')));            // luego los puentes de X
  assert.ok(!feeds[0].alt.concat(feeds[0].url).some(u => u.startsWith('http://')), 'solo https');
  assert.equal(feeds[1].activo, false);                                    // usuario inválido: sigue pausada
  assert.equal(r.ignoradas.length, 2);
  fs.unlinkSync(ruta);
});

test('servicios públicos: el filtro por ciudad reconoce etiqueta, cantón y texto', () => {
  const { filtrarPorCiudad: filtrar } = require('../src/v45');
  const items = [{ titular: 'Corte de agua en el sur', ciudad: 'quito', cantones: [] }, { titular: 'Sin luz en Manta', ciudad: 'nacional', cantones: ['Manta'] }, { titular: 'Apagón en Cuenca', ciudad: null, cantones: [] }, { titular: 'Lluvias en el país', ciudad: 'nacional', cantones: [] }];
  assert.equal(filtrar(items, 'quito', 'Quito').length, 1);
  assert.equal(filtrar(items, 'manta', 'Manta')[0].titular, 'Sin luz en Manta');
  assert.equal(filtrar(items, 'cuenca', 'Cuenca')[0].titular, 'Apagón en Cuenca');
  assert.equal(filtrar(items, '', '').length, 4);
});

test('servicios públicos: filtra por ciudad (campo ciudad, cantón detectado o texto)', () => {
  const { filtrarPorCiudad } = require('../src/v45');
  const items = [
    { ciudad: 'quito', titular: 'x', cantones: [] },
    { ciudad: 'nacional', titular: 'Municipio de Quito despliega tanqueros', cantones: [] },
    { ciudad: 'nacional', titular: 'Corte de agua', cantones: ['Quito'] },
    { ciudad: 'guayaquil', titular: 'Corte de luz en Guayaquil', cantones: ['Guayaquil'] },
  ];
  assert.equal(filtrarPorCiudad(items, 'quito', 'Quito').length, 3);
  assert.equal(filtrarPorCiudad(items, '', 'Guayaquil').length, 1);
  assert.equal(filtrarPorCiudad(items, '', '').length, 4, 'sin ciudad: todo el país');
});

test('diagnóstico: una fuente con muchos fallos seguidos pasa a pausa automática (no a falla) y se explica', () => {
  const feeds = [{ id: 'a', name: 'A', url: 'https://a.ec/feed', alt: [], activo: true }, { id: 'b', name: 'B', url: 'https://b.ec/feed', alt: [], activo: true }];
  const estados = new Map([['a', { ok: false, fails: 21, error: 'directo: timeout of 25000ms exceeded' }], ['b', { ok: false, fails: 3, error: 'directo: timeout of 25000ms exceeded' }]]);
  const d = construirDiagnostico({ feeds, estados, version: '4.5.0', ahora });
  const por = Object.fromEntries(d.fuentes.map(f => [f.id, f]));
  assert.equal(por.a.estado, 'pausa_automatica'); assert.equal(por.b.estado, 'falla');
  assert.match(por.a.solucion_recomendada, /una vez al día/);
  assert.match(aTexto(d), /EN PAUSA AUTOMÁTICA \(1\)/);
  assert.equal(d.causas_raiz.length, 0, 'una pausa automática aislada no es causa raíz compartida');
});

test('Facebook (FetchRSS): el título usa la primera línea completa, sin adornos y sin gritar', () => {
  const { tituloDeFacebook: t } = require('../src/fbtitulos');
  assert.equal(t('#MANTA: *¡ATENCIÓN!', '#MANTA: *¡ATENCIÓN! SE FORMÓ UN SOCAVÓN EN EL BARRIO LA #LORENA<br>\n<br>\nSe alerta a los conductores'), 'Manta: ¡Atención! Se formó un socavón en el barrio la Lorena');
  assert.equal(t('¡ASÍ AMANECIÓ UN TRAMO DE LA VÍA #MONTECRISTI–#PORTOVIEJO!', '¡ASÍ AMANECIÓ UN TRAMO DE LA VÍA #MONTECRISTI–#PORTOVIEJO!<br><br>La presencia de palizada'), '¡Así amaneció un tramo de la vía Montecristi–Portoviejo!');
  assert.equal(t('#MANTA: 🔴 *¡ATENCIÓN!', '#MANTA: 🔴 *¡ATENCIÓN! SE DESBORDÓ EL RÍO BURRO EN EL BARRIO #JOCAY* 🌊<br><br>El río Burro'), 'Manta: ¡Atención! Se desbordó el río Burro en el barrio Jocay');
  assert.equal(t('Alcaldía de Manta anuncia cierre de la vía', 'Alcaldía de Manta anuncia cierre de la vía<br>texto'), 'Alcaldía de Manta anuncia cierre de la vía', 'un título normal no se toca');
});

test('Facebook (FetchRSS): las cuatro páginas quedan activas y cada URL corresponde a su página', () => {
  const { FEEDS } = require('../src/feeds.config');
  const esperado = { informanta: '1xfzoyFaEAWQ1xfzwLGOTBSF', noticiasmanta_fb: '1xfzoyFaEAWQ1xfzxTFbS17j', olamanta_fb: '1xfzoyFaEAWQ1xfzy357y1FD', laprimicia_manta: '1xfzoyFaEAWQ1xg024Foq23X' };
  for (const [id, code] of Object.entries(esperado)) { const f = FEEDS.find(x => x.id === id); assert.ok(f && f.activo, id); assert.equal(f.url, `https://fetchrss.com/feed/${code}.rss`, id); assert.equal(f.pausada, undefined); }
  // el verificador de dueño reconoce el nombre del canal de FetchRSS y no mezcla páginas
  const { verificarFacebook } = require('../src/verificar');
  const canal = title => ({ title, description: '', link: '', items: [] });
  assert.equal(verificarFacebook(FEEDS.find(f => f.id === 'informanta'), canal('InforManta on Facebook'), FEEDS).ok, true);
  assert.equal(verificarFacebook(FEEDS.find(f => f.id === 'olamanta_fb'), canal('OlaManta on Facebook'), FEEDS).ok, true);
  assert.equal(verificarFacebook(FEEDS.find(f => f.id === 'laprimicia_manta'), canal('La Primicia de Manta on Facebook'), FEEDS).ok, true);
  assert.equal(verificarFacebook(FEEDS.find(f => f.id === 'informanta'), canal('OlaManta on Facebook'), FEEDS).ok, false, 'detecta una URL cruzada');
});
