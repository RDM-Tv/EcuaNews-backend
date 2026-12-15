// La frescura mide cuándo EcuaNews verificó el dato, no la fecha de publicación
// de la fuente. La nota conserva la referencia/periodo original cuando está disponible.
const UMBRALES_HORAS = Object.freeze({
  riesgo_pais: 72,
  petroleo_wti: 168,
  inflacion: 24 * 60,
  canasta_basica: 24 * 60,
  gasolina_extra: 24 * 60,
  gasolina_ecopais: 24 * 60,
  gasolina_super: 24 * 60,
  diesel: 24 * 60,
  sbu: 24 * 400,
});

// Mercados en vivo: se refrescan cada pocos minutos; el margen cubre fines de semana y reposo del servidor gratuito.
const UMBRALES_PREFIJO = Object.freeze({ cripto_: 3, metal_: 6, accion_: 72 });
function limiteHoras(clave) {
  if (UMBRALES_HORAS[clave]) return UMBRALES_HORAS[clave];
  const p = Object.keys(UMBRALES_PREFIJO).find(k => String(clave || '').startsWith(k));
  return p ? UMBRALES_PREFIJO[p] : 24 * 60;
}

const COMBUSTIBLES = new Set(['gasolina_extra', 'gasolina_ecopais', 'gasolina_super', 'diesel']);
function enriquecerFrescura(indicador, ahora = Date.now()) {
  if (COMBUSTIBLES.has(indicador?.clave)) return frescuraCombustible(indicador, ahora);
  return frescuraGeneral(indicador, ahora);
}
// Los combustibles cambian el día 12. Un precio solo es "vigente" si se verificó PARA EL PERIODO ACTUAL; pasadas 36 h del inicio del periodo
// sin verificar el nuevo precio se marca desactualizado (antes bastaba con que el sistema hubiera "mirado" hace menos de 60 días).
function frescuraCombustible(indicador, ahora) {
  const { periodoVigente, vigenciaDe } = require('./combustibles');
  const ts = indicador?.actualizado_en ? Date.parse(indicador.actualizado_en) : NaN;
  const edad_horas = Number.isFinite(ts) ? Math.max(0, (ahora - ts) / 3600000) : null;
  const per = periodoVigente(ahora), vig = vigenciaDe(indicador?.nota);
  const verificadoEsteperiodo = !!vig && vig >= per.desde;
  const estado_frescura = !indicador?.valor || edad_horas === null ? 'sin_dato' : (verificadoEsteperiodo || per.horasDesde < 36) ? 'vigente' : 'desactualizado';
  return { ...indicador, edad_horas: edad_horas === null ? null : Math.round(edad_horas), estado_frescura, vigencia_desde: vig, periodo_actual_desde: per.desde };
}
function frescuraGeneral(indicador, ahora) {
  const ts = indicador?.actualizado_en ? Date.parse(indicador.actualizado_en) : NaN;
  const edad_horas = Number.isFinite(ts) ? Math.max(0, (ahora - ts) / 3600000) : null;
  const limite = limiteHoras(indicador?.clave);
  const estado_frescura = !indicador?.valor || edad_horas === null
    ? 'sin_dato'
    : edad_horas > limite ? 'desactualizado' : 'vigente';
  return { ...indicador, edad_horas: edad_horas === null ? null : Math.round(edad_horas), estado_frescura };
}

module.exports = { UMBRALES_HORAS, UMBRALES_PREFIJO, limiteHoras, enriquecerFrescura };
