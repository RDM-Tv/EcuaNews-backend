'use strict';
// ─── ALERTAS INTELIGENTES CONFIGURABLES ───────────────────────────────────────────────────────────────────────
// Cada dispositivo suscrito puede elegir: tipos de alerta (sismos, emergencias, deportes, economía, tránsito), provincias,
// palabras clave propias y magnitud mínima de sismos. Todo se evalúa con reglas simples, sin IA.
const { normalize } = require('./classifier');
const { provinciasDe } = require('./geografia');

const TIPOS_ALERTA = ['sismos', 'emergencias', 'deportes', 'economia', 'transito'];
const RE_SISMO = /\b(sismo|temblor|terremoto|tsunami|erupcion|volcan|replica)\w*/;
const RE_EMERGENCIA = /\b(emergencia|alerta (roja|naranja)|evacuacion|evacuan|incendio|inundacion|deslave|derrumbe|explosion|atentado|balacera|estado de excepcion|toque de queda|apagon)\w*/;
const RE_TRANSITO = /\b(accidente|via cerrada|vias cerradas|cierre vial|cierran la via|deslizamiento|volcamiento|paro de transporte)\w*/;

function normalizarPrefs(b = {}) {
  const lista = (v, max, f) => Array.isArray(v) ? [...new Set(v.map(x => f(String(x))).filter(Boolean))].slice(0, max) : [];
  const palabras = lista(b.palabras, 10, x => x.replace(/[\u0000-\u001F\u007F<>]/g, ' ').trim().slice(0, 40)).filter(x => x.length >= 3);
  const tipos = lista(b.tipos, 5, x => TIPOS_ALERTA.includes(x) ? x : '');
  const provincias = lista(b.provincias, 24, x => x.slice(0, 30));
  let sismo_min = Number(b.sismo_min); if (!Number.isFinite(sismo_min)) sismo_min = 0;
  return { palabras, tipos, provincias, sismo_min: Math.min(9, Math.max(0, sismo_min)) };
}
const magnitud = t => { const m = /(?:magnitud|de)\s*(\d(?:[.,]\d)?)/.exec(t) || /\b(\d[.,]\d)\b/.exec(t); return m ? Number(m[1].replace(',', '.')) : null; };

// ¿Esta suscripción debe recibir esta noticia? medios = cuántos medios publicaron el hecho
function coincide(prefs, n, medios = 1) {
  const p = prefs || {};
  const t = normalize(`${n.titulo || ''} ${n.resumen || ''}`);
  if (p.provincias && p.provincias.length) {
    const provs = provinciasDe(t);
    if (provs.length && !provs.some(x => p.provincias.includes(x))) return false;
  }
  const palabras = (p.palabras || []).map(normalize).filter(Boolean);
  if (palabras.some(w => t.includes(w))) return { motivo: 'palabra clave' };
  const tipos = p.tipos || [];
  if (!tipos.length) return palabras.length ? false : { motivo: 'general' };   // sin filtros de tipo: recibe lo urgente de siempre
  if (tipos.includes('sismos') && RE_SISMO.test(t)) {
    const m = magnitud(t);
    if (!p.sismo_min || m === null || m >= p.sismo_min) return { motivo: 'sismos' };
  }
  if (tipos.includes('emergencias') && RE_EMERGENCIA.test(t)) return { motivo: 'emergencias' };
  if (tipos.includes('transito') && (n.categoria === 'transito' || RE_TRANSITO.test(t)) && medios >= 2) return { motivo: 'tránsito' };
  if (tipos.includes('deportes') && n.categoria === 'deportes' && medios >= 3) return { motivo: 'deportes' };
  if (tipos.includes('economia') && n.categoria === 'economia' && medios >= 3) return { motivo: 'economía' };
  return false;
}
module.exports = { TIPOS_ALERTA, normalizarPrefs, coincide, magnitud };
