const net = require('net');

function hostPrivado(host = '') {
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const tipo = net.isIP(h);
  if (tipo === 4) {
    const a = h.split('.').map(Number);
    return a[0] === 0 || a[0] === 10 || a[0] === 127 || (a[0] === 169 && a[1] === 254) ||
      (a[0] === 172 && a[1] >= 16 && a[1] <= 31) || (a[0] === 192 && a[1] === 168) ||
      (a[0] === 100 && a[1] >= 64 && a[1] <= 127);
  }
  if (tipo === 6) return h === '::' || h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:') || h.startsWith('::ffff:127.') || h.startsWith('::ffff:10.');
  return false;
}

function bloquearRedireccionPrivada(options) {
  const host = options.hostname || options.host || '';
  if (hostPrivado(host)) throw new Error('Redirección bloqueada hacia una dirección privada');
}

module.exports = { hostPrivado, bloquearRedireccionPrivada };
