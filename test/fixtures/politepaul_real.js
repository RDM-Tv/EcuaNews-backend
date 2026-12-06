// Extractos REALES (6 dic 2026) de feeds de politepaul.com, recortados. Se usan para probar la limpieza de cuentas de X.
const PIE = '\nDelivered by PolitePaul service';
const item = (title, link, desc, enc) => `<item><title>${title}</title><link>${link}</link><description>${desc}${PIE}</description><pubDate>Sun, 06 Dec 2026 06:00:00 -0000</pubDate><guid isPermaLink="false">${link}</guid>${enc ? `<enclosure length="1000000" type="image/jpeg" url="${enc.replace(/&/g, '&amp;')}"></enclosure>` : ''}</item>`;
const canal = (t, l, items) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${t}</title><link>${l}</link><lastBuildDate>Sun, 06 Dec 2026 06:29:26 -0000</lastBuildDate>${items.join('')}</channel></rss>`;
const AVATAR = 'https://pbs.twimg.com/profile_images/1975974158384173056/m3BxyCRx_normal.jpg';

module.exports = {
  // título = nombre de la cuenta; el texto está en la descripción; primer item es publicidad
  emergencias: canal('Emergencias Ec (@EmergenciasEc) / X', 'https://x.com/EmergenciasEc', [
    item('Emergencias Ec', 'https://x.com/EmergenciasEc/status/2051011171289804952', '¡Potencia tu marca con los expertos! \n​✅ Cobertura Multiplataforma: Anunciamos tu negocio en X, Instagram, FB, TikTok, Threads y YouTube.', AVATAR),
    item('Emergencias Ec', 'https://x.com/EmergenciasEc/status/2129453688158613752', 'Accidente de tránsito bajando el puente de la Av. Juan Tanca Marengo, vehículo volcado.', AVATAR),
    item('Emergencias Ec', 'https://x.com/EmergenciasEc/status/2129441816504135810', 'Un vehículo se incendió en vía a la costa, tráfico pesado.', AVATAR),
    item('Emergencias Ec', 'https://x.com/EmergenciasEc/status/2129370103573537257', 'Manabí vive un desastre sin precedentes por los estragos del fenómeno de El Niño.\nInundaciones, deslaves y un socavón en el cantón San Vicente dejan fallecidos, desaparecidos y graves daños materiales.', AVATAR),
  ]),
  // notas vacías repetidas, enlaces #código, retuits con enlace al perfil de otra cuenta
  riesgos: canal('Riesgos Ecuador (@Riesgos_Ec) / X', 'https://x.com/Riesgos_Ec', [
    item('', 'https://x.com/Riesgos_Ec#afe8736c4e69f1cbc8a0d94c59817785', '', 'https://pbs.twimg.com/profile_images/2097406851990392832/dLHrPKGH_normal.jpg'),
    item('📍 Manabí | San Vicente\n\nLa SNGR, en coordinación con la ', 'https://x.com/PoliciaEcuador', '📍 Manabí | San Vicente\n\nLa SNGR, en coordinación con la '),
    item('', 'https://x.com/Riesgos_Ec#afe8736c4e69f1cbc8a0d94c59817785', '', 'https://pbs.twimg.com/profile_images/2097406851990392832/dLHrPKGH_normal.jpg'),
    item('📍 Manabí | San Vicente\n\nLa SNGR articuló la movilización del Cuerpo de Bomberos de Portoviejo hacia San Vicente para reforzar las labores de evacuación y atención a las familias afectadas por las inundaciones, en coordinación con el ', 'https://x.com/CoeNacional_Ec', '📍 Manabí | San Vicente\n\nLa SNGR articuló la movilización del Cuerpo de Bomberos de Portoviejo hacia San Vicente para reforzar las labores de evacuación y atención a las familias afectadas por las inundaciones, en coordinación con el '),
    item('📍 Manabí | San Vicente\n\n', 'https://x.com/RobertoLuqueN', '📍 Manabí | San Vicente\n\n'),
    item('📍 Manabí | San Vicente\n\nAnte las fuertes lluvias, la SNGR participa en las labores de evacuación de familias en El Tillal y otros sectores afectados del cantón.', 'https://x.com/Riesgos_Ec#b0ed1e71b07399d34f005f6c55103438', '📍 Manabí | San Vicente\n\nAnte las fuertes lluvias, la SNGR participa en las labores de evacuación de familias en El Tillal y otros sectores afectados del cantón.'),
    item('📍 Orellana | Francisco de Orellana\n\nLa SNGR capacitó a Jóvenes en Acción en prevención de incendios forestales y evacuación; y a aspirantes de Protección Civil en primeros auxilios.', 'https://x.com/Riesgos_Ec#ee522903a3a62244683ee0052a510a6b', '📍 Orellana | Francisco de Orellana\n\nLa SNGR capacitó a Jóvenes en Acción en prevención de incendios forestales y evacuación; y a aspirantes de Protección Civil en primeros auxilios.'),
  ]),
  // casi todos los enlaces son x.com/cuenta#código; titulares largos con varios párrafos y hashtags
  informado: canal('Ecuador Informado (@ecuainformado) / X', 'https://x.com/ecuainformado', [
    item('🔵 ⚖️ El TCE amplía la suspensión de Revolución Ciudadana\n\n📄 El juez Joaquín Viteri extendió por 15 meses más la suspensión provisional de la lista 5 en el registro de organizaciones políticas del CNE.', 'https://x.com/ecuainformado#4ee5cfef29382938935136dfb6218bd7', '🔵 ⚖️ El TCE amplía la suspensión de Revolución Ciudadana\n\n📄 El juez Joaquín Viteri extendió por 15 meses más la suspensión provisional de la lista 5 en el registro de organizaciones políticas del CNE.'),
    item('🔵📍 Varias personas afectadas fueron evacuadas en el cantón San Vicente, provincia de Manabí, tras registrarse incidentes que obligaron a abandonar sus viviendas de manera preventiva.\n\n#SanVicente #Manabí #Emergencia', 'https://x.com/ecuainformado#51f9548cd7eddc4d66f90cd523648f19', '🔵📍 Varias personas afectadas fueron evacuadas en el cantón San Vicente, provincia de Manabí, tras registrarse incidentes que obligaron a abandonar sus viviendas de manera preventiva.\n\n#SanVicente #Manabí #Emergencia'),
    item('El COE Cantonal de Portoviejo resolvió declarar en emergencia territorial focalizada en el sector Miraflores Alto, ante el riesgo de deslizamientos.', 'https://x.com/ecuainformado/status/2129403639215104085/photo/5', 'El COE Cantonal de Portoviejo resolvió declarar en emergencia territorial focalizada en el sector Miraflores Alto, ante el riesgo de deslizamientos.', 'https://pbs.twimg.com/media/HY0pUkCXcAAjPEF?format=jpg&name=large'),
  ]),
  // la descripción a veces está vacía y el título trae todo
  marcador: canal('Marcador (@marcadorec) / X', 'https://x.com/marcadorec', [
    item('Aucas empata con Universidad Católica y deja para la última fecha la definición de su cupo a la Copa Libertadores 2027 🏆\n\n➡️ ow.ly/k1Pl510csUp', 'https://x.com/marcadorec/status/2129365361162133937', ''),
    item('🔴 #EnVivo \n\n🏆#LigaEcuabet2026 | Fecha 9 hexagonal\n\nTermina el partido, #Aucas y #UCatólica empata 0-0 en Chillo-Jijón ➡️', 'https://x.com/marcadorec/status/2129359171669684587', '[En VIVO] Aucas vs. U. Católica, por la fecha 9 del primer hexagonal de Liga Pro', 'https://pbs.twimg.com/card_img/2129005382924165120/NKOWiAT_?format=jpg&name=medium'),
  ]),
};
