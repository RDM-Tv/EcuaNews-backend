'use strict';
// ─── GEOGRAFÍA DE ECUADOR (provincias y cantones principales) ─────────────────
// Sin servicios externos: palabras clave normalizadas (sin tildes, en minúsculas) para ubicar una noticia.
// Se evitan nombres ambiguos (p. ej. "Sucre", "Bolívar", "Olmedo", "Mejía") porque también son personas, equipos o calles.
const { normalize, has } = require('./classifier');

const PROVINCIAS = {
  'Esmeraldas': ['esmeraldas', 'atacames', 'quininde', 'muisne'], 'Carchi': ['carchi', 'tulcan'],
  'Sucumbíos': ['sucumbios', 'nueva loja', 'lago agrio'], 'Imbabura': ['imbabura', 'ibarra', 'otavalo', 'cotacachi'],
  'Pichincha': ['pichincha', 'quito', 'cayambe'], 'Napo': ['napo'], 'Orellana': ['orellana', 'francisco de orellana'],
  'Manabí': ['manabi', 'manta', 'portoviejo', 'montecristi', 'chone', 'jipijapa', 'bahia de caraquez', 'jaramijo'],
  'Santo Domingo': ['santo domingo', 'tsachilas'], 'Cotopaxi': ['cotopaxi', 'latacunga'],
  'Tungurahua': ['tungurahua', 'ambato', 'banos de agua santa'], 'Pastaza': ['pastaza', 'puyo'],
  'Los Ríos': ['los rios', 'babahoyo', 'quevedo', 'vinces'], 'Bolívar': ['guaranda', 'provincia de bolivar'],
  'Chimborazo': ['chimborazo', 'riobamba'], 'Morona Santiago': ['morona santiago', 'macas'],
  'Santa Elena': ['santa elena', 'salinas', 'montanita'], 'Guayas': ['guayas', 'guayaquil', 'samborondon', 'daule'],
  'Cañar': ['canar', 'azogues', 'biblian'], 'Azuay': ['azuay', 'cuenca', 'gualaceo'],
  'El Oro': ['el oro', 'machala', 'huaquillas', 'santa rosa'], 'Loja': ['loja', 'catamayo', 'macara'],
  'Zamora Chinchipe': ['zamora chinchipe', 'zamora'], 'Galápagos': ['galapagos', 'puerto ayora', 'puerto baquerizo'],
};

// Cantones principales → provincia. Cantón (nombre para mostrar) : [palabras clave], provincia
const CANTONES = [
  ['Quito', 'Pichincha', ['quito']], ['Cayambe', 'Pichincha', ['cayambe']], ['Rumiñahui (Sangolquí)', 'Pichincha', ['sangolqui', 'ruminahui']],
  ['Mejía (Machachi)', 'Pichincha', ['machachi']], ['Pedro Moncayo', 'Pichincha', ['tabacundo']], ['Los Bancos', 'Pichincha', ['los bancos']],
  ['Guayaquil', 'Guayas', ['guayaquil']], ['Daule', 'Guayas', ['daule']], ['Durán', 'Guayas', ['duran']], ['Milagro', 'Guayas', ['milagro']],
  ['Samborondón', 'Guayas', ['samborondon']], ['Naranjal', 'Guayas', ['naranjal']], ['El Triunfo', 'Guayas', ['el triunfo']],
  ['Playas', 'Guayas', ['general villamil', 'playas guayas']], ['Yaguachi', 'Guayas', ['yaguachi']], ['Balzar', 'Guayas', ['balzar']],
  ['Manta', 'Manabí', ['manta']], ['Portoviejo', 'Manabí', ['portoviejo']], ['Montecristi', 'Manabí', ['montecristi']], ['Jaramijó', 'Manabí', ['jaramijo']],
  ['Chone', 'Manabí', ['chone']], ['Jipijapa', 'Manabí', ['jipijapa']], ['Pedernales', 'Manabí', ['pedernales']],
  ['Sucre (Bahía de Caráquez)', 'Manabí', ['bahia de caraquez']], ['Rocafuerte', 'Manabí', ['rocafuerte']], ['Tosagua', 'Manabí', ['tosagua']],
  ['El Carmen', 'Manabí', ['el carmen manabi', 'canton el carmen']], ['Paján', 'Manabí', ['pajan']], ['Puerto López', 'Manabí', ['puerto lopez']],
  ['Cuenca', 'Azuay', ['cuenca']], ['Gualaceo', 'Azuay', ['gualaceo']], ['Paute', 'Azuay', ['paute']], ['Sígsig', 'Azuay', ['sigsig']],
  ['Santa Isabel', 'Azuay', ['santa isabel azuay']], ['Girón', 'Azuay', ['giron azuay']],
  ['Ambato', 'Tungurahua', ['ambato']], ['Baños de Agua Santa', 'Tungurahua', ['banos de agua santa']], ['Pelileo', 'Tungurahua', ['pelileo']],
  ['Latacunga', 'Cotopaxi', ['latacunga']], ['Salcedo', 'Cotopaxi', ['salcedo']], ['La Maná', 'Cotopaxi', ['la mana']],
  ['Riobamba', 'Chimborazo', ['riobamba']], ['Guano', 'Chimborazo', ['guano chimborazo']], ['Alausí', 'Chimborazo', ['alausi']],
  ['Ibarra', 'Imbabura', ['ibarra']], ['Otavalo', 'Imbabura', ['otavalo']], ['Cotacachi', 'Imbabura', ['cotacachi']], ['Atuntaqui (Antonio Ante)', 'Imbabura', ['atuntaqui']],
  ['Tulcán', 'Carchi', ['tulcan']], ['Montúfar (San Gabriel)', 'Carchi', ['san gabriel carchi']],
  ['Loja', 'Loja', ['loja']], ['Catamayo', 'Loja', ['catamayo']], ['Macará', 'Loja', ['macara']], ['Cariamanga (Calvas)', 'Loja', ['cariamanga']],
  ['Machala', 'El Oro', ['machala']], ['Huaquillas', 'El Oro', ['huaquillas']], ['Pasaje', 'El Oro', ['pasaje el oro', 'canton pasaje']],
  ['Santa Rosa', 'El Oro', ['santa rosa el oro', 'canton santa rosa']], ['Arenillas', 'El Oro', ['arenillas']], ['Zaruma', 'El Oro', ['zaruma']], ['Piñas', 'El Oro', ['pinas el oro']],
  ['Esmeraldas', 'Esmeraldas', ['esmeraldas']], ['Atacames', 'Esmeraldas', ['atacames']], ['Quinindé', 'Esmeraldas', ['quininde']], ['Muisne', 'Esmeraldas', ['muisne']],
  ['San Lorenzo', 'Esmeraldas', ['san lorenzo esmeraldas']],
  ['Santo Domingo', 'Santo Domingo', ['santo domingo']], ['Babahoyo', 'Los Ríos', ['babahoyo']], ['Quevedo', 'Los Ríos', ['quevedo']], ['Vinces', 'Los Ríos', ['vinces']],
  ['Ventanas', 'Los Ríos', ['ventanas los rios']], ['Guaranda', 'Bolívar', ['guaranda']],
  ['Santa Elena', 'Santa Elena', ['santa elena']], ['Salinas', 'Santa Elena', ['salinas']], ['La Libertad', 'Santa Elena', ['la libertad santa elena']],
  ['Azogues', 'Cañar', ['azogues']], ['Biblián', 'Cañar', ['biblian']], ['La Troncal', 'Cañar', ['la troncal']],
  ['Lago Agrio', 'Sucumbíos', ['lago agrio', 'nueva loja']], ['Francisco de Orellana (Coca)', 'Orellana', ['francisco de orellana', 'el coca']],
  ['Tena', 'Napo', ['tena napo', 'canton tena']], ['Puyo', 'Pastaza', ['puyo']], ['Macas', 'Morona Santiago', ['macas']],
  ['Zamora', 'Zamora Chinchipe', ['zamora chinchipe']], ['Puerto Ayora (Santa Cruz)', 'Galápagos', ['puerto ayora']],
  ['San Cristóbal', 'Galápagos', ['puerto baquerizo']],
];

function provinciasDe(textoNormalizado) {
  const t = String(textoNormalizado || '');
  return Object.entries(PROVINCIAS).filter(([, kws]) => kws.some(k => has(t, k))).map(([n]) => n);
}
function cantonesDe(textoNormalizado) {
  const t = String(textoNormalizado || '');
  return CANTONES.filter(([, , kws]) => kws.some(k => has(t, k))).map(([nombre, provincia]) => ({ nombre, provincia }));
}
const norm = s => normalize(s);

module.exports = { PROVINCIAS, CANTONES, provinciasDe, cantonesDe, norm };
