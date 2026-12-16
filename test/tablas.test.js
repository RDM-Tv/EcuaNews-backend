'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/tablas');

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

test('tablas: si ESPN falla, entrega la última copia y lo avisa', async () => {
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
});
