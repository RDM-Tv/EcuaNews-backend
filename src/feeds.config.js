// Cada fuente intenta, en orden:
//   1) su RSS propio (url)   2) RSS alternos (alt)   3) Bing News filtrado por su sitio (bing: 'dominio.com')
// Bing devuelve la dirección REAL de la nota (Google News no: sus enlaces se rompen).
// Si una fuente falla seguido, el servidor la reintenta con menos frecuencia (ver fetcher.js).
// El panel /admin.html muestra cuáles funcionan y por qué fallan.
const FEEDS = [
// ── FUENTES OFICIALES: SISMOS, RIESGOS, ALERTAS Y OCEANOGRAFÍA ─────────────
// Se leen como páginas HTML cuando no ofrecen un RSS público estable.
// IG-EPN: el dominio principal puede responder 403 desde IPs de centros de datos.
// El host www2 publica los mismos listados y expone el RSS Joomla de cada categoría.
// Se deja el host principal como respaldo; Bing queda como tercer mecanismo.
{ id:'igepn', name:'Instituto Geofísico - IG-EPN', url:'https://www2.igepn.edu.ec/content/39-noticias?start=0&type=rss', alt:['https://politepaul.com/fd/XYayPeHGjoCX.xml','https://www.igepn.edu.ec/content/39-noticias?start=0&type=rss','https://www2.igepn.edu.ec/servicios/noticias?start=0&type=atom'], verifica:/ig-?epn|instituto geof[ií]sico/i, estricto:true, bing:'igepn.edu.ec', bingQ:'igepn.edu.ec/servicios/noticias', html:{ url:'https://www2.igepn.edu.ec/servicios/noticias', host:'www2.igepn.edu.ec' }, ciudad_base:null,  tipo:'rss', activo:true },
{ id:'igepn_sismos', name:'IG-EPN - Noticias de sismos', url:'https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=rss', alt:['https://politepaul.com/fd/XYayPeHGjoCX.xml','https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=atom','https://www.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=rss'], verifica:/ig-?epn|instituto geof[ií]sico/i, estricto:true, filtro:/sismo|s[ií]smic|temblor|terremoto|volc[aá]n/i, bing:'igepn.edu.ec', bingQ:'igepn.edu.ec/servicios/noticias sismos', html:{ url:'https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos', host:'www2.igepn.edu.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'igepn_mapa_sismos', name:'IG-EPN - Mapa de últimos sismos', url:'https://www.igepn.edu.ec/mapa-ultimos-sismos', alt:[], bing:'igepn.edu.ec', html:{ url:'https://www.igepn.edu.ec/mapa-ultimos-sismos', host:'igepn.edu.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
{ id:'gestion_riesgos', name:'Secretaría de Gestión de Riesgos', url:'https://www.gestionderiesgos.gob.ec/feed/', alt:['https://www.gestionderiesgos.gob.ec/?feed=rss2'], bing:'gestionderiesgos.gob.ec', html:{ url:'https://www.gestionderiesgos.gob.ec/', host:'gestionderiesgos.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'alertas_ecuador', name:'Alertas Ecuador', url:'https://alertasecuador.gob.ec/', alt:[], bing:'alertasecuador.gob.ec', html:{ url:'https://alertasecuador.gob.ec/', host:'alertasecuador.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
{ id:'alertas_sgr', name:'SGR - Niveles de alertas vigentes', url:'https://www.gestionderiesgos.gob.ec/niveles-de-alertas-y-declaratorias-vigentes-establecidas-por-la-sgr/', alt:[], bing:'gestionderiesgos.gob.ec', html:{ url:'https://www.gestionderiesgos.gob.ec/niveles-de-alertas-y-declaratorias-vigentes-establecidas-por-la-sgr/', host:'gestionderiesgos.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
{ id:'inamhi', name:'INAMHI - Servicios meteorológicos', url:'https://www.inamhi.gob.ec/feed/', alt:['https://www.inamhi.gob.ec/?feed=rss2'], bing:'inamhi.gob.ec', html:{ url:'https://www.inamhi.gob.ec/', host:'inamhi.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'inamhi_alertas', name:'INAMHI - Alertas meteorológicas', url:'https://servicios.inamhi.gob.ec/alertas/', alt:[], bing:'inamhi.gob.ec', html:{ url:'https://servicios.inamhi.gob.ec/alertas/', host:'inamhi.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
{ id:'inocar', name:'INOCAR - Instituto Oceanográfico y Antártico', url:'https://www.inocar.mil.ec/', alt:['https://www.inocar.mil.ec/web/index.php?format=feed&type=rss'], bing:'inocar.mil.ec', html:{ url:'https://www.inocar.mil.ec/', host:'inocar.mil.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
{ id:'inocar_tsunamis', name:'INOCAR - Tsunamis', url:'https://www.inocar.mil.ec/web/index.php/tsunamis', alt:[], bing:'inocar.mil.ec', html:{ url:'https://www.inocar.mil.ec/web/index.php/tsunamis', host:'inocar.mil.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
// ── Fuentes de emergencia agregadas (soloAlertas: se evalúan en Emergencias y NO se mezclan con las noticias normales) ──
{ id:'inocar_eventos', name:'INOCAR - Eventos de tsunami', url:'https://www.inocar.mil.ec/tsunamis/eventos.php', alt:[], html:{ url:'https://www.inocar.mil.ec/tsunamis/eventos.php', host:'inocar.mil.ec', tabla:true, prefijo:'Evento de tsunami: ' }, ciudad_base:null, tipo:'rss', activo:true, soloAlertas:true },
{ id:'igepn_ultimos', name:'IG-EPN - Últimos sismos', url:'https://www.igepn.edu.ec/ultimos-sismos', alt:[], html:{ url:'https://www.igepn.edu.ec/ultimos-sismos', host:'igepn.edu.ec', tabla:true, prefijo:'Sismo: ' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true, soloAlertas:true },
{ id:'tsunami_ptwc', name:'Centro de Alerta de Tsunamis del Pacífico (PTWC)', url:'https://www.tsunami.gov/events/xml/PHEBAtom.xml', alt:['https://www.tsunami.gov/events/xml/PAAQAtom.xml'], filtro:/ecuador|gal[aá]pagos|south america|sudam[eé]rica|pacific[- ]wide|colombia|peru|per[uú]/i, ciudad_base:null, tipo:'rss', activo:true, soloAlertas:true },
{ id:'ecu911', name:'ECU 911', url:'https://www.ecu911.gob.ec/category/noticias/feed/', alt:['https://www.ecu911.gob.ec/feed/'], bing:'ecu911.gob.ec', html:{ url:'https://www.ecu911.gob.ec/category/noticias/', host:'ecu911.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'defensa', name:'Ministerio de Defensa', url:'https://www.defensa.gob.ec/noticias/feed/', alt:['https://www.defensa.gob.ec/feed/'], bing:'defensa.gob.ec', html:{ url:'https://www.defensa.gob.ec/noticias/', host:'defensa.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'salud_msp', name:'Ministerio de Salud Pública', url:'https://www.salud.gob.ec/noticias/feed/', alt:['https://www.salud.gob.ec/feed/'], bing:'salud.gob.ec', html:{ url:'https://www.salud.gob.ec/noticias/', host:'salud.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'iess', name:'IESS', url:'https://www.iess.gob.ec/feed/', alt:['https://www.iess.gob.ec/?feed=rss2'], bing:'iess.gob.ec', html:{ url:'https://www.iess.gob.ec/', host:'iess.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
// ── Feeds de politepaul (cuentas de redes de medios y periodistas). `comparte`: las notas se guardan con el medio original ──
{ id:'igepn_x', name:'IG-EPN (cuenta de X)', url:'https://politepaul.com/fd/Nf7rnxlIeE1u.xml', alt:[], verifica:/ig-?epn|igecuador|instituto geof[ií]sico/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: cuenta de X sin sitio propio; politepaul.com devuelve 404 (IG-EPN ya se lee por su web y por los sismos de USGS/EMSC/GEOFON). Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.', soloAlertas:true },
{ id:'andersonboscan', name:'Anderson Boscán', url:'https://politepaul.com/fd/Pym9AQN1EOqv.xml', alt:[], verifica:/anderson\s*-?\s*bosc[aá]n|andersonboscan/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: cuenta de periodista sin sitio web propio; politepaul.com devuelve 404. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'ecuavisa_x', name:'Ecuavisa (feed adicional)', comparte:'ecuavisa', url:'https://politepaul.com/fd/MCaSdyjSkxh8.xml', alt:[], verifica:/ecuavisa/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Ecuavisa): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'teleamazonas_x', name:'Teleamazonas (feed adicional)', comparte:'teleamazonas', url:'https://politepaul.com/fd/GwBmAqKhRy1Z.xml', alt:[], verifica:/tele\s*amazonas/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Teleamazonas): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'ecuadorinmediato', name:'Ecuador Inmediato', url:'https://www.ecuadorinmediato.com/feed/', alt:['https://ecuadorinmediato.com/feed/','https://www.ecuadorinmediato.com/?feed=rss2','https://politepaul.com/fd/siOjozbuhXDl.xml'], bing:'ecuadorinmediato.com', html:{ url:'https://www.ecuadorinmediato.com/', host:'ecuadorinmediato.com' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'lahistoria', name:'La Historia', url:'https://politepaul.com/fd/ZnLwyWxtCWPj.xml', alt:[], verifica:/la\s*-?\s*historia|lahistoria/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: medio que se leía solo por su cuenta de X; politepaul.com devuelve 404 y no hay sitio verificado. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
// Fuentes que antes dependían SOLO de politepaul.com (todos sus feeds devuelven 404): ahora se leen por el RSS propio del medio,
// con respaldo de Bing News y lectura de portada. El feed de politepaul queda como último alterno por si el servicio vuelve.
// Los dominios no se han podido verificar desde aquí: el diagnóstico del panel (Exportar diagnóstico) dirá cuáles responden.
{ id:'laposta', name:'La Posta', url:'https://www.laposta.ec/feed/', alt:['https://laposta.ec/feed/','https://www.laposta.ec/?feed=rss2','https://politepaul.com/fd/nvGeo8S8uAUr.xml'], bing:'laposta.ec', html:{ url:'https://www.laposta.ec/', host:'laposta.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'eldato', name:'El Dato', url:'https://politepaul.com/fd/aHiq4EZnJSOO.xml', alt:[], verifica:/el\s*-?\s*dato|eldato/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: medio que se leía solo por su cuenta de X; politepaul.com devuelve 404 y no hay sitio verificado. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'expreso_x', name:'Diario Expreso (feed adicional)', comparte:'expreso', url:'https://politepaul.com/fd/SFjYYrM2B1s8.xml', alt:[], verifica:/expreso/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Expreso): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
// ── Más feeds de politepaul (organismos del Estado). `comparte`: se guardan con el nombre de la fuente que ya existía ──
{ id:'inamhi_x', name:'INAMHI (feed adicional)', comparte:'inamhi', url:'https://politepaul.com/fd/nZRPtDI93ekM.xml', alt:[], verifica:/inamhi/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (INAMHI): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'iess_x', name:'IESS (feed adicional)', comparte:'iess', url:'https://politepaul.com/fd/Cj4ByjqApdfz.xml', alt:[], verifica:/(^|[^a-z])iess([^a-z]|$)/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (IESS): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'salud_msp_x', name:'MSP (feed adicional)', comparte:'salud_msp', url:'https://politepaul.com/fd/XarIMFm3Ijhf.xml', alt:[], verifica:/(^|[^a-z])msp([^a-z]|$)|ministerio de salud|salud\.gob/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Ministerio de Salud Pública): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'policia_nacional', name:'Policía Nacional del Ecuador', url:'https://www.policia.gob.ec/feed/', alt:['https://policia.gob.ec/feed/','https://www.policia.gob.ec/?feed=rss2','https://politepaul.com/fd/6X5hq6h3EPzO.xml'], bing:'policia.gob.ec', html:{ url:'https://www.policia.gob.ec/', host:'policia.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'defensa_x', name:'Ministerio de Defensa (feed adicional)', comparte:'defensa', url:'https://politepaul.com/fd/UOCHQK8Up4As.xml', alt:[], verifica:/defensa/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Ministerio de Defensa): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'biess', name:'BIESS', url:'https://www.biess.fin.ec/feed/', alt:['https://biess.fin.ec/feed/','https://www.biess.fin.ec/?feed=rss2','https://politepaul.com/fd/9AWjQGK3o5sL.xml'], bing:'biess.fin.ec', html:{ url:'https://www.biess.fin.ec/', host:'biess.fin.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'ant', name:'Agencia Nacional de Tránsito (ANT)', url:'https://www.ant.gob.ec/feed/', alt:['https://ant.gob.ec/feed/','https://www.ant.gob.ec/?feed=rss2','https://politepaul.com/fd/0CF39k8nDJmh.xml'], bing:'ant.gob.ec', html:{ url:'https://www.ant.gob.ec/', host:'ant.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true },
// Presidencia: solo se tiene el perfil de X (no es un feed RSS). Queda como portal de consulta directa hasta tener un feed.
{ id:'presidencia', name:'Presidencia del Ecuador (X)', url:'https://x.com/Presidencia_Ec', alt:[], ciudad_base:null, tipo:'rss', activo:true, referencia:true },
// ── Más cuentas de X vía politepaul (se limpian en tuits.js). Riesgos Ec es la cuenta de la SNGR: se guarda como Gestión de Riesgos ──
{ id:'emergencias_ec', name:'Emergencias Ec', url:'https://politepaul.com/fd/9b19tI6YYR3H.xml', alt:[], verifica:/emergencias[\s_-]*ec/i, excluir:/potencia tu marca|anunciamos tu negocio|publicidad efectiva/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: cuenta de X sin sitio propio; politepaul.com devuelve 404 (las emergencias oficiales llegan por ECU 911, SGR, IG-EPN e INAMHI). Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'ecuadoraldia365', name:'Ecuador Al Día 365', url:'https://politepaul.com/fd/4trctBhBNaUw.xml', alt:[], verifica:/ecuador[\s_-]*al[\s_-]*d[ií]a/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: cuenta de X sin sitio propio; politepaul.com devuelve 404. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'riesgos_ec', name:'Riesgos Ec (feed adicional)', comparte:'gestion_riesgos', url:'https://politepaul.com/fd/4hBIutQr9vh8.xml', alt:[], verifica:/riesgos[\s_-]*ec/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Duplicado de la fuente principal (Secretaría de Gestión de Riesgos): el feed de politepaul.com devuelve 404 y el medio ya se lee por su RSS propio. Para reactivarla, pega un feed nuevo en url y quita pausada.' },
{ id:'notivirales', name:'NotiVirales', url:'https://politepaul.com/fd/ETjfs0soR1Fq.xml', alt:[], verifica:/noti[\s_-]*virales/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: medio que se leía solo por su cuenta de X; politepaul.com devuelve 404 y no hay sitio verificado. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'ecuadorinformado', name:'Ecuador Informado', url:'https://politepaul.com/fd/KP3aGgeXZCBh.xml', alt:[], verifica:/ecuador[\s_-]*informado|ecuainformado/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: medio que se leía solo por su cuenta de X; politepaul.com devuelve 404 y no hay sitio verificado. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
{ id:'marcadorec', name:'Marcador EC', url:'https://politepaul.com/fd/NIzGyyijrtXo.xml', alt:[], verifica:/marcador[\s_-]*ec/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'Pausada: medio que se leía solo por su cuenta de X; politepaul.com devuelve 404 y no hay sitio verificado. Para reactivarla, pega un feed nuevo (rss.app u otro) en url, quita pausada y pon activo:true.' },
// ── NACIONALES ──────────────────────────────────────────────────────────────
{ id:'eluniverso',   name:'El Universo',    url:'https://www.eluniverso.com/arc/outboundfeeds/rss/?outputType=xml', alt:[], bing:'eluniverso.com',   ciudad_base:null,        tipo:'rss', activo:true },
{ id:'elcomercio',   name:'El Comercio',    url:'https://www.elcomercio.com/feed/',      alt:[], bing:'elcomercio.com',   ciudad_base:'quito',     tipo:'rss', activo:true },
{ id:'primicias',    name:'Primicias',      url:'https://www.primicias.ec/feed/',        alt:['https://www.primicias.ec/arc/outboundfeeds/rss/?outputType=xml'], bing:'primicias.ec', ciudad_base:null, tipo:'rss', activo:true },
{ id:'lahora',       name:'La Hora',        url:'https://www.lahora.com.ec/feed/',       alt:['https://www.lahora.com.ec/?feed=rss2'], bing:'lahora.com.ec', html:{ url:'https://www.lahora.com.ec/', host:'lahora.com.ec' },    ciudad_base:null,        tipo:'rss', activo:true },
{ id:'expreso',      name:'Expreso',         url:'https://www.expreso.ec/rss.xml',        alt:['https://www.expreso.ec/arc/outboundfeeds/rss/?outputType=xml','https://www.expreso.ec/feed/'], bing:'expreso.ec', html:{ url:'https://www.expreso.ec/ultimas-noticias-expreso/', host:'expreso.ec', patron:'-\\d{5,7}\\.html$' }, ciudad_base:'guayaquil', tipo:'rss', activo:true },
{ id:'extra',        name:'Diario Extra',   url:'https://www.extra.ec/feed/',            alt:['https://www.extra.ec/arc/outboundfeeds/rss/?outputType=xml'], bing:'extra.ec', html:{ url:'https://www.extra.ec/', host:'extra.ec', patron:'-\\d{5,7}\\.html$' }, ciudad_base:'guayaquil', tipo:'rss', activo:true },
{ id:'metroec',      name:'Metro Ecuador',  url:'https://www.metroecuador.com.ec/feed/', alt:['https://www.metroecuador.com.ec/rss.xml'], bing:'metroecuador.com.ec', ciudad_base:null, tipo:'rss', activo:true },
{ id:'ecuavisa',     name:'Ecuavisa',       url:'https://www.ecuavisa.com/rss.xml',      alt:['https://www.ecuavisa.com/arc/outboundfeeds/rss/?outputType=xml','https://www.ecuavisa.com/feed/'], bing:'ecuavisa.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
{ id:'tc',           name:'TC Televisión',  url:'https://www.tctelevision.com/feed',     alt:[], bing:'tctelevision.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
{ id:'teleamazonas', name:'Teleamazonas',   url:'https://www.teleamazonas.com/feed/',    alt:['https://www.teleamazonas.com/arc/outboundfeeds/rss/?outputType=xml','https://www.teleamazonas.com/rss.xml'], bing:'teleamazonas.com', ciudad_base:'quito', tipo:'rss', activo:true },
{ id:'eltelegrafo',  name:'El Telégrafo',   url:'https://www.eltelegrafo.com.ec/rss',    alt:['https://www.eltelegrafo.com.ec/arc/outboundfeeds/rss/?outputType=xml','https://www.eltelegrafo.com.ec/feed','https://www.eltelegrafo.com.ec/rss.xml'], bing:'eltelegrafo.com.ec', html:{ url:'https://www.eltelegrafo.com.ec/', host:'eltelegrafo.com.ec' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'vistazo',      name:'Vistazo',        url:'https://www.vistazo.com/feed',          alt:['https://www.vistazo.com/rss.xml'], bing:'vistazo.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
{ id:'larepublica',  name:'La República EC',url:'https://www.larepublica.ec/feed/',      alt:[], bing:'larepublica.ec',   ciudad_base:null,        tipo:'rss', activo:true },
{ id:'planv',        name:'Plan V',         url:'https://www.planv.com.ec/feed',         alt:[], bing:'planv.com.ec',     ciudad_base:null,        tipo:'rss', activo:true },
{ id:'gk',            name:'GK',             url:'https://gk.city/feed',                  alt:[], bing:'gk.city',          ciudad_base:null,        tipo:'rss', activo:true },
{ id:'codigovidrio',  name:'Código Vidrio',  url:'https://www.codigovidrio.com/feed',     alt:['https://www.codigovidrio.com/feed/','https://www.codigovidrio.com/?feed=rss2','https://codigovidrio.com/feed/'], bing:'codigovidrio.com', html:{ url:'https://www.codigovidrio.com/', host:'codigovidrio.com' }, ciudad_base:null,        tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
{ id:'ecuadorchequea', name:'Ecuador Chequea', url:'https://ecuadorchequea.com/feed/',   alt:[], bing:'ecuadorchequea.com', ciudad_base:null,      tipo:'rss', activo:true },
{ id:'ecuadortimes', name:'Ecuador Times',  url:'https://www.ecuadortimes.net/feed/',    alt:[], bing:'ecuadortimes.net',  ciudad_base:null,        tipo:'rss', activo:true },
{ id:'lanacion',     name:'La Nación',      url:'https://lanacion.com.ec/feed/',         alt:[], bing:'lanacion.com.ec',  ciudad_base:null,        tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
{ id:'elhoy',        name:'El Hoy',          url:'https://www.elhoy.com/feed/', alt:['https://elhoy.com/feed/','https://www.elhoy.com/?feed=rss2','https://www.elhoy.com/rss.xml'], bing:'elhoy.com', html:{ url:'https://www.elhoy.com/', host:'elhoy.com' }, ciudad_base:null, tipo:'rss', activo:true },
// ── REGIONALES ──────────────────────────────────────────────────────────────
{ id:'eldiario',     name:'El Diario (Manabí)', url:'https://www.eldiario.ec/feed/',     alt:['https://www.eldiario.ec/feed/','https://www.eldiario.ec/rss.xml'], excluirRuta:['/manta/','/portoviejo/'], bing:'eldiario.ec',      ciudad_base:'portoviejo', tipo:'rss', activo:true },
{ id:'notimanta',    name:'Noti Manta',     url:'https://noti-manta.com/feed/', alt:['https://www.noti-manta.com/feed/','https://noti-manta.com/?feed=rss2','https://noti-manta.com/rss'], bing:'noti-manta.com', html:{ url:'https://noti-manta.com/', host:'noti-manta.com' }, ciudad_base:'manta', tipo:'rss', activo:true },
{ id:'olamanta',     name:'OlaManta TV',    url:'https://olamanta.tv/feed/',    alt:['https://www.olamanta.tv/feed/','https://olamanta.tv/?feed=rss2','https://olamanta.tv/rss'],       bing:'olamanta.tv',    html:{ url:'https://olamanta.tv/',    host:'olamanta.tv' },    ciudad_base:'manta', tipo:'rss', activo:false },   // desactivada: el dominio olamanta.tv no responde (ENOTFOUND) (reactivar con activo:true)
{ id:'olamanta_fb',  name:'OlaManta TV (Facebook)', url:'https://rss.app/feeds/J94cASkIt8B6u8Hv.xml', alt:[], bing:'facebook.com', fb:true, verifica:/ola\s*-?\s*manta/i, ciudad_base:'manta', tipo:'rss', activo:false, pausada:'rss.app responde 402 (pago requerido): el plan de rss.app venció o superó su límite de feeds. Para reactivarla: renueva el plan o genera otro feed, y luego quita pausada y pon activo:true.' },
// La Marea es la edición de Manta de la empresa de El Diario (EDIASA); sus notas viven en eldiario.ec, sección /manta/
{ id:'lamarea',      name:'La Marea (Manta)', url:'https://www.eldiario.ec/categoria/manta/feed/', alt:['https://www.eldiario.ec/manta/feed/'], bing:'eldiario.ec', bingQ:'eldiario.ec/manta', ruta:'/manta/', html:{ url:'https://www.eldiario.ec/categoria/manta/', host:'eldiario.ec', patron:'^/manta/.+-\\d{8}/?$' }, ciudad_base:'manta', tipo:'rss', activo:true },
// ── Medios de Manabí ────────────────────────────────────────────────────────
{ id:'informatemanabi', name:'Infórmate Manabí', url:'https://informatemanabi.com/feed/', alt:['https://www.informatemanabi.com/feed/','https://informatemanabi.com/?feed=rss2'], bing:'informatemanabi.com', html:{ url:'https://informatemanabi.com/', host:'informatemanabi.com' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'informatemanabi_fb', name:'Infórmate Manabí (Facebook)', url:'https://rss.app/feeds/lXd0FHlZZWDQuCqB.xml', alt:[], bing:'facebook.com', fb:true, verifica:/inf[oó]rmate\s*-?\s*manab[ií]|informatemanabi|informatmanabi/i, ciudad_base:'manta', tipo:'rss', activo:false, pausada:'rss.app responde 402 (pago requerido): el plan de rss.app venció o superó su límite de feeds. Para reactivarla: renueva el plan o genera otro feed, y luego quita pausada y pon activo:true.' },
{ id:'informanta', name:'InforManta (Facebook)', url:'https://rss.app/feeds/Sv2kzLivq8Y271Q7.xml', alt:[], bing:'facebook.com', fb:true, verifica:/infor\s*-?\s*manta/i, ciudad_base:'manta', tipo:'rss', activo:false, pausada:'rss.app responde 402 (pago requerido): el plan de rss.app venció o superó su límite de feeds. Para reactivarla: renueva el plan o genera otro feed, y luego quita pausada y pon activo:true.' },
{ id:'laprimicia_manta', name:'La Primicia de Manta (Facebook)', url:'https://fetchrss.com/feed/1xfzoyFaEAWQ1xg024Foq23X.rss', alt:[], bing:'facebook.com', fb:true, verifica:/primicia\s*(de)?\s*manta/i, ciudad_base:'manta', tipo:'rss', activo:true },
{ id:'noticiasmanta_fb', name:'Noticias Manta (Facebook)', url:'https://rss.app/feeds/Qimtkn3KgNuMEEgb.xml', alt:[], bing:'facebook.com', fb:true, verifica:/noticias\s*-?\s*manta/i, ciudad_base:'manta', tipo:'rss', activo:false, pausada:'rss.app responde 402 (pago requerido): el plan de rss.app venció o superó su límite de feeds. Para reactivarla: renueva el plan o genera otro feed, y luego quita pausada y pon activo:true.' },
{ id:'poderinformativo_fb', name:'Poder Informativo (Facebook)', url:'https://rss.app/feeds/VoPa3ratOfUj9d0Y.xml', alt:[], bing:'facebook.com', fb:true, verifica:/poder\s*-?\s*informativo/i, ciudad_base:null, tipo:'rss', activo:false, pausada:'rss.app responde 402 (pago requerido): el plan de rss.app venció o superó su límite de feeds. Para reactivarla: renueva el plan o genera otro feed, y luego quita pausada y pon activo:true.' },
{ id:'manavision',      name:'Manavisión',       url:'https://www.manavision.ec/feed/',  alt:['https://manavision.ec/feed/','https://www.manavision.ec/?feed=rss2','https://www.manavision.ec/rss'], bing:'manavision.ec', html:{ url:'https://www.manavision.ec/', host:'manavision.ec' }, ciudad_base:null, tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
{ id:'manabinoticias',  name:'Manabí Noticias',  url:'https://manabinoticias.com/feed/', alt:['https://www.manabinoticias.com/feed/','https://manabinoticias.com/?feed=rss2'], bing:'manabinoticias.com', html:{ url:'https://manabinoticias.com/', host:'manabinoticias.com' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'eldiarioportoviejo', name:'El Diario (Portoviejo)', url:'https://www.eldiario.ec/categoria/portoviejo/feed/', alt:['https://www.eldiario.ec/portoviejo/feed/'], bing:'eldiario.ec', bingQ:'eldiario.ec/portoviejo', ruta:'/portoviejo/',  html:{ url:'https://www.eldiario.ec/categoria/portoviejo/', host:'eldiario.ec', patron:'^/portoviejo/.+-\\d{8}/?$' }, ciudad_base:'portoviejo', tipo:'rss', activo:true },
{ id:'elmercuriomanta', name:'El Mercurio (Manta)', url:'https://elmercuriomanta.ec/feed/', alt:['https://www.elmercuriomanta.ec/feed/','https://elmercuriomanta.ec/?feed=rss2'], bing:'elmercuriomanta.ec', html:{ url:'https://elmercuriomanta.ec/', host:'elmercuriomanta.ec' }, ciudad_base:'manta', tipo:'rss', activo:true },
// El sitio público redirige/atiende en /site/ ; la raíz y /feed/ responden 404.
{ id:'alcaldiamanta',   name:'Alcaldía de Manta', url:'https://manta.gob.ec/noticias/feed/', alt:['https://manta.gob.ec/feed/','https://www.manta.gob.ec/noticias/feed/','https://manta.gob.ec/?feed=rss2'], bing:'manta.gob.ec', html:{ url:'https://manta.gob.ec/noticias/', host:'manta.gob.ec' }, ciudad_base:'manta', tipo:'rss', activo:true },
{ id:'revistamanabi',   name:'Revista de Manabí', url:'https://revistademanabi.com/feed/', alt:['https://www.revistademanabi.com/feed/','https://revistademanabi.com/?feed=rss2'],  bing:'revistademanabi.com', html:{ url:'https://revistademanabi.com/', host:'revistademanabi.com' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'elnorte',      name:'El Norte',       url:'https://elnorte.ec/feed/',              alt:['https://www.elnorte.ec/feed/'], bing:'elnorte.ec', ciudad_base:'ibarra', tipo:'rss', activo:true },
// ── Medios agregados (Cuenca, Ambato, Machala y El País sobre Ecuador) ─────────
{ id:'elnuevotiempo', name:'El Nuevo Tiempo', url:'https://elnuevotiempo.com/feed/', alt:['https://elnuevotiempo.com/?feed=rss2','https://www.elnuevotiempo.com/feed/'], bing:'elnuevotiempo.com', html:{ url:'https://elnuevotiempo.com/', host:'elnuevotiempo.com' }, ciudad_base:'cuenca', tipo:'rss', activo:true },
{ id:'elheraldo',     name:'El Heraldo',      url:'https://www.elheraldo.com.ec/feed/', alt:['https://elheraldo.com.ec/feed/','https://www.elheraldo.com.ec/?feed=rss2'], bing:'elheraldo.com.ec', html:{ url:'https://www.elheraldo.com.ec/', host:'elheraldo.com.ec' }, ciudad_base:'ambato', tipo:'rss', activo:true },
{ id:'diariocorreo',  name:'Diario Correo',   url:'https://www.diariocorreo.com.ec/feed/', alt:['https://diariocorreo.com.ec/feed/','https://www.diariocorreo.com.ec/?feed=rss2'], bing:'diariocorreo.com.ec', html:{ url:'https://www.diariocorreo.com.ec/', host:'diariocorreo.com.ec' }, ciudad_base:'machala', tipo:'rss', activo:true },
// El País (España): solo su sección/etiqueta sobre Ecuador. Medio extranjero, pero las notas son del país.
{ id:'elpais',        name:'El País (Ecuador)', url:'https://elpais.com/rss/tags/ecuador.xml', alt:['https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/tag/ecuador/a'], bing:'elpais.com', bingQ:'elpais.com ecuador', html:{ url:'https://elpais.com/noticias/ecuador/', host:'elpais.com', patron:'\\.html$' }, ciudad_base:null, tipo:'rss', activo:true },
{ id:'elmercurio',   name:'El Mercurio',    url:'https://elmercurio.com.ec/feed/',       alt:[], bing:'elmercurio.com.ec', ciudad_base:'cuenca',   tipo:'rss', activo:true },
{ id:'cronica',      name:'Crónica',        url:'https://cronica.com.ec/feed/',          alt:[], bing:'cronica.com.ec',   ciudad_base:null,        tipo:'rss', activo:true },
{ id:'lagaceta',     name:'La Gaceta',      url:'https://lagaceta.com.ec/feed/',         alt:[], bing:'lagaceta.com.ec',  ciudad_base:null,         tipo:'rss', activo:true },
{ id:'ppelverdadero',name:'PP El Verdadero',url:'https://www.ppelverdadero.com.ec/feeds/posts/default', alt:[], bing:'ppelverdadero.com.ec', ciudad_base:null, tipo:'rss', activo:true },
];
// ─── KEYWORDS DE CIUDADES (más completo) ────────────────────────────────────
const CITY_KEYWORDS = {
quito: [
'quito', 'pichincha', 'el panecillo', 'guamaní', 'calderón', 'tumbaco',
'cumbayá', 'sangolquí', 'quitumbe', 'la carolina', 'solanda', 'cotocollao',
'conocoto', 'carapungo', 'norte de quito', 'sur de quito', 'centro histórico quito',
'mitad del mundo', 'pomasqui', 'nayón', 'zámbiza', 'llano chico',
'asamblea nacional', 'carondelet', 'municipio de quito',
],
guayaquil: [
'guayaquil', 'guayas', 'samborondón', 'daule', 'milagro', 'durán',
'urdesa', 'alborada', 'kennedy', 'mapasingue', 'sauces', 'bastión popular',
'monte sinaí', 'isla trinitaria', 'fertisa', 'el morro', 'playas',
'suburbio', 'cdla kennedy', 'puerto santa ana', 'malecón guayaquil',
'municipio de guayaquil', 'alcaldía guayaquil', 'prefectura guayas',
'noboa guayaquil', 'puerto marítimo guayaquil',
],
manta: [
'manta', 'tarqui', 'barbasquillo', 'los esteros', 'manta centro',
'el murciélago', 'jocay', 'circunvalación manta', 'urbirrios',
'jaramijó', 'montecristi', 'municipio de manta', 'alcaldía manta',
'puerto de manta', 'aeropuerto manta', 'epam', 'concejo manta',
],
portoviejo: [
'portoviejo', 'manabí', 'chone', 'bahía de caráquez', 'jipijapa',
'el carmen manabí', 'pedernales', 'rocafuerte', 'calceta', 'tosagua',
'sucre manabí', 'pajan', 'bolívar manabí', 'flavio alfaro',
'municipio portoviejo', 'gobernación manabí', 'prefectura manabí',
'avenida manabí', 'universidad técnica manabí',
],
cuenca: [
'cuenca', 'azuay', 'el cajas', 'yanuncay', 'totoracocha', 'gualaceo',
'chordeleg', 'paute', 'girón', 'municipio de cuenca', 'alcaldía cuenca',
'universidad de cuenca', 'feria de cuenca',
],
ambato: [
'ambato', 'tungurahua', 'baños', 'patate', 'mocha', 'cevallos',
'tisaleo', 'quero', 'pillaro', 'municipio ambato', 'mercado ambato',
],
loja: [
'loja', 'vilcabamba', 'catamayo', 'zamora', 'macará', 'cariamanga',
'saraguro', 'municipio loja', 'universidad nacional loja',
],
esmeraldas: [
'esmeraldas', 'atacames', 'sua', 'muisne', 'quinindé', 'eloy alfaro esmeraldas',
'san lorenzo', 'la tola', 'borbón', 'municipio esmeraldas',
],
'santo domingo': [
'santo domingo', 'tsáchilas', 'tsachilas', 'la concordia',
'municipio santo domingo', 'universidad uniandes',
],
machala: [
'machala', 'el oro', 'huaquillas', 'pasaje', 'zaruma', 'piñas',
'arenillas', 'santa rosa de el oro', 'municipio machala', 'prefectura el oro',
],
ibarra: [
'ibarra', 'imbabura', 'otavalo', 'cotacachi', 'atuntaqui', 'pimampiro',
'municipio ibarra',
],
riobamba: [
'riobamba', 'chimborazo', 'alausí', 'colta', 'chambo', 'guano chimborazo',
'municipio riobamba',
],
nacional: [],
};
// ─── KEYWORDS DE CATEGORÍAS ─────────────────────────────────────────────────
const CAT_KEYWORDS = {
seguridad: [
'policía', 'detenido', 'detenidos', 'robo', 'crimen', 'sicario',  'asesinato',
'asesinado', 'explosivo', 'secuestro', 'banda', 'narco', 'narcotráfico',
'herido', 'muerto', 'fallecido', 'disparo', 'balacera', 'extorsión',
'violencia', 'preso', 'capturado', 'operativo', 'delito', 'homicidio',
'femicidio', 'alerta', 'emergencia', 'terrorismo', 'ffaa', 'detonación',
'bomba', 'sicariato', 'ajuste de cuentas', 'cuerpo hallado',  'desmembramiento',
'acribillado', 'rafagas', 'panfleto', 'crimen organizado',
],
politica: [
'gobierno', 'presidente', 'asamblea', 'ministerio', 'decreto', 'ley',
'elecciones', 'partido', 'alcalde', 'prefecto', 'municipio', 'noboa',
'candidato', 'votación', 'política', 'congreso', 'constitución', 'reforma',
'gabinete', 'ministro', 'consulta popular', 'referéndum', 'cne',
'corte constitucional', 'concejo municipal', 'sesión', 'ordenanza',
],
economia: [
'economía', 'precio', 'inflación', 'dólar', 'petróleo', 'exportación',
'importación', 'empresa', 'banco', 'inversión', 'presupuesto', 'deuda',
'impuesto', 'sueldo', 'salario', 'mercado', 'comercio', 'petroecuador',
'industria', 'producción', 'finanzas', 'pib', 'empleo', 'desempleo',
'bce', 'banco central', 'fmi', 'gasolina', 'combustible', 'tarifa',
'pasaje', 'subsidio', 'bono', 'canasta básica',
],
transito: [
'tránsito', 'tráfico', 'accidente', 'vial', 'carretera', 'vía',
'autopista', 'bloqueo', 'cierre vial', 'desvío', 'congestionamiento',
'atm', 'bus', 'choque', 'volcamiento', 'colapso vial', 'siniestro vial',
'peatón atropellado', 'transporte público', 'deslizamiento vial',
'control de tránsito', 'portovial', 'agente de tránsito',
],
salud: [
'salud', 'hospital', 'médico', 'vacuna', 'enfermedad', 'dengue', 'covid',
'virus', 'iess', 'ministerio de salud', 'epidemia', 'pandemia', 'paciente',
'medicamento', 'clínica', 'brote', 'contagio', 'msp', 'gripe', 'zika',
'leptospirosis', 'emergencia sanitaria', 'oleaje', 'aguaje',
],
deportes: [
'fútbol', 'liga', 'barcelona sc', 'emelec', 'deportivo quito', 'aucas',
'independiente', 'partido', 'gol',  'campeonato', 'deportes', 'selección',
'mundial', 'la tri', 'ldu', 'liga de quito', 'delfín', 'orense',
'olmedo', 'técnico universitario', 'macará', 'deportivo cuenca',
'atletismo', 'natación', 'ciclismo', 'boxeo', 'copa',
],
tecnologia: [
'tecnología', 'internet', 'aplicación', 'app', 'startup', 'digital',
'inteligencia artificial', 'ia', 'ciberseguridad',  'hackeo', 'innovación',
'software', 'red 5g', 'telecomunicaciones',
],
farandula: [
'farándula', 'farandula', 'famoso', 'celebridad', 'chisme', 'escándalo',
'escandalo', 'novela',  'serie', 'película', 'pelicula', 'actor', 'actriz',
'cantante', 'artista', 'show', 'espectáculo', 'espectaculo', 'romance',
'boda', 'divorcio', 'embarazo', 'bebé', 'bebe', 'red carpet', 'alfombra roja',
'reality', 'telenovela', 'pareja', 'ruptura', 'instagram', 'influencer',
'shakira', 'taylor swift', 'bad bunny', 'karol g', 'maluma',
],
};
// Fuentes que solo alimentan la pestaña Emergencias (no aparecen en el listado general de noticias)
// v4.5: vías gratuitas para X/Facebook declaradas en backend/fuentes_sociales.json (ver puentes.js)
const SOCIALES = require('./puentes').aplicarSociales(FEEDS);
if (SOCIALES.aplicadas.length || SOCIALES.ignoradas.length) console.log('🔗 Fuentes sociales:', JSON.stringify(SOCIALES));
const SOLO_ALERTAS = FEEDS.filter(f => f.soloAlertas).map(f => f.id);
module.exports = { SOCIALES, FEEDS, CITY_KEYWORDS, CAT_KEYWORDS, SOLO_ALERTAS };
