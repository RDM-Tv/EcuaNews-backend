'use strict';
// ─── SERIES HISTÓRICAS VERIFICADAS (≥ 12 meses) ───────────────────────────────────────────────────────────────
// Solo cifras publicadas por fuentes oficiales o por varios medios que coinciden. Nada se estima ni se interpola.
// Se mezclan con lo que EcuaNews registra por su cuenta (lo registrado manda sobre esta serie el mismo día).
// Revisado el 14-12-2026. Si una cifra oficial se corrige, se cambia aquí y listo.
//
//  · Combustibles: ARCH (Extra, Ecopaís, diésel prémium; sistema de bandas, periodos que empiezan el día 12) y, para la Súper,
//    precio SUGERIDO de Petroecuador (liberado). Fuentes: Primicias, El Universo, El Comercio, Metro Ecuador, Expreso, El Diario, Teleamazonas.
//    La Súper tiene cifras distintas según el medio en marzo y agosto-octubre (Primicias 3,41 / 4,64 frente a 3,62 / 4,74-4,89 en Expreso, Metro,
//    El Diario y Radio Mega Estación): se usa la versión que repiten tres o más medios.
//  · Inflación anual: INEC (boletines técnicos IPC; serie redifundida por el Banco Central del Ecuador). Es comparable pese al cambio de base de julio 2026.
//  · Canasta: INEC. La CFB (1982) se publicó hasta junio de 2026; desde julio de 2026 es la CFBC. NO son una misma serie: se rotulan distinto.
const iso = (y, m, d, h = 17) => new Date(Date.UTC(y, m - 1, d, h, 0, 0)).toISOString();
const finMes = (y, m) => iso(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());
const dia12 = (y, m) => iso(y, m, 12, 5);                  // 00:00 de Ecuador (UTC-5) del día 12

// [año, mes, valor]
const EXTRA = [[2025, 10, 2.91], [2025, 11, 2.84], [2025, 12, 2.72], [2026, 1, 2.671], [2026, 2, 2.763], [2026, 3, 2.890], [2026, 4, 3.024], [2026, 5, 3.164], [2026, 6, 3.312], [2026, 7, 3.265], [2026, 8, 3.242], [2026, 9, 3.212], [2026, 10, 3.17], [2026, 11, 3.124], [2026, 12, 3.081]];
const DIESEL = [[2025, 9, 2.80], [2025, 12, 2.768], [2026, 1, 2.712], [2026, 2, 2.700], [2026, 3, 2.828], [2026, 4, 2.962], [2026, 5, 3.103], [2026, 6, 3.251], [2026, 7, 3.204], [2026, 8, 3.181], [2026, 9, 3.151], [2026, 10, 3.11], [2026, 11, 3.063], [2026, 12, 3.019]];
const SUPER = [[2025, 11, 3.40], [2025, 12, 3.53], [2026, 1, 3.36], [2026, 2, 3.19], [2026, 3, 3.62], [2026, 4, 4.57], [2026, 5, 4.81], [2026, 6, 5.70], [2026, 7, 5.61], [2026, 8, 4.74], [2026, 9, 4.89], [2026, 10, 5.42], [2026, 11, 5.45], [2026, 12, 4.70]];
// Inflación anual (%), último día de cada mes. Nov-2026: boletín INEC 11-2026; el resto, serie del BCE.
const INFLACION = [[2024, 11, 1.51], [2024, 12, 0.53], [2025, 1, 0.26], [2025, 2, 0.25], [2025, 3, 0.31], [2025, 4, -0.69], [2025, 5, 0.46], [2025, 6, 1.48], [2025, 7, 0.72], [2025, 8, 0.81], [2025, 9, 0.72], [2025, 10, 1.24], [2025, 11, 1.05], [2025, 12, 1.91],
  [2026, 1, 2.44], [2026, 2, 2.56], [2026, 3, 2.33], [2026, 4, 2.60], [2026, 5, 0.92], [2026, 6, 1.65], [2026, 7, 1.39], [2026, 8, 1.12], [2026, 9, 1.34], [2026, 10, 1.39], [2026, 11, 2.00]];
// Canasta: CFB (metodología anterior, hasta junio 2026) y CFBC (desde julio 2026). Solo meses con cifra oficial confirmada.
const CFB = [[2024, 7, 798.00], [2026, 1, 821.80], [2026, 3, 829.38], [2026, 6, 824.85]];
const CFBC = [[2026, 7, 825.17], [2026, 11, 838.28]];

const pts = (lista, unidad, fuente, fecha) => lista.map(([y, m, v]) => ({ valor: v, unidad, fuente, registrado_en: fecha(y, m) }));
const FUEL = 'USD/galón';
const SERIES = {
  gasolina_extra: () => pts(EXTRA, FUEL, 'ARCH · vigente desde el día 12', dia12),
  gasolina_ecopais: () => pts(EXTRA, FUEL, 'ARCH · vigente desde el día 12', dia12),   // Extra y Ecopaís tienen el mismo precio en todo el periodo
  diesel: () => pts(DIESEL, FUEL, 'ARCH · diésel prémium · vigente desde el día 12', dia12),
  gasolina_super: () => pts(SUPER, FUEL, 'Petroecuador · precio sugerido (liberado)', dia12),
  inflacion: () => pts(INFLACION, '%', 'INEC · IPC variación anual', finMes),
  canasta_basica: () => pts(CFB, 'USD', 'INEC · CFB (metodología anterior)', finMes).concat(pts(CFBC, 'USD', 'INEC · CFBC (desde julio 2026)', finMes)),
};
const CLAVES_CURADAS = Object.keys(SERIES);
const serieCurada = clave => (SERIES[clave] ? SERIES[clave]().sort((a, b) => Date.parse(a.registrado_en) - Date.parse(b.registrado_en)) : []);
module.exports = { serieCurada, CLAVES_CURADAS, dia12, finMes };
