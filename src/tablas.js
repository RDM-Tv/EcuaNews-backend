'use strict';
// ─── TABLAS DE POSICIONES (LigaPro Ecuador y Copa Libertadores) ───────────────────────────────────────────────
// Fuente gratuita y sin clave: la tabla pública de ESPN (la misma casa del marcador en vivo que ya usa EcuaNews).
//  · Se guarda en memoria 6 horas (más fresco que "cada semana") y, además, cada lunes a las 06:00 se fuerza una lectura nueva y se
//    guarda en Supabase (tabla tablas_posiciones). Si ESPN no responde, se muestra la última copia guardada indicando su fecha.
//  · Temporada: se usa la vigente; si ESPN ya cambió a una temporada que aún no empezó (todo en cero), se muestra la última jugada.
const axios = require('axios');
const { supabase } = require('./db');
const bitacora = require('./bitacora');
const { SNAPSHOTS } = require('./deportes_final');
const { buscarTablaLigaPro } = require('./tablas_medios');

const LIGAS = {
  ligapro: { slug: 'ecu.1', nombre: 'LigaPro Ecuador' },
  libertadores: { slug: 'conmebol.libertadores', nombre: 'Copa Libertadores' },
};
const BASE = 'https://site.api.espn.com/apis/v2/sports/soccer';
const TTL = 6 * 3600 * 1000;
const nombresStat = { pj: 'gamesPlayed', g: 'wins', e: 'ties', p: 'losses', gf: 'pointsFor', gc: 'pointsAgainst', dif: 'pointDifferential', pts: 'points', rank: 'rank' };

const stat = (stats, nombre) => { const s = (stats || []).find(x => x.name === nombre || x.abbreviation === nombre); const v = s && (s.value ?? s.displayValue); const n = Number(v); return Number.isFinite(n) ? n : 0; };
const colorOk = c => (/^#?[0-9a-f]{6}$/i.test(String(c || '')) ? '#' + String(c).replace('#', '') : null);
const urlOk = u => (/^https:\/\//i.test(String(u || '')) ? u : '');

// → { temporada, grupos: [{ nombre, filas: [...] }], jugados }
function parseTabla(data) {
  const bloques = [];
  if (Array.isArray(data && data.children) && data.children.length) for (const c of data.children) bloques.push({ nombre: c.name || c.abbreviation || '', entries: (c.standings && c.standings.entries) || [] });
  else if (data && data.standings && Array.isArray(data.standings.entries)) bloques.push({ nombre: data.name || '', entries: data.standings.entries });
  let jugados = 0;
  const grupos = bloques.filter(b => b.entries.length).map(b => {
    const filas = b.entries.map((e, i) => {
      const s = e.stats || [], t = e.team || {};
      const f = { pos: stat(s, nombresStat.rank) || i + 1, equipo: t.displayName || t.name || '', escudo: urlOk((t.logos && t.logos[0] && t.logos[0].href) || t.logo),
        pj: stat(s, nombresStat.pj), g: stat(s, nombresStat.g), e: stat(s, nombresStat.e), p: stat(s, nombresStat.p), gf: stat(s, nombresStat.gf), gc: stat(s, nombresStat.gc), dif: stat(s, nombresStat.dif), pts: stat(s, nombresStat.pts),
        nota: e.note && e.note.description ? { texto: String(e.note.description).slice(0, 80), color: colorOk(e.note.color) } : null };
      if (!s.some(x => x.name === nombresStat.dif)) f.dif = f.gf - f.gc;
      jugados += f.pj; return f;
    }).filter(f => f.equipo).sort((a, c) => a.pos - c.pos || c.pts - a.pts);
    return { nombre: String(b.nombre).replace(/^Group /i, 'Grupo '), filas };
  });
  const temporada = (data && ((data.seasons && data.seasons[0] && (data.seasons[0].year || data.seasons[0].displayName)) || (data.season && (data.season.year || data.season.displayName)))) || null;
  return { temporada: temporada ? String(temporada) : null, grupos, jugados };
}

// Rutas de ESPN que sirven la tabla (según la liga, una u otra devuelve datos)
const rutasTabla = (slug, season) => ['https://site.api.espn.com/apis/v2/sports/soccer', 'https://site.web.api.espn.com/apis/v2/sports/soccer'].map(b => `${b}/${slug}/standings${season ? '?season=' + season : ''}`);
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0)' };

// Prueba la temporada vigente y, si aún no se juega nada, la anterior. Devuelve también el detalle de cada intento (para diagnóstico).
async function leerEspn(slug, http = axios, ahora = new Date()) {
  const y = ahora.getUTCFullYear(), intentos = [null, y, y - 1], detalle = [];
  let ultimo = null;
  for (const season of intentos) {
    for (const url of rutasTabla(slug, season)) {
      try {
        const r = await http.get(url, { timeout: 12000, headers: UA });
        const t = parseTabla(r.data);
        if (t.grupos.length && t.jugados > 0) return { ...t, temporada: t.temporada || (season ? String(season) : null), intentos: detalle };
        if (t.grupos.length && !ultimo) ultimo = { ...t, temporada: t.temporada || (season ? String(season) : null) };
        detalle.push(`${url.replace('https://', '').split('/apis')[0]}${season ? ' ' + season : ''}: ${t.grupos.length ? 'tabla sin partidos jugados' : 'respondió sin tabla'}`);
      } catch (e) { detalle.push(`${url.replace('https://', '').split('/apis')[0]}${season ? ' ' + season : ''}: ${e.response ? 'HTTP ' + e.response.status : (e.code || e.message)}`); }
    }
  }
  if (ultimo) return { ...ultimo, intentos: detalle };
  const err = new Error('ESPN no devolvió una tabla de posiciones'); err.intentos = detalle; throw err;
}

// ── Resultados de la temporada (marcador de ESPN por rangos de fechas) → tabla calculada y últimos partidos ──
const pad = n => String(n).padStart(2, '0');
const finDeMes = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function parseResultados(data, nombreLiga) {
  return ((data && data.events) || []).map(e => {
    const c = (e.competitions || [])[0] || {}, st = (e.status && e.status.type) || {};
    const lado = h => { const x = (c.competitors || []).find(k => k.homeAway === h) || {}; return { nombre: (x.team && x.team.displayName) || '', escudo: urlOk(x.team && x.team.logo), goles: x.score != null && x.score !== '' ? Number(x.score) : NaN, ganador: x.winner === true }; };
    const enl = Array.isArray(e.links) ? e.links : [];
    const link = (enl.find(l => Array.isArray(l.rel) && (l.rel.includes('summary') || l.rel.includes('desktop')) && /^https:\/\//i.test(l.href || '')) || {}).href;
    return { id: String(e.id), fecha: e.date, terminado: st.state === 'post' || st.completed === true, detalle: st.shortDetail || 'Final', local: lado('home'), visita: lado('away'), url: link || `https://www.espn.com/soccer/match/_/gameId/${encodeURIComponent(e.id)}`, liga: nombreLiga,
      fase: (e.season && e.season.slug) || '', grupo: (c.group && c.group.name) || '' };
  }).filter(p => p.local.nombre && p.visita.nombre && Number.isFinite(p.local.goles) && Number.isFinite(p.visita.goles));
}
async function partidosTemporada(slug, nombreLiga, http = axios, ahora = new Date(), anio) {
  const y = anio || ahora.getUTCFullYear(), hasta = ahora.getUTCFullYear() === y ? ahora.getUTCMonth() + 1 : 12, vistos = new Map(), fallos = [];
  for (let m = 1; m <= hasta; m++) {
    const rango = `${y}${pad(m)}01-${y}${pad(m)}${pad(finDeMes(y, m))}`;
    try {
      const r = await http.get(`${BASE.replace('/apis/v2/', '/apis/site/v2/')}/${slug}/scoreboard?dates=${rango}&limit=500`, { timeout: 15000, headers: UA });
      for (const p of parseResultados(r.data, nombreLiga)) if (p.terminado) vistos.set(p.id, p);
    } catch (e) { if (!(e.response && (e.response.status === 400 || e.response.status === 404))) fallos.push(`${rango}: ${e.response ? 'HTTP ' + e.response.status : (e.code || e.message)}`); }
  }
  return { partidos: [...vistos.values()].sort((a, b) => new Date(a.fecha) - new Date(b.fecha)), fallos, anio: y };
}
const filaVacia = n => ({ equipo: n.nombre, escudo: n.escudo, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dif: 0, pts: 0, nota: null, pos: 0 });
function calcularFilas(partidos) {
  const m = new Map();
  const f = n => { if (!m.has(n.nombre)) m.set(n.nombre, filaVacia(n)); return m.get(n.nombre); };
  for (const p of partidos) {
    const a = f(p.local), b = f(p.visita);
    a.pj++; b.pj++; a.gf += p.local.goles; a.gc += p.visita.goles; b.gf += p.visita.goles; b.gc += p.local.goles;
    if (p.local.goles > p.visita.goles) { a.g++; b.p++; a.pts += 3; } else if (p.local.goles < p.visita.goles) { b.g++; a.p++; b.pts += 3; } else { a.e++; b.e++; a.pts++; b.pts++; }
  }
  const filas = [...m.values()].map(x => ({ ...x, dif: x.gf - x.gc })).sort((x, y) => y.pts - x.pts || y.dif - x.dif || y.gf - x.gf || x.equipo.localeCompare(y.equipo, 'es'));
  filas.forEach((x, i) => { x.pos = i + 1; });
  return filas;
}
// Fase de grupos de la Libertadores: cada grupo es un conjunto de equipos que se enfrentaron entre sí (componentes conectados)
function gruposPorEnfrentamientos(partidos) {
  const padre = new Map(); const raiz = x => { while (padre.get(x) !== x) { padre.set(x, padre.get(padre.get(x))); x = padre.get(x); } return x; };
  for (const p of partidos) for (const n of [p.local.nombre, p.visita.nombre]) if (!padre.has(n)) padre.set(n, n);
  for (const p of partidos) padre.set(raiz(p.local.nombre), raiz(p.visita.nombre));
  const comp = new Map();
  for (const p of partidos) { const r = raiz(p.local.nombre); if (!comp.has(r)) comp.set(r, []); comp.get(r).push(p); }
  return [...comp.values()].filter(g => new Set(g.flatMap(p => [p.local.nombre, p.visita.nombre])).size === 4);
}
function tablaCalculada(liga, partidos) {
  if (liga === 'libertadores') {
    const gp = partidos.filter(p => !p.fase || /group/i.test(p.fase));
    const ini = gp.length ? new Date(gp[0].fecha).getTime() : 0;
    const ventana = gp.filter(p => new Date(p.fecha).getTime() - ini < 100 * 864e5);   // la fase de grupos dura unas 10 semanas
    const letra = (g, i) => { const n = g.map(p => p.grupo).find(Boolean); return n ? String(n).replace(/^Group /i, 'Grupo ') : `Grupo ${String.fromCharCode(65 + i)}`; };
    const grupos = gruposPorEnfrentamientos(ventana).sort((a, b) => Math.min(...a.map(p => Date.parse(p.fecha))) - Math.min(...b.map(p => Date.parse(p.fecha))) || a[0].local.nombre.localeCompare(b[0].local.nombre)).map((g, i) => ({ nombre: letra(g, i), filas: calcularFilas(g) }));
    return { grupos, jugados: ventana.length };
  }
  return { grupos: [{ nombre: 'Acumulada de la temporada', filas: calcularFilas(partidos) }], jugados: partidos.length };
}
// ── Fases eliminatorias (Libertadores) a partir de los partidos de ESPN ──
const FASES_KO = [['final', /(^|-)final$|^final/i, 'Final'], ['semifinales', /semi/i, 'Semifinales'], ['cuartos', /quarter|cuarto/i, 'Cuartos de final'], ['octavos', /round-of-16|octavo|last-16/i, 'Octavos de final']];
const faseDe = slug => { const s = String(slug || ''); if (/third|tercer/i.test(s)) return null; for (const [id, re] of FASES_KO) if (re.test(s)) return id; return null; };
function armarLlaves(partidos) {
  const por = {};
  for (const p of partidos) { const f = faseDe(p.fase); if (f) (por[f] = por[f] || []).push(p); }
  const fases = [];
  for (const [id, , nombre] of FASES_KO) {
    const lista = por[id]; if (!lista || !lista.length) continue;
    const cruces = new Map();
    for (const p of lista.sort((a, b) => new Date(a.fecha) - new Date(b.fecha))) {
      const k = [p.local.nombre, p.visita.nombre].sort().join('|'); const c = cruces.get(k) || { a: p.local.nombre, b: p.visita.nombre, partidos: [] };
      c.partidos.push(p); cruces.set(k, c);
    }
    fases.push({ id, tipo: 'llave', nombre, cruces: [...cruces.values()].map(c => {
      const g = { [c.a]: 0, [c.b]: 0 }; const marcador = p => (p.local.nombre === c.a ? `${p.local.goles}–${p.visita.goles}` : `${p.visita.goles}–${p.local.goles}`);
      for (const p of c.partidos) { g[p.local.nombre] += p.local.goles; g[p.visita.nombre] += p.visita.goles; }
      const ultimo = c.partidos[c.partidos.length - 1]; const ganadorFlag = [ultimo.local, ultimo.visita].find(x => x.ganador);
      const ganador = g[c.a] !== g[c.b] ? (g[c.a] > g[c.b] ? c.a : c.b) : (ganadorFlag ? ganadorFlag.nombre : null);
      if (id === 'final' || c.partidos.length === 1) return { a: c.a, b: c.b, unico: marcador(c.partidos[0]), ganador, detalle: g[c.a] === g[c.b] && ganador ? 'Definido por penales' : '' };
      return { a: c.a, b: c.b, ida: marcador(c.partidos[0]), vuelta: marcador(c.partidos[1]), global: `${g[c.a]}–${g[c.b]}`, ganador, detalle: g[c.a] === g[c.b] && ganador ? 'Definido por penales' : '' };
    }) });
  }
  return fases;
}
function podioDeLlaves(fases) {
  const fin = fases.find(f => f.id === 'final'); const c = fin && fin.cruces[0]; if (!c || !c.ganador) return null;
  const sub = c.ganador === c.a ? c.b : c.a; const sf = fases.find(f => f.id === 'semifinales');
  const semis = sf ? sf.cruces.map(x => (x.ganador === x.a ? x.b : x.a)).filter(Boolean) : [];
  return [{ lugar: 1, etiqueta: 'Campeón', equipo: c.ganador }, { lugar: 2, etiqueta: 'Subcampeón', equipo: sub }, ...(semis.length ? [{ lugar: 3, etiqueta: 'Semifinalistas', equipo: semis.join(' y '), detalle: 'No hay partido por el tercer puesto' }] : [])];
}
const comoPartido = p => ({ id: p.id, url: p.url, liga: p.liga, principal: true, fecha: p.fecha, estado: 'post', detalle: p.detalle || 'Final', local: { nombre: p.local.nombre, escudo: p.local.escudo, goles: String(p.local.goles) }, visita: { nombre: p.visita.nombre, escudo: p.visita.escudo, goles: String(p.visita.goles) } });

const memoria = new Map();   // liga → { t, d }
async function guardar(liga, d) {
  try { await supabase.from('tablas_posiciones').upsert({ liga, temporada: d.temporada, datos: d, actualizado_en: new Date().toISOString() }, { onConflict: 'liga' }); } catch (e) { /* la tabla es opcional: sin ella solo funciona la memoria */ }
}
async function respaldo(liga) {
  try { const { data, error } = await supabase.from('tablas_posiciones').select('datos,actualizado_en').eq('liga', liga).maybeSingle(); if (!error && data && data.datos) return { ...data.datos, actualizado_en: data.actualizado_en, desde_respaldo: true }; } catch (e) { /* sin respaldo */ }
  return null;
}
async function construir(liga, cfg, http) {
  const diag = [];
  let tabla = null, origen = null;
  try { tabla = await leerEspn(cfg.slug, http); origen = 'espn_tabla'; diag.push(...tabla.intentos); }
  catch (e) { diag.push(...(e.intentos || [String(e.message).slice(0, 80)])); }
  // Resultados de la temporada: sirven para los últimos partidos y, si ESPN no entrega su tabla, para calcularla
  let res = { partidos: [], fallos: [], anio: new Date().getUTCFullYear() };
  try {
    res = await partidosTemporada(cfg.slug, cfg.nombre, http);
    if (res.partidos.length < 1 && new Date().getUTCMonth() < 3) res = await partidosTemporada(cfg.slug, cfg.nombre, http, new Date(), res.anio - 1);   // comienzo de año: la temporada que cuenta es la anterior
    diag.push(`resultados ${res.anio}: ${res.partidos.length} partidos${res.fallos.length ? ' · fallos: ' + res.fallos.slice(0, 2).join(', ') : ''}`);
  } catch (e) { diag.push('resultados: ' + String(e.message || e).slice(0, 60)); }
  const anioHoy = new Date().getUTCFullYear(), snap = SNAPSHOTS[liga];
  // ¿Ya empezó la temporada siguiente a la del cierre guardado? (al menos un partido terminado en un año posterior)
  const nuevaTemporada = !!snap && res.anio > Number(snap.temporada) && res.partidos.length >= 1;
  let extra = { estado: 'en_juego', podio: null, fases: null, resumen: null, fuente_final: null };
  if (snap && !nuevaTemporada) {
    // Cierre oficial verificado: se muestra hasta que arranque la nueva temporada (desde cero)
    extra = { estado: 'finalizada', podio: snap.podio, fases: JSON.parse(JSON.stringify(snap.fases)), resumen: snap.resumen, fuente_final: snap.fuente };
    // Libertadores: si ESPN ya trae las llaves, se prefieren (por si hubo correcciones); la tabla de grupos viene de la tabla calculada/ESPN
    if (liga === 'libertadores') { const ll = armarLlaves(res.partidos); const p = ll.length ? podioDeLlaves(ll) : null; if (ll.length >= 3 && p && res.anio === Number(snap.temporada)) { extra.fases = ll; extra.podio = p; extra.fuente_final = 'ESPN (llaves calculadas)'; } }
    // LigaPro: la tabla acumulada más reciente publicada por los medios locales (si responde y coincide en tamaño)
    if (liga === 'ligapro') {
      try { const m = await buscarTablaLigaPro({ supabase, http }); diag.push(m.ok ? `medios: tabla de ${m.filas.length} equipos en ${m.medio}` : 'medios: ' + m.intentos.slice(0, 2).join('; '));
        if (m.ok && m.filas.length >= 14) { const f0 = extra.fases.find(f => f.id === 'acumulada'); if (f0) { const previas = new Map(f0.filas.map(x => [x.equipo, x])); f0.filas = m.filas.map(x => ({ ...(previas.get(x.equipo) || {}), ...x })); f0.nota = `${f0.nota || ''} Actualizada desde ${m.medio}.`.trim(); extra.fuente_final = `${snap.fuente} · actualizada desde ${m.medio}`; } } }
      catch (e) { diag.push('medios: ' + String(e.message).slice(0, 60)); }
    }
    const grupos = tabla && tabla.grupos && tabla.grupos.length ? tabla.grupos : [];
    tabla = { temporada: snap.temporada, grupos, jugados: 1 };
    origen = origen || 'verificada';
  } else {
    // Temporada en curso o sin cierre guardado
    if (liga === 'libertadores') { const ll = armarLlaves(res.partidos); if (ll.length) { extra.fases = ll; const p = podioDeLlaves(ll); if (p) { extra.podio = p; extra.estado = 'finalizada'; } } }
    if (liga === 'ligapro') {
      try { const m = await buscarTablaLigaPro({ supabase, http }); diag.push(m.ok ? `medios: tabla de ${m.filas.length} equipos en ${m.medio}` : 'medios: ' + m.intentos.slice(0, 2).join('; '));
        if (m.ok) { extra.fases = [{ id: 'acumulada', tipo: 'tabla', nombre: 'Tabla acumulada', nota: `Publicada por ${m.medio}.`, filas: m.filas }]; extra.fuente_final = m.medio; if (!tabla || !tabla.grupos.length) { tabla = { temporada: String(res.anio), grupos: [{ nombre: 'Acumulada', filas: m.filas.map(f => ({ pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dif: 0, nota: null, escudo: '', ...f })) }], jugados: 1 }; origen = 'medios'; } } }
      catch (e) { diag.push('medios: ' + String(e.message).slice(0, 60)); }
    }
    if (!tabla || !tabla.grupos.length) { const c = tablaCalculada(liga, res.partidos); if (c.grupos.length && c.grupos[0].filas.length) { tabla = { ...c, temporada: String(res.anio) }; origen = 'calculada'; } }
  }
  if (!tabla) { const e = new Error('Sin tabla de posiciones'); e.intentos = diag; throw e; }
  const { intentos: _i, ...limpia } = tabla;
  return { liga, nombre: cfg.nombre, ...limpia, origen, ...extra, ultimos: res.partidos.slice(-12).reverse().map(comoPartido), diagnostico: diag, actualizado_en: new Date().toISOString(), fuente: 'ESPN', desde_respaldo: false };
}
async function obtenerTabla(liga, { forzar = false, http = axios } = {}) {
  const cfg = LIGAS[liga]; if (!cfg) throw new Error('Liga desconocida');
  const m = memoria.get(liga);
  if (!forzar && m && Date.now() - m.t < TTL) return m.d;
  try {
    const d = await construir(liga, cfg, http);
    memoria.set(liga, { t: Date.now(), d }); guardar(liga, d);
    return d;
  } catch (e) {
    bitacora.registrar('aviso', 'deportes', `Tabla ${cfg.nombre}: no se pudo obtener (${(e.intentos || [String(e.message || e)]).slice(0, 3).join(' | ').slice(0, 200)})`);
    if (m) return { ...m.d, desde_respaldo: true };
    const r = await respaldo(liga);
    if (r) { const d = { liga, nombre: cfg.nombre, fuente: 'ESPN', ...r }; memoria.set(liga, { t: Date.now() - TTL + 600000, d }); return d; }   // reintenta en 10 min
    throw e;
  }
}
async function refrescarTodas() { const out = {}; for (const k of Object.keys(LIGAS)) { try { const d = await obtenerTabla(k, { forzar: true }); out[k] = `${d.grupos.length} grupo(s), temporada ${d.temporada || '?'}`; } catch (e) { out[k] = 'error: ' + String(e.message || e).slice(0, 80); } } return out; }

function registrarRutas(app) {
  app.get('/api/tablas/:liga', async (req, res) => {
    const liga = String(req.params.liga || '');
    if (!LIGAS[liga]) return res.status(404).json({ ok: false, error: 'Liga no disponible' });
    try { res.set('Cache-Control', 'public, max-age=600, stale-while-revalidate=1800').json({ ok: true, ...(await obtenerTabla(liga)) }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo obtener la tabla de posiciones ahora mismo', detalle: (e.intentos || [String(e.message || e)]).slice(0, 8) }); }
  });
}
module.exports = { armarLlaves, podioDeLlaves, faseDe, LIGAS, parseTabla, parseResultados, calcularFilas, gruposPorEnfrentamientos, tablaCalculada, partidosTemporada, leerEspn, obtenerTabla, refrescarTodas, registrarRutas, _memoria: memoria };
