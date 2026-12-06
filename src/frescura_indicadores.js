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

function enriquecerFrescura(indicador, ahora = Date.now()) {
  const ts = indicador?.actualizado_en ? Date.parse(indicador.actualizado_en) : NaN;
  const edad_horas = Number.isFinite(ts) ? Math.max(0, (ahora - ts) / 3600000) : null;
  const limite = UMBRALES_HORAS[indicador?.clave] || 24 * 60;
  const estado_frescura = !indicador?.valor || edad_horas === null
    ? 'sin_dato'
    : edad_horas > limite ? 'desactualizado' : 'vigente';
  return { ...indicador, edad_horas: edad_horas === null ? null : Math.round(edad_horas), estado_frescura };
}

module.exports = { UMBRALES_HORAS, enriquecerFrescura };
