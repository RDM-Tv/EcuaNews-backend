// Agrupación no destructiva de coberturas. Nunca elimina ni fusiona noticias originales.
const STOP = new Set(('para como desde hasta sobre entre tras ante bajo contra donde cuando quien quienes cuyo cuya este esta estos estas unos unas las los del de la el y o en por con sin al se su sus que una uno más muy hoy ayer e es fue son han hay').split(' '));
const normalizar = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
const tokens = n => new Set(normalizar(`${n.titulo || ''} ${String(n.resumen || '').slice(0,220)}`).slice(0,32));
function similitud(a,b){ const A=tokens(a), B=tokens(b); if(!A.size||!B.size)return 0; let inter=0; for(const x of A)if(B.has(x))inter++; return inter/(A.size+B.size-inter); }
function agruparCoberturas(noticias,{ventanaHoras=36,umbral=.34,maxGrupos=60}={}){
 const grupos=[];
 for(const n of noticias||[]){
  if(!n?.id||!n.titulo)continue;
  const ts=new Date(n.publicado_en||0).getTime();
  let mejor=null, score=0;
  for(const g of grupos){
   if(g.categoria!==n.categoria)continue;
   const delta=Math.abs(ts-g.ultimaTs); if(!Number.isFinite(delta)||delta>ventanaHoras*3600000)continue;
   const s=similitud(n,g.representante); if(s>score){score=s;mejor=g;}
  }
  if(mejor&&score>=umbral){mejor.noticias.push(n);mejor.ultimaTs=Math.max(mejor.ultimaTs,ts);mejor.puntaje=Math.max(mejor.puntaje,score);}
  else grupos.push({id:`cov-${String(n.id).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60)}`,representante:n,categoria:n.categoria||'general',noticias:[n],ultimaTs:ts,puntaje:1});
 }
 return grupos.filter(g=>g.noticias.length>1).map(g=>({id:g.id,titular:g.representante.titulo,categoria:g.categoria,publicado_primero:g.noticias.reduce((a,n)=>!a||new Date(n.publicado_en)<new Date(a)?n.publicado_en:a,null),ultima_actualizacion:new Date(g.ultimaTs).toISOString(),medios:[...new Set(g.noticias.map(n=>n.fuente_nombre).filter(Boolean))],cantidad_medios:new Set(g.noticias.map(n=>n.fuente_id).filter(Boolean)).size,cantidad_publicaciones:g.noticias.length,comparacion:g.noticias.sort((a,b)=>new Date(b.publicado_en)-new Date(a.publicado_en)).map(n=>({id:n.id,titulo:n.titulo,resumen:n.resumen,fuente_id:n.fuente_id,fuente_nombre:n.fuente_nombre,url:n.url,publicado_en:n.publicado_en,ciudad_label:n.ciudad_label,categoria:n.categoria})),nota:'Agrupación automática por similitud de titulares y proximidad temporal; no implica confirmación independiente ni veracidad del hecho.'})).sort((a,b)=>b.cantidad_medios-a.cantidad_medios||new Date(b.ultima_actualizacion)-new Date(a.ultima_actualizacion)).slice(0,maxGrupos);
}
module.exports={agruparCoberturas,similitud,normalizar};
