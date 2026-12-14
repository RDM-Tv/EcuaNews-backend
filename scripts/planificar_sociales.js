#!/usr/bin/env node
'use strict';
// Reparte las fuentes de X/Facebook pausadas entre servicios gratuitos según el límite de feeds de cada uno.
// Uso:  node scripts/planificar_sociales.js            (desde la carpeta backend)
// Los límites son los publicados por cada servicio a diciembre de 2026 y CAMBIAN: verifícalos antes de crear cuentas.
const { FEEDS } = require('../src/feeds.config');
const SERVICIOS = [
  { nombre: 'PolitePol (politepol.com)', limite: 20, nota: 'Una guía de 2026 menciona 20 feeds gratis con actualización cada hora; antes de confiar, crea UNO y comprueba que responde (tus feeds anteriores dieron 404).' },
  { nombre: 'FetchRSS (fetchrss.com)', limite: 5, nota: 'Plan gratis: 5 feeds limitados; se borran los que no se usan 7 días y se actualizan una vez al día.' },
  { nombre: 'RSS.app (rss.app)', limite: 2, nota: 'Plan gratis: 2 feeds; Facebook sí, X ya no (dejaron de generar feeds de X).' },
];
const pendientes = FEEDS.filter(f => f.pausada && (f.fb || /politepaul|rss\.app/.test(f.url)) && !/Duplicado/.test(f.pausada));
const fb = pendientes.filter(f => f.fb), x = pendientes.filter(f => !f.fb);
const repartir = (lista, servicios) => { const c = servicios.map(s => ({ ...s, usados: [] })); for (const f of lista) { const s = c.find(k => k.usados.length < k.limite); if (s) s.usados.push(f); } return { c, sinCupo: lista.filter(f => !c.some(k => k.usados.includes(f))) }; };
const mostrar = ({ c, sinCupo }) => { for (const s of c.filter(k => k.usados.length)) { console.log(`  ■ ${s.nombre} — gratis hasta ${s.limite}; se usarán ${s.usados.length}\n    ${s.nota}`); s.usados.forEach(f => console.log(`     - ${f.name}  [id: ${f.id}]`)); } if (sinCupo.length) console.log(`  ✗ Sin cupo gratuito: ${sinCupo.map(f => f.name).join(', ')}`); };
const [polite, fetchrss, rssapp] = SERVICIOS;
console.log(`Fuentes sociales pausadas: ${pendientes.length} (${x.length} de X, ${fb.length} de Facebook)\n`);
console.log('PASO 0 — prueba de vida (2 minutos): crea UN solo feed en PolitePol y ábrelo. Tus feeds anteriores de ahí dieron 404, así que no sabemos si el servicio sigue generando feeds de X/Facebook.\n');
console.log('ESCENARIO A — PolitePol responde:'); mostrar(repartir(pendientes, [polite]));
console.log('\nESCENARIO B — PolitePol no responde:');
console.log(' Facebook (no existe otra vía gratuita que los cupos de estos servicios):'); mostrar(repartir(fb, [fetchrss, rssapp]));
console.log(' X (se cubre con los puentes gratuitos de X, sin crear cuentas; solo necesitas el usuario de cada cuenta):'); x.forEach(f => console.log(`     - ${f.name}  [id: ${f.id}]  → "x": "usuario_de_x"`));
console.log('\nSiguiente paso: pega las direcciones en backend/fuentes_sociales.json ("feeds" para servicios con cuenta, "x" para puentes de X). Reinicia el backend y exporta el diagnóstico.');
