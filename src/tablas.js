'use strict';
// ─── TABLAS DE POSICIONES (LigaPro Ecuador y Copa Libertadores) ───────────────────────────────────────────────
// Fuente gratuita y sin clave: la tabla pública de ESPN (la misma casa del marcador en vivo que ya usa EcuaNews).
//  · Se guarda en memoria 6 horas (más fresco que "cada semana") y, además, cada lunes a las 06:00 se fuerza una lectura nueva y se
//    guarda en Supabase (tabla tablas_posiciones). Si ESPN no responde, se muestra la última copia guardada indicando su fecha.
//  · Temporada: se usa la vigente; si ESPN ya cambió a una temporada que aún no empezó (todo en cero), se muestra la última jugada.
const axios = require('axios');
const { supabase } = require('./db');
const bitacora = require('./bitacora');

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

// Prueba la temporada vigente y, si aún no se juega nada, la anterior
async function leerEspn(slug, http = axios, ahora = new Date()) {
  const y = ahora.getUTCFullYear(), intentos = [null, y, y - 1];
  let ultimo = null, err = null;
  for (const season of intentos) {
    try {
      const r = await http.get(`${BASE}/${slug}/standings${season ? '?season=' + season : ''}`, { timeout: 12000, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0)' } });
      const t = parseTabla(r.data);
      if (t.grupos.length && t.jugados > 0) return { ...t, temporada: t.temporada || (season ? String(season) : null) };
      if (t.grupos.length && !ultimo) ultimo = { ...t, temporada: t.temporada || (season ? String(season) : null) };
    } catch (e) { err = e; }
  }
  if (ultimo) return ultimo;
  throw err || new Error('ESPN no devolvió una tabla de posiciones');
}

const memoria = new Map();   // liga → { t, d }
async function guardar(liga, d) {
  try { await supabase.from('tablas_posiciones').upsert({ liga, temporada: d.temporada, datos: d, actualizado_en: new Date().toISOString() }, { onConflict: 'liga' }); } catch (e) { /* la tabla es opcional: sin ella solo funciona la memoria */ }
}
async function respaldo(liga) {
  try { const { data, error } = await supabase.from('tablas_posiciones').select('datos,actualizado_en').eq('liga', liga).maybeSingle(); if (!error && data && data.datos) return { ...data.datos, actualizado_en: data.actualizado_en, desde_respaldo: true }; } catch (e) { /* sin respaldo */ }
  return null;
}
async function obtenerTabla(liga, { forzar = false, http = axios } = {}) {
  const cfg = LIGAS[liga]; if (!cfg) throw new Error('Liga desconocida');
  const m = memoria.get(liga);
  if (!forzar && m && Date.now() - m.t < TTL) return m.d;
  try {
    const t = await leerEspn(cfg.slug, http);
    const d = { liga, nombre: cfg.nombre, ...t, actualizado_en: new Date().toISOString(), fuente: 'ESPN', desde_respaldo: false };
    memoria.set(liga, { t: Date.now(), d }); guardar(liga, d);
    return d;
  } catch (e) {
    bitacora.registrar('aviso', 'deportes', `Tabla ${cfg.nombre}: ESPN no respondió (${String(e.message || e).slice(0, 80)})`);
    if (m) return { ...m.d, desde_respaldo: true };
    const r = await respaldo(liga);
    if (r) { memoria.set(liga, { t: Date.now() - TTL + 600000, d: { liga, nombre: cfg.nombre, fuente: 'ESPN', ...r } }); return { liga, nombre: cfg.nombre, fuente: 'ESPN', ...r }; }   // reintenta en 10 min
    throw e;
  }
}
async function refrescarTodas() { const out = {}; for (const k of Object.keys(LIGAS)) { try { const d = await obtenerTabla(k, { forzar: true }); out[k] = `${d.grupos.length} grupo(s), temporada ${d.temporada || '?'}`; } catch (e) { out[k] = 'error: ' + String(e.message || e).slice(0, 80); } } return out; }

function registrarRutas(app) {
  app.get('/api/tablas/:liga', async (req, res) => {
    const liga = String(req.params.liga || '');
    if (!LIGAS[liga]) return res.status(404).json({ ok: false, error: 'Liga no disponible' });
    try { res.set('Cache-Control', 'public, max-age=600, stale-while-revalidate=1800').json({ ok: true, ...(await obtenerTabla(liga)) }); }
    catch (e) { res.status(502).json({ ok: false, error: 'No se pudo obtener la tabla de posiciones ahora mismo' }); }
  });
}
module.exports = { LIGAS, parseTabla, leerEspn, obtenerTabla, refrescarTodas, registrarRutas, _memoria: memoria };
