'use strict';
// ─── RESULTADOS FINALES VERIFICADOS (se muestran hasta que empiece la siguiente temporada) ─────────────────────────
// Cifras cotejadas el 16-12-2026 con LigaPro (vía Teleamazonas, 14-dic), Diario Extra (13-dic), Wikipedia (fases finales) y la prensa
// internacional (La Nación, Yahoo, T13, 365Scores). Son la base de seguridad: si el sistema logra leer datos más recientes, los usa;
// si ninguna fuente automática responde, el lector sigue viendo el cierre oficial del torneo en lugar de una pantalla vacía.
const VERDE = '#16a34a', LIMA = '#65a30d', AMARILLO = '#ca8a04', AZUL = '#2563eb', ROJO = '#dc2626';
const n = (texto, color) => ({ texto, color });

const LIGAPRO_2026 = {
  temporada: '2026', fuente: 'LigaPro (vía Teleamazonas, 14-12-2026) y Diario Extra (13-12-2026)',
  resumen: 'La LigaPro 2026 terminó el 13 de diciembre. Independiente del Valle se coronó bicampeón; Delfín y Manta FC descendieron a la Serie B. La temporada 2027 arranca el viernes 29 de enero con nuevo formato.',
  podio: [{ lugar: 1, etiqueta: 'Campeón', equipo: 'Independiente del Valle', detalle: 'Bicampeón (2025 y 2026) · 87 pts' }, { lugar: 2, etiqueta: 'Subcampeón', equipo: 'Macará', detalle: '70 pts' }, { lugar: 3, etiqueta: 'Tercer lugar', equipo: 'Aucas', detalle: '64 pts' }],
  fases: [
    { id: 'acumulada', tipo: 'tabla', nombre: 'Tabla acumulada final', nota: 'Posiciones finales de la temporada 2026. Los cupos internacionales no se asignaron solo por el puesto: intervino la Copa Ecuador.',
      filas: [
        [1, 'Independiente del Valle', 87, 'Libertadores · fase de grupos', VERDE], [2, 'Macará', 70, 'Libertadores · fase de grupos', VERDE], [3, 'Aucas', 64, 'Libertadores · segunda fase previa', LIMA],
        [4, 'Liga de Quito', 63, 'Sudamericana', AZUL], [5, 'Barcelona SC', 57, 'Sudamericana', AZUL], [6, 'Universidad Católica', 56, 'Libertadores · primera fase previa (subcampeón de Copa Ecuador)', AMARILLO],
        [7, 'Deportivo Cuenca', 54, '', null], [8, 'Libertad FC', 51, 'Sudamericana', AZUL], [9, 'Mushuc Runa', 50, '', null], [10, 'Guayaquil City', 48, 'Sudamericana', AZUL],
        [11, 'Leones FC', 47, '', null], [12, 'Técnico Universitario', 46, '', null], [13, 'Orense', 45, '', null], [14, 'Emelec', 45, '', null], [15, 'Delfín', 42, 'Descendido a la Serie B', ROJO], [16, 'Manta FC', 34, 'Descendido a la Serie B', ROJO],
      ].map(([pos, equipo, pts, t, c]) => ({ pos, equipo, pts, nota: t ? n(t, c) : null })) },
    { id: 'hexagonal', tipo: 'tabla', nombre: 'Hexagonal por el título (cierre)', nota: 'Los seis primeros de la acumulada; incluye la diferencia de gol.',
      filas: [[1, 'Independiente del Valle', 87, 42], [2, 'Macará', 70, 10], [3, 'Aucas', 64, 4], [4, 'Liga de Quito', 63, 9], [5, 'Barcelona SC', 57, 7], [6, 'Universidad Católica', 56, 19]].map(([pos, equipo, pts, dif]) => ({ pos, equipo, pts, dif })) },
    { id: 'cuadrangular', tipo: 'tabla', nombre: 'Cuadrangular (cupo a la Sudamericana)', nota: 'Posiciones 7 a 10 tras la fase regular; los puntos se arrastran. Los dos primeros jugaron la Sudamericana.',
      filas: [[1, 'Libertad FC', 51, 'Sudamericana', AZUL], [2, 'Guayaquil City', 48, 'Sudamericana', AZUL], [3, 'Leones FC', 47, '', null], [4, 'Emelec', 45, '', null]].map(([pos, equipo, pts, t, c]) => ({ pos, equipo, pts, nota: t ? n(t, c) : null })) },
    { id: 'descenso', tipo: 'tabla', nombre: 'Hexagonal del descenso (final)', nota: 'Los dos últimos descendieron a la Serie B. Incluye la diferencia de gol.',
      filas: [[1, 'Deportivo Cuenca', 54, -7, 'Se salva', VERDE], [2, 'Mushuc Runa', 50, -7, 'Se salva', VERDE], [3, 'Técnico Universitario', 46, -10, 'Se salva', VERDE], [4, 'Orense', 45, -5, 'Se salva', VERDE], [5, 'Delfín', 42, -15, 'Descendido a la Serie B', ROJO], [6, 'Manta FC', 34, -33, 'Descendido a la Serie B', ROJO]].map(([pos, equipo, pts, dif, t, c]) => ({ pos, equipo, pts, dif, nota: n(t, c) })) },
    { id: 'regular', tipo: 'tabla', nombre: 'Fase regular (30 fechas)', nota: 'Así terminó la primera fase, antes de los hexagonales y el cuadrangular. Incluye la diferencia de gol.',
      filas: [[1, 'Independiente del Valle', 74, 40], [2, 'Universidad Católica', 51, 24], [3, 'Macará', 51, 8], [4, 'Aucas', 50, 5], [5, 'Liga de Quito', 46, 7], [6, 'Barcelona SC', 44, 7], [7, 'Libertad FC', 41, -1], [8, 'Leones FC', 39, -1],
        [9, 'Guayaquil City', 39, -3], [10, 'Emelec', 39, -9], [11, 'Mushuc Runa', 38, -9], [12, 'Deportivo Cuenca', 36, -12], [13, 'Orense', 33, -11], [14, 'Técnico Universitario', 32, -24], [15, 'Delfín', 28, -12], [16, 'Manta FC', 21, -25]].map(([pos, equipo, pts, dif]) => ({ pos, equipo, pts, dif })) },
  ],
};

// [equipo 1, equipo 2, ida, vuelta, global, ganador, detalle]   (marcadores en orientación equipo 1 – equipo 2)
const cruce = ([a, b, ida, vuelta, global, ganador, detalle]) => ({ a, b, ida, vuelta, global, ganador, detalle: detalle || '' });
const LIBERTADORES_2026 = {
  temporada: '2026', fuente: 'Wikipedia (fases finales), CONMEBOL y prensa deportiva',
  resumen: 'Palmeiras ganó la Copa Libertadores 2026: venció 1–0 a Estudiantes de La Plata en la final del 28 de noviembre en el Estadio Centenario de Montevideo. Es su cuarto título.',
  podio: [{ lugar: 1, etiqueta: 'Campeón', equipo: 'Palmeiras', detalle: '4.º título · 1–0 a Estudiantes en la final' }, { lugar: 2, etiqueta: 'Subcampeón', equipo: 'Estudiantes de La Plata', detalle: 'Segunda final perdida de su historia' }, { lugar: 3, etiqueta: 'Semifinalistas', equipo: 'Flamengo y Fluminense', detalle: 'No hay partido por el tercer puesto' }],
  fases: [
    { id: 'final', tipo: 'llave', nombre: 'Final', cruces: [{ a: 'Palmeiras', b: 'Estudiantes de La Plata', unico: '1–0', ganador: 'Palmeiras', detalle: '28 de noviembre · Estadio Centenario, Montevideo' }] },
    { id: 'semifinales', tipo: 'llave', nombre: 'Semifinales', cruces: [
      cruce(['Estudiantes de La Plata', 'Flamengo', '0–0', '0–0', 'Penales 3–2', 'Estudiantes de La Plata', 'Estudiantes eliminó al campeón vigente en los penales']),
      cruce(['Fluminense', 'Palmeiras', '1–2', '1–0', '2–2', 'Palmeiras', 'Empate global; avanzó Palmeiras (el reglamento define por penales)'])] },
    { id: 'cuartos', tipo: 'llave', nombre: 'Cuartos de final', cruces: [
      cruce(['Estudiantes de La Plata', 'Corinthians', '1–1', '1–0', '2–1', 'Estudiantes de La Plata']),
      cruce(['Palmeiras', 'LDU Quito', '1–0', '2–3', '3–3 (pen. 4–3)', 'Palmeiras', 'Eliminó a Liga de Quito en los penales']),
      cruce(['Fluminense', 'Platense', '2–0', '1–2', '3–2', 'Fluminense']),
      cruce(['Independiente del Valle', 'Flamengo', '0–2', '1–1', '1–3', 'Flamengo'])] },
    { id: 'octavos', tipo: 'llave', nombre: 'Octavos de final', cruces: [
      cruce(['Estudiantes de La Plata', 'Universidad Católica (CHI)', '1–1', '3–0', '4–1', 'Estudiantes de La Plata']),
      cruce(['Mirassol', 'LDU Quito', '1–1', '0–0', '1–1 (pen. 4–5)', 'LDU Quito']),
      cruce(['Fluminense', 'Independiente Rivadavia', '0–0', '1–1', '1–1 (pen. 5–4)', 'Fluminense']),
      cruce(['Deportes Tolima', 'Independiente del Valle', '0–1', '1–3', '1–4', 'Independiente del Valle']),
      cruce(['Cruzeiro', 'Flamengo', '1–1', '1–2', '2–3', 'Flamengo']),
      cruce(['Platense', 'Coquimbo Unido', '1–1', '0–0', '1–1 (pen. 7–6)', 'Platense']),
      cruce(['Palmeiras', 'Cerro Porteño', '1–1', '1–0', '2–1', 'Palmeiras']),
      cruce(['Rosario Central', 'Corinthians', '0–0', '0–1', '0–1', 'Corinthians'])] },
  ],
};
const SNAPSHOTS = { ligapro: LIGAPRO_2026, libertadores: LIBERTADORES_2026 };
module.exports = { SNAPSHOTS, LIGAPRO_2026, LIBERTADORES_2026 };
