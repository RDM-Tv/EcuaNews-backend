'use strict';

// Convierte el estado interno de cada feed en un diagnóstico legible para el panel.
// No interpreta la ausencia de publicaciones como caída: usa la última lectura exitosa.
function diagnosticarFuente(fuente, ahora = Date.now()) {
  const lastOk = Number(fuente?.lastOk) > 0 ? Number(fuente.lastOk) : null;
  const edadMin = lastOk == null ? null : Math.max(0, Math.round((ahora - lastOk) / 60000));
  let estado = 'sin_verificar';
  let etiqueta = 'Pendiente de primera lectura';

  if (fuente?.referencia === true) {
    estado = 'referencia';
    etiqueta = 'Portal oficial de consulta directa; no se sondea automáticamente';
  } else if (fuente?.ok === false) {
    if (lastOk == null) {
      estado = 'fallando';
      etiqueta = 'No se ha podido leer';
    } else if (edadMin > 180) {
      estado = 'desactualizada';
      etiqueta = 'Sin lectura exitosa hace más de 3 horas';
    } else {
      estado = 'degradada';
      etiqueta = 'Falló la última lectura; existe una lectura anterior';
    }
  } else if (fuente?.ok === true) {
    if (lastOk == null) {
      estado = 'sin_verificar';
      etiqueta = 'Lectura exitosa sin marca de tiempo';
    } else if (edadMin <= 45) {
      estado = 'operativa';
      etiqueta = 'Lectura reciente';
    } else if (edadMin <= 180) {
      estado = 'retrasada';
      etiqueta = 'Última lectura entre 45 minutos y 3 horas';
    } else {
      estado = 'desactualizada';
      etiqueta = 'Sin lectura exitosa hace más de 3 horas';
    }
  }

  return {
    id: String(fuente?.id || ''),
    nombre: String(fuente?.nombre || fuente?.name || fuente?.id || 'Fuente sin nombre'),
    estado,
    etiqueta,
    fallos_consecutivos: Math.max(0, Number(fuente?.fails) || 0),
    ultima_lectura_exitosa: lastOk ? new Date(lastOk).toISOString() : null,
    edad_ultima_lectura_min: edadMin,
    error: fuente?.error ? String(fuente.error).slice(0, 300) : null,
    es_portal_referencia: fuente?.referencia === true,
  };
}

function resumirFuentes(fuentes = [], ahora = Date.now()) {
  const detalle = fuentes.map(f => diagnosticarFuente(f, ahora));
  const conteo = { operativas: 0, retrasadas: 0, degradadas: 0, fallando: 0, desactualizadas: 0, sin_verificar: 0, portales_referencia: 0 };
  for (const f of detalle) { const clave = f.estado === 'operativa' ? 'operativas' : f.estado === 'degradada' ? 'degradadas' : f.estado === 'retrasada' ? 'retrasadas' : f.estado === 'fallando' ? 'fallando' : f.estado === 'desactualizada' ? 'desactualizadas' : f.estado === 'referencia' ? 'portales_referencia' : 'sin_verificar'; conteo[clave]++; }
  return { total: detalle.length, conteo, fuentes: detalle };
}

module.exports = { diagnosticarFuente, resumirFuentes };
