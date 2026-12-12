'use strict';

// Validación pura para el archivo histórico. Los campos date del sitio representan
// días de Ecuador (UTC-5), independientemente de la zona horaria de Render.
function fechaUtc(valor, fin = false) {
  if (valor == null || valor === '') return null;
  const s = String(valor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d, 5, 0, 0, 0);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return new Date(t + (fin ? 86400000 - 1 : 0)).toISOString();
}

function validarRangoArchivo(desde, hasta) {
  const inicio = fechaUtc(desde, false);
  const fin = fechaUtc(hasta, true);
  if (desde && !inicio) return { ok: false, error: 'La fecha inicial no es válida. Usa AAAA-MM-DD.' };
  if (hasta && !fin) return { ok: false, error: 'La fecha final no es válida. Usa AAAA-MM-DD.' };
  if (inicio && fin && inicio > fin) return { ok: false, error: 'La fecha inicial no puede ser posterior a la fecha final.' };
  return { ok: true, desde: inicio, hasta: fin };
}

module.exports = { fechaUtc, validarRangoArchivo };
