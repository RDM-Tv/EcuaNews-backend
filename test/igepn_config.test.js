const test = require('node:test');
const assert = require('node:assert/strict');
const { FEEDS } = require('../src/feeds.config');

test('IG-EPN usa el RSS alternativo www2 y conserva respaldo del dominio oficial', () => {
  const general = FEEDS.find(f => f.id === 'igepn');
  const sismos = FEEDS.find(f => f.id === 'igepn_sismos');
  assert.ok(general);
  assert.ok(sismos);
  assert.match(general.url, /^https:\/\/www2\.igepn\.edu\.ec\/content\/39-noticias\?/);
  assert.ok(general.alt.some(u => u.includes('www.igepn.edu.ec')));
  assert.match(sismos.url, /^https:\/\/www2\.igepn\.edu\.ec\/servicios\/noticias\/content\/40-sismos\?/);
  assert.ok(sismos.alt.some(u => u.includes('type=atom')));
  assert.equal(general.activo, true);
  assert.equal(sismos.activo, true);
});

test('Radio Son de Manta usa la ruta /site/ y no el feed que devuelve 404', () => {
  const radio = FEEDS.find(f => f.id === 'sondemanta');
  assert.ok(radio);
  assert.match(radio.url, /^https:\/\/radiosondemanta\.com\.ec\/site\//);
  assert.equal(radio.html.url, radio.url);
  assert.equal(radio.activo, true);
});
