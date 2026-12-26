const test = require('node:test');
const assert = require('node:assert/strict');
const { postToFacebook } = require('../src/facebook');

const AHORA = Date.parse('2026-12-26T17:00:00Z');   // 12:00 en Ecuador
const noticias = [
  { id: 1, titulo: 'Aviso', fuente_id: 'alerta' },
  { id: 2, titulo: 'Ya salió', fuente_id: 'a' },
  { id: 3, titulo: 'Nueva', fuente_id: 'a', fuente_nombre: 'Medio' },
];
const db = { from() { const q = { select: () => q, gte: () => q, order: () => q, limit: async () => ({ data: noticias }) }; return q; } };

function preparar(previas) {
  Object.assign(process.env, { FB_PAGE_ID: '10', FB_PAGE_TOKEN: 'x', PUBLIC_API_URL: 'https://api.test/' });
  const enviados = [];
  global.fetch = async (url, o = {}) => {
    if (o.method === 'POST') enviados.push(Object.fromEntries(o.body));
    return { ok: true, status: 200, json: async () => ({ data: previas }) };
  };
  return enviados;
}
const hace = h => new Date(AHORA - h * 3600000).toISOString();
const correr = (ahora = AHORA) => postToFacebook({ db, soloAlertas: ['alerta'], ahora });

test('Facebook: publica una sola noticia nueva con enlace a /n/:id', async () => {
  const env = preparar([{ message: 'Ya salió\n\nx', created_time: hace(3) }]);
  assert.equal(await correr(), 'publicado');
  assert.equal(env.length, 1);
  assert.equal(env[0].link, 'https://api.test/n/3');
});

test('Facebook: respeta espera, límite diario y horario', async () => {
  preparar([{ message: 'z', created_time: hace(1) }]);
  assert.equal(await correr(), 'en espera');
  preparar(Array.from({ length: 8 }, (_, i) => ({ message: 'z', created_time: hace(3 + i) })));
  assert.equal(await correr(), 'límite diario');
  assert.equal(await correr(Date.parse('2026-12-26T08:00:00Z')), 'fuera de horario');
});
