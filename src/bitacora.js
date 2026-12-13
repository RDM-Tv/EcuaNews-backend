'use strict';
// ─── BITÁCORA DEL SISTEMA (en memoria) ────────────────────────────────────────
// Guarda los últimos eventos operativos (fuentes que caen o se recuperan, proveedores externos caídos, etc.)
// para mostrarlos en el Centro de control del panel. Se reinicia cuando Render reinicia el servidor.
const MAX = 200;
const REGISTROS = [];
function registrar(nivel, area, mensaje, extra) {
  REGISTROS.push({ ts: new Date().toISOString(), nivel, area, mensaje: String(mensaje || '').slice(0, 300), extra: extra || null });
  if (REGISTROS.length > MAX) REGISTROS.splice(0, REGISTROS.length - MAX);
}
const recientes = (n = 100) => REGISTROS.slice(-n).reverse();
const limpiar = () => { REGISTROS.length = 0; };
module.exports = { registrar, recientes, limpiar };
