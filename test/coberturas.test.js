const test=require('node:test');
const assert=require('node:assert/strict');
const {agruparCoberturas,similitud}=require('../src/coberturas');
const nota=(id,titulo,fuente,mins=0)=>({id,titulo,fuente_id:fuente,fuente_nombre:fuente,resumen:'',categoria:'politica',publicado_en:new Date(Date.now()-mins*60000).toISOString(),url:`https://${fuente}.ec/${id}`});
test('agrupa titulares relacionados de medios diferentes y conserva todas las publicaciones',()=>{
 const ns=[nota('1','Gobierno anuncia nuevas medidas económicas para Ecuador','medioA'),nota('2','Gobierno anuncia medidas económicas nuevas en Ecuador','medioB',30)];
 const g=agruparCoberturas(ns);assert.equal(g.length,1);assert.equal(g[0].cantidad_publicaciones,2);assert.equal(g[0].cantidad_medios,2);assert.equal(g[0].comparacion.length,2);assert.match(g[0].nota,/no implica confirmación/);
});
test('no agrupa categorías distintas ni noticias fuera de ventana',()=>{
 const a=nota('1','Gobierno anuncia nuevas medidas económicas para Ecuador','a');const b={...nota('2',a.titulo,'b',3000),categoria:'politica'};const c={...nota('3',a.titulo,'c'),categoria:'deportes'};
 assert.equal(agruparCoberturas([a,b,c]).length,0);
});
test('no forma grupos para una noticia única',()=>assert.deepEqual(agruparCoberturas([nota('1','Un titular suficientemente largo para no confundir','a')]),[]));
test('similitud de conjuntos de términos se mantiene en rango',()=>{const x=similitud(nota('1','Municipio inaugura nueva obra vial en Quito','a'),nota('2','Municipio inaugura obra vial nueva en Quito','b'));assert.ok(x>0.5&&x<=1);});
