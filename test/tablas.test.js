'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/tablas');
const { SNAPSHOTS } = require('../src/deportes_final');
const sinCierre = async fn => { const g = { ...SNAPSHOTS }; delete SNAPSHOTS.ligapro; delete SNAPSHOTS.libertadores; try { return await fn(); } finally { Object.assign(SNAPSHOTS, g); } };

const st = (pj, g, e, p, gf, gc, pts, rank) => [{ name: 'gamesPlayed', value: pj }, { name: 'wins', value: g }, { name: 'ties', value: e }, { name: 'losses', value: p }, { name: 'pointsFor', value: gf }, { name: 'pointsAgainst', value: gc }, { name: 'pointDifferential', value: gf - gc }, { name: 'points', value: pts }, { name: 'rank', value: rank }];
const equipo = (n, stats, nota) => ({ team: { displayName: n, logos: [{ href: 'https://a.espncdn.com/' + n + '.png' }] }, stats, ...(nota ? { note: nota } : {}) });
const ligapro = { children: [{ name: 'LigaPro', standings: { entries: [equipo('Independiente del Valle', st(34, 23, 5, 6, 60, 20, 74, 1), { color: '#81D6AC', description: 'Copa Libertadores' }), equipo('Universidad Católica', st(34, 15, 6, 13, 44, 30, 51, 2))] } }] };
const libertadores = { children: ['Group A', 'Group B'].map((g, k) => ({ name: g, standings: { entries: [equipo('Equipo ' + g + '1', st(6, 4, 1, 1, 10, 4, 13, 1)), equipo('Equipo ' + g + '2', st(6, 1, 2, 3, 5, 9, 5, 2))] } })) };
const vacia = { children: [{ name: 'Group A', standings: { entries: [equipo('X', st(0, 0, 0, 0, 0, 0, 0, 1))] } }] };

test('tablas: interpreta la respuesta de ESPN (una tabla y varios grupos)', () => {
  const a = T.parseTabla(ligapro);
  assert.equal(a.grupos.length, 1); assert.equal(a.grupos[0].filas[0].equipo, 'Independiente del Valle');
  assert.deepEqual([a.grupos[0].filas[0].pj, a.grupos[0].filas[0].pts, a.grupos[0].filas[0].dif], [34, 74, 40]);
  assert.equal(a.grupos[0].filas[0].nota.texto, 'Copa Libertadores'); assert.equal(a.grupos[0].filas[0].nota.color, '#81D6AC');
  assert.equal(a.grupos[0].filas[1].nota, null);
  const b = T.parseTabla(libertadores);
  assert.deepEqual(b.grupos.map(g => g.nombre), ['Grupo A', 'Grupo B']);
  assert.equal(T.parseTabla({ standings: { entries: ligapro.children[0].standings.entries } }).grupos.length, 1, 'también sin "children"');
  assert.equal(T.parseTabla({}).grupos.length, 0);
});

test('tablas: si la temporada vigente aún no empieza, muestra la última jugada', async () => {
  const pedidos = [];
  const http = { get: async url => { pedidos.push(url); if (!/season=/.test(url)) return { data: vacia }; if (/season=2027/.test(url)) return { data: vacia }; return { data: libertadores }; } };
  const t = await T.leerEspn('conmebol.libertadores', http, new Date('2027-01-10T12:00:00Z'));
  assert.equal(t.grupos.length, 2); assert.equal(t.temporada, '2026');
  assert.ok(pedidos.some(u => /season=2026/.test(u)));
});

test('tablas: si ESPN falla, entrega la última copia y lo avisa', () => sinCierre(async () => {
  T._memoria.clear();
  const ok = { get: async () => ({ data: ligapro }) };
  const d1 = await T.obtenerTabla('ligapro', { forzar: true, http: ok });
  assert.equal(d1.desde_respaldo, false); assert.equal(d1.nombre, 'LigaPro Ecuador');
  const caido = { get: async () => { throw new Error('ESPN caído'); } };
  const d2 = await T.obtenerTabla('ligapro', { forzar: true, http: caido });
  assert.equal(d2.desde_respaldo, true); assert.equal(d2.grupos[0].filas[0].equipo, 'Independiente del Valle');
  T._memoria.clear();
  await assert.rejects(T.obtenerTabla('libertadores', { forzar: true, http: caido }));
  await assert.rejects(T.obtenerTabla('inexistente'));
}));

const ev = (id, fecha, a, b, ga, gb, extra = {}) => ({ id, date: fecha, status: { type: { state: 'post', completed: true, shortDetail: 'FT' } }, season: extra.season ? { slug: extra.season } : undefined,
  competitions: [{ competitors: [{ homeAway: 'home', score: String(ga), team: { displayName: a, logo: 'https://l/' + a + '.png' } }, { homeAway: 'away', score: String(gb), team: { displayName: b, logo: 'https://l/' + b + '.png' } }] }] });

test('tablas: calcula la tabla con los resultados (puntos, diferencia y desempates)', () => {
  const p = T.parseResultados({ events: [ev(1, '2026-03-01T20:00Z', 'A', 'B', 2, 0), ev(2, '2026-03-08T20:00Z', 'B', 'C', 1, 1), ev(3, '2026-03-15T20:00Z', 'C', 'A', 0, 3), ev(4, '2026-03-22T20:00Z', 'A', 'B', 1, 1)] }, 'X');
  const f = T.calcularFilas(p);
  assert.deepEqual(f.map(x => [x.equipo, x.pj, x.pts, x.dif]), [['A', 3, 7, 5], ['B', 3, 2, -2], ['C', 2, 1, -3]].map(([e, pj, pts, dif]) => [e, pj, pts, dif]).map((x, i) => i === 1 ? ['B', 3, 2, -2] : x));
  assert.equal(f[0].pos, 1);
  assert.equal(T.parseResultados({ events: [{ id: 9, date: 'x', status: { type: { state: 'pre' } }, competitions: [{ competitors: [] }] }] }, 'X').length, 0, 'partidos sin marcador no cuentan');
});

test('tablas: detecta los grupos de la Libertadores por quién jugó contra quién', () => {
  const grupo = (eq, d) => { const out = []; let k = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) out.push(ev(eq[0] + k++, `2026-04-${String(d + k).padStart(2, '0')}T20:00Z`, eq[i], eq[j], i + 1, j)); return out; };
  const events = [...grupo(['A1', 'A2', 'A3', 'A4'], 1), ...grupo(['B1', 'B2', 'B3', 'B4'], 10), ev('f', '2026-11-28T20:00Z', 'A1', 'B1', 1, 0)];
  const c = T.tablaCalculada('libertadores', T.parseResultados({ events }, 'Copa Libertadores'));
  assert.equal(c.grupos.length, 2); assert.deepEqual(c.grupos.map(g => g.filas.length), [4, 4]);
  assert.deepEqual(c.grupos.map(g => g.nombre), ['Grupo A', 'Grupo B']);
});

test('tablas: si ESPN no entrega la tabla, la calcula con los resultados y trae los últimos partidos', () => sinCierre(async () => {
  T._memoria.clear();
  const year = new Date().getUTCFullYear();
  const events = [ev(1, `${year}-01-10T20:00Z`, 'IDV', 'Aucas', 2, 0), ev(2, `${year}-01-17T20:00Z`, 'Aucas', 'LDU', 1, 1), ev(3, `${year}-01-24T20:00Z`, 'LDU', 'IDV', 0, 1)];
  const http = { get: async url => { if (/standings/.test(url)) throw Object.assign(new Error('x'), { response: { status: 404 } }); return { data: { events } }; } };
  const d = await T.obtenerTabla('ligapro', { forzar: true, http });
  assert.equal(d.origen, 'calculada'); assert.equal(d.grupos[0].filas[0].equipo, 'IDV'); assert.equal(d.grupos[0].filas[0].pts, 6);
  assert.equal(d.ultimos.length, 3); assert.equal(d.ultimos[0].id, '3', 'el más reciente primero'); assert.equal(d.ultimos[0].estado, 'post');
  assert.ok(d.diagnostico.some(x => /HTTP 404/.test(x)));
}));


const { tablasDeHtml, buscarTablaLigaPro } = require('../src/tablas_medios');
const HTML_TELE = `<h2>Así terminó la clasificación acumulada</h2><table><thead><tr><th>POS.</th><th>EQUIPO</th><th>PTS.</th><th>CLASIFICACIÓN</th></tr></thead><tbody>
 <tr><td>1</td><td>Independiente del Valle</td><td>87</td><td>Libertadores - Grupos</td></tr><tr><td>2</td><td>Macará</td><td>70</td><td>Libertadores - Grupos</td></tr><tr><td>3</td><td>Aucas</td><td>64</td><td>Libertadores - Fase 2</td></tr>
 <tr><td>4</td><td>Liga de Quito</td><td>63</td><td>Sudamericana</td></tr><tr><td>5</td><td>Barcelona SC</td><td>57</td><td>Sudamericana</td></tr><tr><td>6</td><td>Universidad Católica</td><td>56</td><td>Libertadores - Fase 1</td></tr>
 <tr><td>7</td><td>Deportivo Cuenca</td><td>54</td><td>Sin torneo internacional</td></tr><tr><td>8</td><td>Libertad FC</td><td>51</td><td>Sudamericana</td></tr><tr><td>9</td><td>Mushuc Runa</td><td>50</td><td></td></tr><tr><td>10</td><td>Guayaquil City</td><td>48</td><td>Sudamericana</td></tr>
 <tr><td>11</td><td>Leones FC</td><td>47</td><td></td></tr><tr><td>12</td><td>Técnico Universitario</td><td>46</td><td></td></tr><tr><td>13</td><td>Orense</td><td>45</td><td></td></tr><tr><td>14</td><td>Emelec</td><td>45</td><td></td></tr><tr><td>15</td><td>Delfín</td><td>42</td><td>DESCENDIDO</td></tr><tr><td>16</td><td>Manta FC</td><td>34</td><td>DESCENDIDO</td></tr></tbody></table>`;

test('medios: lee la tabla acumulada de una nota (Teleamazonas) con sus columnas', () => {
  const t = tablasDeHtml(HTML_TELE);
  assert.equal(t.length, 1); assert.equal(t[0].filas.length, 16); assert.match(t[0].titulo, /acumulada/);
  assert.deepEqual([t[0].filas[0].pos, t[0].filas[0].equipo, t[0].filas[0].pts], [1, 'Independiente del Valle', 87]);
  assert.equal(t[0].filas[14].nota.color, '#dc2626'); assert.equal(t[0].filas[0].nota.color, '#16a34a'); assert.equal(t[0].filas[3].nota.color, '#2563eb');
  assert.equal(tablasDeHtml('<table><tr><th>Fecha</th><th>Local</th></tr><tr><td>1</td><td>x</td></tr></table>').length, 0, 'ignora tablas que no son de posiciones');
});

test('medios: busca la nota en la base de EcuaNews y descarga solo medios de confianza', async () => {
  const noticias = [
    { titulo: 'LigaPro 2026: así quedó la tabla acumulada', url: 'https://www.teleamazonas.com/x', fuente_nombre: 'Teleamazonas', publicado_en: '2026-12-14T10:00:00Z' },
    { titulo: 'Tabla de posiciones LigaPro', url: 'https://blog-sospechoso.example/t', fuente_nombre: 'Blog', publicado_en: '2026-12-14T11:00:00Z' },
    { titulo: 'Receta de tabla de quesos', url: 'https://www.extra.ec/q', fuente_nombre: 'Extra', publicado_en: '2026-12-14T12:00:00Z' }];
  const sb = { from: () => { const q = { select: () => q, gte: () => q, ilike: () => q, order: () => q, limit: () => Promise.resolve({ data: noticias, error: null }) }; return q; } };
  const pedidos = []; const http = { get: async url => { pedidos.push(url); return { data: HTML_TELE }; } };
  const r = await buscarTablaLigaPro({ supabase: sb, http, ahora: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(r.ok, true); assert.equal(r.filas.length, 16); assert.deepEqual(pedidos, ['https://www.teleamazonas.com/x']);
  const vacio = await buscarTablaLigaPro({ supabase: { from: () => { const q = { select: () => q, gte: () => q, ilike: () => q, order: () => q, limit: () => Promise.resolve({ data: [], error: null }) }; return q; } }, http });
  assert.equal(vacio.ok, false);
});

test('llaves: arma octavos–final desde los partidos de ESPN y deduce campeón, subcampeón y semifinalistas', () => {
  const mk = (id, fase, a, b, ga, gb, ganaA) => ({ id, fecha: `2026-0${id.length > 1 ? 9 : 8}-${String(10 + Number(id.replace(/\D/g, '')) % 18).padStart(2, '0')}T20:00Z`, fase, local: { nombre: a, goles: ga, ganador: ganaA === true }, visita: { nombre: b, goles: gb, ganador: ganaA === false }, terminado: true });
  const p = [mk('1', 'quarterfinals', 'P', 'L', 1, 0), mk('2', 'quarterfinals', 'L', 'P', 3, 2, false), mk('3', 'semifinals', 'E', 'F', 0, 0), mk('4', 'semifinals', 'F', 'E', 0, 0, false), mk('5', 'semifinals', 'P', 'X', 2, 1), mk('6', 'semifinals', 'X', 'P', 0, 1), mk('7', 'final', 'P', 'E', 1, 0)];
  p.forEach((x, i) => { x.fecha = new Date(Date.UTC(2026, 8, 1 + i * 3)).toISOString(); });
  const f = T.armarLlaves(p);
  assert.deepEqual(f.map(x => x.id), ['final', 'semifinales', 'cuartos']);
  assert.equal(f[2].cruces[0].global, '3–3'); assert.equal(f[2].cruces[0].ganador, 'P', 'con empate global gana el que ESPN marca como ganador del último partido (penales)');
  assert.equal(f[0].cruces[0].unico, '1–0');
  const podio = T.podioDeLlaves(f);
  assert.equal(podio[0].equipo, 'P'); assert.equal(podio[1].equipo, 'E');
});

test('cierre: se muestra el cierre verificado hasta que empiece la nueva temporada, y entonces parte de cero', async () => {
  T._memoria.clear();
  const anio = new Date().getUTCFullYear();
  const ev1 = (id, f, a, b, ga, gb) => ({ id, date: f, status: { type: { state: 'post', completed: true } }, competitions: [{ competitors: [{ homeAway: 'home', score: String(ga), team: { displayName: a } }, { homeAway: 'away', score: String(gb), team: { displayName: b } }] }] });
  const sinPartidos = { get: async url => { if (/standings/.test(url)) throw new Error('x'); return { data: { events: [] } }; } };
  const d = await T.obtenerTabla('ligapro', { forzar: true, http: sinPartidos });
  assert.equal(d.estado, 'finalizada'); assert.equal(d.podio[0].equipo, 'Independiente del Valle'); assert.equal(d.podio[1].equipo, 'Macará');
  const acum = d.fases.find(f => f.id === 'acumulada'); assert.equal(acum.filas.length, 16); assert.deepEqual(d.fases.map(f => f.id), ['acumulada', 'hexagonal', 'cuadrangular', 'descenso', 'regular']); assert.equal(acum.filas[15].nota.texto, 'Descendido a la Serie B');
  const lib = await T.obtenerTabla('libertadores', { forzar: true, http: sinPartidos });
  assert.equal(lib.podio[0].equipo, 'Palmeiras'); assert.deepEqual(lib.fases.map(f => f.id), ['final', 'semifinales', 'cuartos', 'octavos']);
  // nueva temporada: un cierre de 2025 y partidos de este año → se ve la temporada en curso, desde cero
  T._memoria.clear();
  const previo = SNAPSHOTS.ligapro.temporada; SNAPSHOTS.ligapro.temporada = String(anio - 1);
  try {
    const nueva = await T.obtenerTabla('ligapro', { forzar: true, http: { get: async url => { if (/standings/.test(url)) throw new Error('x'); return { data: { events: [ev1(1, `${anio}-01-30T20:00Z`, 'A', 'B', 1, 0)] } }; } } });
    assert.notEqual(nueva.estado, 'finalizada'); assert.equal(nueva.grupos[0].filas.length, 2); assert.equal(nueva.grupos[0].filas[0].pts, 3);
  } finally { SNAPSHOTS.ligapro.temporada = previo; }
});
