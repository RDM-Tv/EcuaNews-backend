// Actualización automática de indicadores económicos.
// Solo persiste valores cuando la fuente y el patrón esperado se verifican.
// Los indicadores sin extracción oficial fiable permanecen intactos (nunca se inventan).
const axios = require('axios');

const FUENTES = {
  riesgo_pais: 'https://contenido.bce.fin.ec/estadisticas-de-publicaciones-generales/',
  inflacion: 'https://www.ecuadorencifras.gob.ec/indice-de-precios-al-consumidor-ipc/',
  canasta_basica: 'https://www.ecuadorencifras.gob.ec/canasta-familiar-basica-de-consumo-cfbc/',
  sbu: 'https://www.trabajo.gob.ec/despues-de-casi-una-decada-hay-consenso-gobierno-empleadores-y-trabajadores-acuerdan-fijar-el-salario-basico-unificado-de-2026-en-usd-482-no-hay-imposicion-hay-union/',
  sbu2027: 'https://www.trabajo.gob.ec/el-gobierno-de-daniel-noboa-acoge-el-pedido-de-los-trabajadores-el-salario-basico-subira-a-usd-500/',
  wti: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO',
  combustibles: 'https://precios.ec/gasolina/',
};
const UA = 'Mozilla/5.0 (compatible; EcuaNewsBot/1.0; +https://rdm-tv.github.io/EcuaNews/)';
async function pagina(url) {
  const r = await axios.get(url, { timeout: 18000, maxRedirects: 5, responseType: 'text', transformResponse: [x => x],
    headers: { 'User-Agent': UA, 'Accept-Language': 'es-EC,es;q=0.9' } });
  return String(r.data || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&aacute;/g,'á').replace(/&eacute;/g,'é')
    .replace(/&iacute;/g,'í').replace(/&oacute;/g,'ó').replace(/&uacute;/g,'ú').replace(/&ntilde;/g,'ñ').replace(/\s+/g, ' ').trim();
}
const num = s => {
  const v = String(s).trim();
  if (v.includes(',') && v.includes('.')) return String(Number(v.replace(/\\./g, '').replace(',', '.')));
  if (v.includes(',')) return String(Number(v.replace(',', '.')));
  return String(Number(v));
};
function fechaEcuador() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function extraerRiesgo(texto) {
  const m = /Riesgo\s+Pa[ií]s[\s\S]{0,1100}?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,2}|[0-9]{2,5}(?:,[0-9]{1,2})?)[\s\S]{0,180}?(\d{1,2}\s+[A-Za-zÁÉÍÓÚáéíóú]+\s+20\d{2})/i.exec(texto);
  return m ? { valor: num(m[1]), fecha: m[2] } : null;
}
function extraerInflacion(texto) {
  const m = /Variaci[oó]n\s+anual[\s\S]{0,180}?(-?\d{1,2}[,.]\d{1,2})\s*%?/i.exec(texto);
  return m ? num(m[1]) : null;
}
function extraerCanasta(texto) {
  const m = /Costo mensual nacional[\s\S]{0,160}?(?:USD|\$)?\s*([0-9]{3,4}[,.][0-9]{2})/i.exec(texto)
    || /Canasta Familiar B[aá]sica(?: de Consumo)?[\s\S]{0,500}?(?:USD|\$)\s*([0-9]{3,4}[,.][0-9]{2})/i.exec(texto);
  return m ? num(m[1]) : null;
}
function extraerCombustible(texto, nombre) {
  const re = new RegExp(nombre + '[\\s\\S]{0,180}?\\$\\s*([0-9]{1,2}[,.][0-9]{2,3})', 'i');
  const m = re.exec(texto);
  return m ? num(m[1]) : null;
}

function extraerSbu(texto) {
  const m = /Salario B[aá]sico Unificado[\s\S]{0,900}?USD\s*482(?:[,.]00)?/i.exec(texto);
  return m ? '482.00' : null;
}
function extraerSbu2027(texto) {
  return /Salario B[aá]sico Unificado[\s\S]{0,500}?USD\s*500(?:[,.]00)?/i.test(texto) ? '500.00' : null;
}
function extraerWti(csv) {
  const filas = String(csv || '').split(/\r?\n/).map(x => x.trim());
  for (let i = filas.length - 1; i >= 0; i--) {
    const m = /^(20\d{2}-\d{2}-\d{2}),((?:\d+\.?\d*)|(?:\.\d+))$/.exec(filas[i]);
    if (!m) continue; // FRED usa "." para días sin cotización.
    const valor = Number(m[2]);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    return { valor: valor.toFixed(2), fecha: m[1] };
  }
  return null;
}

async function actualizarIndicadores() {
  const { supabase, usaServicio } = require('./db');
  if (!usaServicio) return { ok: false, omitido: true, motivo: 'Se requiere SUPABASE_SERVICE_KEY service_role para la actualización automática.' };
  const resultados = [];
  const tareas = [
    ['riesgo_pais', FUENTES.riesgo_pais, extraerRiesgo, 'puntos', 'BCE · Riesgo país · diaria'],
    ['inflacion', FUENTES.inflacion, extraerInflacion, '%', 'INEC · IPC · variación anual · mensual'],
    ['canasta_basica', FUENTES.canasta_basica, extraerCanasta, 'USD', 'INEC · Canasta Familiar Básica de Consumo · mensual'],
    ['sbu', FUENTES.sbu, extraerSbu, 'USD', 'Ministerio del Trabajo · SBU vigente · anual'],
    ['petroleo_wti', FUENTES.wti, extraerWti, 'USD/barril', 'FRED · WTI Cushing · diaria'],
  ];
  for (const [clave, url, extraer, unidad, fuente] of tareas) {
    try {
      const raw = clave === 'petroleo_wti' ? String((await axios.get(url, { timeout: 18000, responseType: 'text' })).data || '') : await pagina(url);
      let texto = raw;
      let dato = extraer(texto);
      if (clave === 'sbu' && fechaEcuador() >= '2027-01-01') {
        const texto2027 = await pagina(FUENTES.sbu2027);
        const nuevo = extraerSbu2027(texto2027);
        if (nuevo) { dato = nuevo; texto = texto2027; } else { dato = null; } // no volver a publicar el SBU 2026 si aún no se verifica el nuevo acuerdo
      }
      const valor = dato && typeof dato === 'object' ? dato.valor : dato;
      if (valor == null || !Number.isFinite(Number(valor))) { resultados.push({ clave, ok: false, motivo: 'No se encontró un valor verificable; se conserva el anterior.' }); continue; }
      const periodo = dato && typeof dato === 'object' && dato.fecha ? ` · Dato publicado: ${dato.fecha}` : '';
      const nota = `${fuente}${periodo} · Verificado: ${new Date().toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })} · ${url}`;
      const { error } = await supabase.from('indicadores').update({ valor: String(valor), unidad, nota, actualizado_en: new Date().toISOString() }).eq('clave', clave);
      if (error) throw error;
      resultados.push({ clave, ok: true, valor: String(valor) });
    } catch (e) { resultados.push({ clave, ok: false, motivo: String(e.message || e).slice(0, 180) }); }
  }
  // Precios de venta al público: consulta diaria, vigencia normalmente mensual.
  // Precios.ec publica cifras atribuidas a ARCH; se identifica expresamente como fuente secundaria.
  try {
    const combustibles = await pagina(FUENTES.combustibles);
    const precios = [
      ['gasolina_extra', extraerCombustible(combustibles, 'Gasolina Extra'), 'USD/galón', 'Precios.ec · precio público atribuido a ARCH · vigencia mensual'],
      ['gasolina_ecopais', extraerCombustible(combustibles, 'Gasolina Ecopaís'), 'USD/galón', 'Precios.ec · precio público atribuido a ARCH · vigencia mensual'],
      ['diesel', extraerCombustible(combustibles, 'Diésel Premium'), 'USD/galón', 'Precios.ec · precio público atribuido a ARCH · vigencia mensual'],
      ['gasolina_super', extraerCombustible(combustibles, 'Gasolina Súper'), 'USD/galón', 'Precios.ec · referencial liberalizado; varía por estación'],
    ];
    for (const [clave, valor, unidad, fuente] of precios) {
      if (valor == null || !Number.isFinite(Number(valor))) {
        resultados.push({ clave, ok: false, motivo: 'No se pudo validar el precio vigente; se conserva el anterior.' });
        continue;
      }
      const nota = `${fuente} · Consultado: ${fechaEcuador()} · ${FUENTES.combustibles}`;
      const { error } = await supabase.from('indicadores').update({ valor: String(valor), unidad, nota, actualizado_en: new Date().toISOString() }).eq('clave', clave);
      if (error) throw error;
      resultados.push({ clave, ok: true, valor: String(valor) });
    }
  } catch (e) {
    for (const clave of ['gasolina_extra','gasolina_ecopais','gasolina_super','diesel'])
      resultados.push({ clave, ok: false, motivo: `Fuente de precios no disponible: ${String(e.message || e).slice(0,120)}` });
  }
  const ok = resultados.filter(x => x.ok).length;
  console.log(`📈 Indicadores automáticos: ${ok} actualizados / ${resultados.length} revisados`);
  return { ok: true, actualizados: ok, resultados };
}
module.exports = { actualizarIndicadores, extraerRiesgo, extraerInflacion, extraerCanasta, extraerCombustible, extraerSbu, extraerSbu2027, extraerWti, fechaEcuador };
```[cite: 4]

---

### `src/feeds.config.js`

```js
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
  { id:'igepn', name:'Instituto Geofísico - IG-EPN', url:'https://www2.igepn.edu.ec/content/39-noticias?start=0&type=rss', alt:['https://www.igepn.edu.ec/content/39-noticias?start=0&type=rss','https://www2.igepn.edu.ec/servicios/noticias?start=0&type=atom'], bing:'igepn.edu.ec', bingQ:'igepn.edu.ec/servicios/noticias', html:{ url:'https://www2.igepn.edu.ec/servicios/noticias', host:'www2.igepn.edu.ec' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'igepn_sismos', name:'IG-EPN - Noticias de sismos', url:'https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=rss', alt:['https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=atom','https://www.igepn.edu.ec/servicios/noticias/content/40-sismos?start=0&type=rss'], bing:'igepn.edu.ec', bingQ:'igepn.edu.ec/servicios/noticias sismos', html:{ url:'https://www2.igepn.edu.ec/servicios/noticias/content/40-sismos', host:'www2.igepn.edu.ec' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'igepn_mapa_sismos', name:'IG-EPN - Mapa de últimos sismos', url:'https://www.igepn.edu.ec/mapa-ultimos-sismos', alt:[], bing:'igepn.edu.ec', html:{ url:'https://www.igepn.edu.ec/mapa-ultimos-sismos', host:'igepn.edu.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'gestion_riesgos', name:'Secretaría de Gestión de Riesgos', url:'https://www.gestionderiesgos.gob.ec/', alt:[], bing:'gestionderiesgos.gob.ec', html:{ url:'https://www.gestionderiesgos.gob.ec/', host:'gestionderiesgos.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'alertas_ecuador', name:'Alertas Ecuador', url:'https://alertasecuador.gob.ec/', alt:[], bing:'alertasecuador.gob.ec', html:{ url:'https://alertasecuador.gob.ec/', host:'alertasecuador.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'alertas_sgr', name:'SGR - Niveles de alertas vigentes', url:'https://www.gestionderiesgos.gob.ec/niveles-de-alertas-y-declaratorias-vigentes-establecidas-por-la-sgr/', alt:[], bing:'gestionderiesgos.gob.ec', html:{ url:'https://www.gestionderiesgos.gob.ec/niveles-de-alertas-y-declaratorias-vigentes-establecidas-por-la-sgr/', host:'gestionderiesgos.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'inamhi', name:'INAMHI - Servicios meteorológicos', url:'https://servicios.inamhi.gob.ec/', alt:[], bing:'inamhi.gob.ec', html:{ url:'https://servicios.inamhi.gob.ec/', host:'inamhi.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'inamhi_alertas', name:'INAMHI - Alertas meteorológicas', url:'https://servicios.inamhi.gob.ec/alertas/', alt:[], bing:'inamhi.gob.ec', html:{ url:'https://servicios.inamhi.gob.ec/alertas/', host:'inamhi.gob.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'inocar', name:'INOCAR - Instituto Oceanográfico y Antártico', url:'https://www.inocar.mil.ec/', alt:[], bing:'inocar.mil.ec', html:{ url:'https://www.inocar.mil.ec/', host:'inocar.mil.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  { id:'inocar_tsunamis', name:'INOCAR - Tsunamis', url:'https://www.inocar.mil.ec/web/index.php/tsunamis', alt:[], bing:'inocar.mil.ec', html:{ url:'https://www.inocar.mil.ec/web/index.php/tsunamis', host:'inocar.mil.ec' }, ciudad_base:null, tipo:'rss', activo:true, referencia:true },
  // ── NACIONALES ──────────────────────────────────────────────────────────────
  { id:'eluniverso',   name:'El Universo',    url:'https://www.eluniverso.com/arc/outboundfeeds/rss/?outputType=xml', alt:[], bing:'eluniverso.com',   ciudad_base:null,        tipo:'rss', activo:true },
  { id:'elcomercio',   name:'El Comercio',    url:'https://www.elcomercio.com/feed/',      alt:[], bing:'elcomercio.com',   ciudad_base:'quito',     tipo:'rss', activo:true },
  { id:'primicias',    name:'Primicias',      url:'https://www.primicias.ec/feed/',        alt:['https://www.primicias.ec/arc/outboundfeeds/rss/?outputType=xml'], bing:'primicias.ec', ciudad_base:null, tipo:'rss', activo:true },
  { id:'lahora',       name:'La Hora',        url:'https://www.lahora.com.ec/feed/',       alt:['https://www.lahora.com.ec/?feed=rss2'], bing:'lahora.com.ec', html:{ url:'https://www.lahora.com.ec/', host:'lahora.com.ec' },    ciudad_base:null,        tipo:'rss', activo:true },
  { id:'expreso',      name:'Expreso',        url:'https://www.expreso.ec/rss.xml',        alt:['https://www.expreso.ec/arc/outboundfeeds/rss/?outputType=xml','https://www.expreso.ec/feed/'], bing:'expreso.ec', html:{ url:'https://www.expreso.ec/ultimas-noticias-expreso/', host:'expreso.ec', patron:'-\\d{5,7}\\.html$' }, ciudad_base:'guayaquil', tipo:'rss', activo:true },
  { id:'extra',        name:'Diario Extra',   url:'https://www.extra.ec/feed/',            alt:['https://www.extra.ec/arc/outboundfeeds/rss/?outputType=xml'], bing:'extra.ec', html:{ url:'https://www.extra.ec/', host:'extra.ec', patron:'-\\d{5,7}\\.html$' }, ciudad_base:'guayaquil', tipo:'rss', activo:true },
  { id:'metroec',      name:'Metro Ecuador',  url:'https://www.metroecuador.com.ec/feed/', alt:['https://www.metroecuador.com.ec/rss.xml'], bing:'metroecuador.com.ec', ciudad_base:null, tipo:'rss', activo:true },
  { id:'ecuavisa',     name:'Ecuavisa',       url:'https://www.ecuavisa.com/rss.xml',      alt:['https://www.ecuavisa.com/arc/outboundfeeds/rss/?outputType=xml','https://www.ecuavisa.com/feed/'], bing:'ecuavisa.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
  { id:'tc',           name:'TC Televisión',  url:'https://www.tctelevision.com/feed',     alt:[], bing:'tctelevision.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
  { id:'teleamazonas', name:'Teleamazonas',   url:'https://www.teleamazonas.com/feed/',    alt:['https://www.teleamazonas.com/arc/outboundfeeds/rss/?outputType=xml','https://www.teleamazonas.com/rss.xml'], bing:'teleamazonas.com', ciudad_base:'quito', tipo:'rss', activo:true },
  { id:'eltelegrafo',  name:'El Telégrafo',   url:'https://www.eltelegrafo.com.ec/rss',    alt:['https://www.eltelegrafo.com.ec/arc/outboundfeeds/rss/?outputType=xml','https://www.eltelegrafo.com.ec/feed','https://www.eltelegrafo.com.ec/rss.xml'], bing:'eltelegrafo.com.ec', html:{ url:'https://www.eltelegrafo.com.ec/', host:'eltelegrafo.com.ec' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'vistazo',      name:'Vistazo',        url:'https://www.vistazo.com/feed',          alt:['https://www.vistazo.com/rss.xml'], bing:'vistazo.com', ciudad_base:'guayaquil', tipo:'rss', activo:true },
  { id:'larepublica',  name:'La República EC',url:'https://www.larepublica.ec/feed/',      alt:[], bing:'larepublica.ec',   ciudad_base:null,        tipo:'rss', activo:true },
  { id:'planv',        name:'Plan V',         url:'https://www.planv.com.ec/feed',         alt:[], bing:'planv.com.ec',     ciudad_base:null,        tipo:'rss', activo:true },
  { id:'gk',           name:'GK',             url:'https://gk.city/feed',                  alt:[], bing:'gk.city',          ciudad_base:null,        tipo:'rss', activo:true },
  { id:'codigovidrio', name:'Código Vidrio',  url:'https://www.codigovidrio.com/feed',     alt:['https://www.codigovidrio.com/feed/','https://www.codigovidrio.com/?feed=rss2','https://codigovidrio.com/feed/'], bing:'codigovidrio.com', html:{ url:'https://www.codigovidrio.com/', host:'codigovidrio.com' }, ciudad_base:null,        tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
  { id:'ecuadorchequea', name:'Ecuador Chequea', url:'https://ecuadorchequea.com/feed/',   alt:[], bing:'ecuadorchequea.com', ciudad_base:null,      tipo:'rss', activo:true },
  { id:'ecuadortimes', name:'Ecuador Times',  url:'https://www.ecuadortimes.net/feed/',    alt:[], bing:'ecuadortimes.net', ciudad_base:null,        tipo:'rss', activo:true },
  { id:'lanacion',     name:'La Nación',      url:'https://lanacion.com.ec/feed/',         alt:[], bing:'lanacion.com.ec',  ciudad_base:null,        tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
  { id:'elhoy',        name:'El Hoy',          url:'https://www.elhoy.com/feed/', alt:['https://elhoy.com/feed/','https://www.elhoy.com/?feed=rss2','https://www.elhoy.com/rss.xml'], bing:'elhoy.com', html:{ url:'https://www.elhoy.com/', host:'elhoy.com' }, ciudad_base:null, tipo:'rss', activo:true },
  // ── REGIONALES ──────────────────────────────────────────────────────────────
  { id:'eldiario',     name:'El Diario (Manabí)', url:'https://www.eldiario.ec/feed/',     alt:['https://www.eldiario.ec/feed/','https://www.eldiario.ec/rss.xml'], excluirRuta:['/manta/','/portoviejo/'], bing:'eldiario.ec',      ciudad_base:'portoviejo', tipo:'rss', activo:true },
  { id:'notimanta',    name:'Noti Manta',     url:'https://noti-manta.com/feed/', alt:['https://www.noti-manta.com/feed/','https://noti-manta.com/?feed=rss2','https://noti-manta.com/rss'], bing:'noti-manta.com', html:{ url:'https://noti-manta.com/', host:'noti-manta.com' }, ciudad_base:'manta', tipo:'rss', activo:true },
  { id:'olamanta',     name:'OlaManta TV',    url:'https://olamanta.tv/feed/',    alt:['https://www.olamanta.tv/feed/','https://olamanta.tv/?feed=rss2','https://olamanta.tv/rss'],       bing:'olamanta.tv',    html:{ url:'https://olamanta.tv/',    host:'olamanta.tv' },    ciudad_base:'manta', tipo:'rss', activo:false },   // desactivada: el dominio olamanta.tv no responde (ENOTFOUND) (reactivar con activo:true)
  { id:'olamanta_fb',  name:'OlaManta TV (Facebook)', url:'https://fetchrss.com/feed/1xZZ9vFSPCw61xZZH52NtGiB.rss', alt:[], bing:'facebook.com', ciudad_base:'manta', tipo:'rss', activo:true },
  // La Marea es la edición de Manta de la empresa de El Diario (EDIASA); sus notas viven en eldiario.ec, sección /manta/
  { id:'lamarea',      name:'La Marea (Manta)', url:'https://www.eldiario.ec/categoria/manta/feed/', alt:['https://www.eldiario.ec/manta/feed/'], bing:'eldiario.ec', bingQ:'eldiario.ec/manta', ruta:'/manta/', html:{ url:'https://www.eldiario.ec/categoria/manta/', host:'eldiario.ec', patron:'^/manta/.+-\\d{8}/?$' }, ciudad_base:'manta', tipo:'rss', activo:true },
  // ── Medios de Manabí ────────────────────────────────────────────────────────
  { id:'informatemanabi', name:'Infórmate Manabí', url:'https://informatemanabi.com/feed/', alt:['https://www.informatemanabi.com/feed/','https://informatemanabi.com/?feed=rss2'], bing:'informatemanabi.com', html:{ url:'https://informatemanabi.com/', host:'informatemanabi.com' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'informatemanabi_fb', name:'Infórmate Manabí (Facebook)', url:'https://fetchrss.com/feed/1xZZ9vFSPCw61xZZ9F5H414M.rss', alt:[], bing:'facebook.com', ciudad_base:'manta', tipo:'rss', activo:true },
  { id:'manavision',      name:'Manavisión',       url:'https://www.manavision.ec/feed/',  alt:['https://manavision.ec/feed/','https://www.manavision.ec/?feed=rss2','https://www.manavision.ec/rss'], bing:'manavision.ec', html:{ url:'https://www.manavision.ec/', host:'manavision.ec' }, ciudad_base:null, tipo:'rss', activo:false },   // desactivada: el sitio bloquea los accesos automáticos (reactivar con activo:true)
  { id:'manabinoticias',  name:'Manabí Noticias',  url:'https://manabinoticias.com/feed/', alt:['https://www.manabinoticias.com/feed/','https://manabinoticias.com/?feed=rss2'], bing:'manabinoticias.com', html:{ url:'https://manabinoticias.com/', host:'manabinoticias.com' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'eldiarioportoviejo', name:'El Diario (Portoviejo)', url:'https://www.eldiario.ec/categoria/portoviejo/feed/', alt:['https://www.eldiario.ec/portoviejo/feed/'], bing:'eldiario.ec', bingQ:'eldiario.ec/portoviejo', ruta:'/portoviejo/', html:{ url:'https://www.eldiario.ec/categoria/portoviejo/', host:'eldiario.ec', patron:'^/portoviejo/.+-\\d{8}/?$' }, ciudad_base:'portoviejo', tipo:'rss', activo:true },
  { id:'elmercuriomanta', name:'El Mercurio (Manta)', url:'https://elmercuriomanta.ec/feed/', alt:['https://www.elmercuriomanta.ec/feed/','https://elmercuriomanta.ec/?feed=rss2'], bing:'elmercuriomanta.ec', html:{ url:'https://elmercuriomanta.ec/', host:'elmercuriomanta.ec' }, ciudad_base:'manta', tipo:'rss', activo:true },
  // El sitio público redirige/atiende en /site/; la raíz y /feed/ responden 404.
  { id:'sondemanta',      name:'Radio Son de Manta', url:'https://radiosondemanta.com.ec/site/', alt:['https://www.radiosondemanta.com.ec/site/'], bing:'radiosondemanta.com.ec', bingQ:'radiosondemanta.com.ec/site', html:{ url:'https://radiosondemanta.com.ec/site/', host:'radiosondemanta.com.ec' }, ciudad_base:'manta', tipo:'rss', activo:true },
  { id:'alcaldiamanta',   name:'Alcaldía de Manta', url:'https://manta.gob.ec/noticias/feed/', alt:['https://manta.gob.ec/feed/','https://www.manta.gob.ec/noticias/feed/','https://manta.gob.ec/?feed=rss2'], bing:'manta.gob.ec', html:{ url:'https://manta.gob.ec/noticias/', host:'manta.gob.ec' }, ciudad_base:'manta', tipo:'rss', activo:true },
  { id:'revistamanabi',   name:'Revista de Manabí', url:'https://revistademanabi.com/feed/', alt:['https://www.revistademanabi.com/feed/','https://revistademanabi.com/?feed=rss2'], bing:'revistademanabi.com', html:{ url:'https://revistademanabi.com/', host:'revistademanabi.com' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'elnorte',      name:'El Norte',       url:'https://elnorte.ec/feed/',              alt:['https://www.elnorte.ec/feed/'], bing:'elnorte.ec', ciudad_base:'ibarra', tipo:'rss', activo:true },
  // ── Medios agregados (Cuenca, Ambato, Machala y El País sobre Ecuador) ─────────
  { id:'elnuevotiempo', name:'El Nuevo Tiempo', url:'https://elnuevotiempo.com/feed/', alt:['https://elnuevotiempo.com/?feed=rss2','https://www.elnuevotiempo.com/feed/'], bing:'elnuevotiempo.com', html:{ url:'https://elnuevotiempo.com/', host:'elnuevotiempo.com' }, ciudad_base:'cuenca', tipo:'rss', activo:true },
  { id:'elheraldo',     name:'El Heraldo',      url:'https://www.elheraldo.com.ec/feed/', alt:['https://elheraldo.com.ec/feed/','https://www.elheraldo.com.ec/?feed=rss2'], bing:'elheraldo.com.ec', html:{ url:'https://www.elheraldo.com.ec/', host:'elheraldo.com.ec' }, ciudad_base:'ambato', tipo:'rss', activo:true },
  { id:'diariocorreo',  name:'Diario Correo',   url:'https://www.diariocorreo.com.ec/feed/', alt:['https://diariocorreo.com.ec/feed/','https://www.diariocorreo.com.ec/?feed=rss2'], bing:'diariocorreo.com.ec', html:{ url:'https://www.diariocorreo.com.ec/', host:'diariocorreo.com.ec' }, ciudad_base:'machala', tipo:'rss', activo:true },
  // El País (España): solo su sección/etiqueta sobre Ecuador. Medio extranjero, pero las notas son del país.
  { id:'elpais',        name:'El País (Ecuador)', url:'https://elpais.com/rss/tags/ecuador.xml', alt:['https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/tag/ecuador/a'], bing:'elpais.com', bingQ:'elpais.com ecuador', html:{ url:'https://elpais.com/noticias/ecuador/', host:'elpais.com', patron:'\\.html$' }, ciudad_base:null, tipo:'rss', activo:true },
  { id:'elmercurio',   name:'El Mercurio',    url:'https://elmercurio.com.ec/feed/',       alt:[], bing:'elmercurio.com.ec', ciudad_base:'cuenca',   tipo:'rss', activo:true },
  { id:'cronica',      name:'Crónica',        url:'https://cronica.com.ec/feed/',          alt:[], bing:'cronica.com.ec',   ciudad_base:null,        tipo:'rss', activo:true },
  { id:'lagaceta',     name:'La Gaceta',      url:'https://lagaceta.com.ec/feed/',         alt:[], bing:'lagaceta.com.ec',  ciudad_base:null,        tipo:'rss', activo:true },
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
    'policía', 'detenido', 'detenidos', 'robo', 'crimen', 'sicario', 'asesinato',
    'asesinado', 'explosivo', 'secuestro', 'banda', 'narco', 'narcotráfico',
    'herido', 'muerto', 'fallecido', 'disparo', 'balacera', 'extorsión',
    'violencia', 'preso', 'capturado', 'operativo', 'delito', 'homicidio',
    'femicidio', 'alerta', 'emergencia', 'terrorismo', 'ffaa', 'detonación',
    'bomba', 'sicariato', 'ajuste de cuentas', 'cuerpo hallado', 'desmembramiento',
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
    'independiente', 'partido', 'gol', 'campeonato', 'deportes', 'selección',
    'mundial', 'la tri', 'ldu', 'liga de quito', 'delfín', 'orense',
    'olmedo', 'técnico universitario', 'macará', 'deportivo cuenca',
    'atletismo', 'natación', 'ciclismo', 'boxeo', 'copa',
  ],
  tecnologia: [
    'tecnología', 'internet', 'aplicación', 'app', 'startup', 'digital',
    'inteligencia artificial', 'ia', 'ciberseguridad', 'hackeo', 'innovación',
    'software', 'red 5g', 'telecomunicaciones',
  ],
  farandula: [
    'farándula', 'farandula', 'famoso', 'celebridad', 'chisme', 'escándalo',
    'escandalo', 'novela', 'serie', 'película', 'pelicula', 'actor', 'actriz',
    'cantante', 'artista', 'show', 'espectáculo', 'espectaculo', 'romance',
    'boda', 'divorcio', 'embarazo', 'bebé', 'bebe', 'red carpet', 'alfombra roja',
    'reality', 'telenovela', 'pareja', 'ruptura', 'instagram', 'influencer',
    'shakira', 'taylor swift', 'bad bunny', 'karol g', 'maluma',
  ],
};

module.exports = { FEEDS, CITY_KEYWORDS, CAT_KEYWORDS };
```[cite: 2]

Al guardar ambos archivos y ejecutar `npm test`, deberían pasar las 23 pruebas.
