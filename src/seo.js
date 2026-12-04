// ─── SEO: robots.txt, sitemaps y páginas indexables por ciudad y categoría ──
// Cada noticia ya tiene su página pública (/n/:id, en share.js). Aquí se añade lo que Google necesita para encontrarlas:
//   /robots.txt · /sitemap.xml (índice) · /sitemap-noticias.xml · /sitemap-secciones.xml · /ciudad/:ciudad · /categoria/:categoria
const { supabase } = require('./db');
const { limitador, CATEGORIAS, CIUDADES } = require('./seguridad');
const { cityLabel } = require('./classifier');

const FRONT = () => (process.env.FRONTEND_URL || 'https://rdm-tv.github.io/EcuaNews/').replace(/\/?$/, '/');
const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const corta = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const origen = req => `${req.protocol}://${req.get('host')}`;
const CAT_LABEL = { seguridad: 'Seguridad', politica: 'Política', economia: 'Economía', transito: 'Tránsito', salud: 'Salud', educacion: 'Educación', deportes: 'Deportes', tecnologia: 'Tecnología', farandula: 'Farándula', internacional: 'Internacional', general: 'General' };
const CIUDADES_PUB = ['quito', 'guayaquil', 'cuenca', 'manta', 'portoviejo', 'ambato', 'loja', 'esmeraldas', 'santo domingo', 'machala', 'ibarra', 'riobamba'];
const slug = c => encodeURIComponent(c);

// Memoria de 10 min para no consultar la base cada vez que pasa un buscador
const memo = new Map();
async function conMemoria(clave, ms, fn) {
  const m = memo.get(clave);
  if (m && Date.now() - m.t < ms) return m.v;
  const v = await fn(); memo.set(clave, { t: Date.now(), v });
  if (memo.size > 80) memo.delete(memo.keys().next().value);
  return v;
}

const sitemapXml = urls => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : ''}${u.freq ? `<changefreq>${u.freq}</changefreq>` : ''}${u.prio ? `<priority>${u.prio}</priority>` : ''}</url>`).join('')}</urlset>`;

function navSecciones(base) {
  return `<nav aria-label="Secciones"><b>Ciudades:</b> ${CIUDADES_PUB.map(c => `<a href="${base}/ciudad/${slug(c)}">${esc(cityLabel(c))}</a>`).join(' · ')}<br><b>Temas:</b> ${Object.keys(CAT_LABEL).filter(c => c !== 'general').map(c => `<a href="${base}/categoria/${c}">${CAT_LABEL[c]}</a>`).join(' · ')}</nav>`;
}

function paginaSeccion({ titulo, h1, desc, canonical, base, noticias }) {
  const f = FRONT();
  const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: titulo, description: desc, url: canonical, inLanguage: 'es-EC',
    isPartOf: { '@type': 'WebSite', name: 'EcuaNews', url: f },
    mainEntity: { '@type': 'ItemList', itemListElement: noticias.slice(0, 30).map((n, i) => ({ '@type': 'ListItem', position: i + 1, url: `${base}/n/${n.id}`, name: n.titulo })) } };
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${esc(canonical)}"><meta property="og:type" content="website"><meta property="og:site_name" content="EcuaNews"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:locale" content="es_EC">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<style>*{box-sizing:border-box;margin:0}body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;background:#EEF1F6;color:#0B1120;line-height:1.5}header{background:#0B1120;border-bottom:3px solid #F5C800}.w{max-width:860px;margin:0 auto;padding:14px 16px}header .w{display:flex;justify-content:space-between;align-items:center;gap:10px}.logo{color:#F7F8FA;text-decoration:none;font-weight:800;font-size:22px}.logo b{color:#F5C800}.app{background:#F5C800;color:#0B1120;text-decoration:none;font-weight:700;padding:8px 14px;border-radius:999px;font-size:14px}h1{font-size:26px;margin:18px 0 6px}.d{color:#4a5876;margin-bottom:14px}nav{font-size:13px;color:#4a5876;margin-bottom:16px;line-height:2}nav a{color:#0B1120;font-weight:600}article{display:flex;gap:12px;background:#fff;border:1px solid #d7deea;border-radius:12px;padding:12px;margin-bottom:10px}article img{width:110px;height:76px;object-fit:cover;border-radius:8px;flex:none;background:#dfe5f0}article h2{font-size:16px;line-height:1.3}article h2 a{color:#0B1120;text-decoration:none}article p{font-size:13.5px;color:#4a5876;margin-top:3px}article small{color:#6a7898;font-size:12px}footer{color:#6a7898;font-size:12px;padding:20px 16px;text-align:center}</style></head><body>
<header><div class="w"><a class="logo" href="${esc(f)}">Ecua<b>News</b></a><a class="app" href="${esc(f)}">Abrir la app</a></div></header>
<main class="w"><h1>${esc(h1)}</h1><p class="d">${esc(desc)}</p>${navSecciones(base)}
${noticias.map(n => `<article>${n.img_url ? `<img src="${esc(n.img_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="110" height="76">` : ''}<div><h2><a href="${base}/n/${esc(n.id)}">${esc(n.titulo)}</a></h2><p>${esc(corta(n.resumen, 150))}</p><small>${esc(n.fuente_nombre)} · ${esc(n.ciudad_label || 'Nacional')} · ${new Date(n.publicado_en).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div></article>`).join('')}
</main><footer>EcuaNews agrega y enlaza noticias de distintos medios. El contenido pertenece a cada medio.</footer></body></html>`;
}

function registrarRutas(app) {
  const lim = limitador({ nombre: 'seo', max: 120, ms: 60000 });

  app.get('/robots.txt', lim, (req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origen(req)}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', lim, (req, res) => {
    const b = origen(req), ahora = new Date().toISOString();
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${b}/sitemap-noticias.xml</loc><lastmod>${ahora}</lastmod></sitemap><sitemap><loc>${b}/sitemap-secciones.xml</loc><lastmod>${ahora}</lastmod></sitemap></sitemapindex>`);
  });

  app.get('/sitemap-secciones.xml', lim, (req, res) => {
    const b = origen(req), ahora = new Date().toISOString();
    const urls = [...CIUDADES_PUB.map(c => ({ loc: `${b}/ciudad/${slug(c)}`, lastmod: ahora, freq: 'hourly', prio: '0.8' })),
      ...Object.keys(CAT_LABEL).filter(c => c !== 'general').map(c => ({ loc: `${b}/categoria/${c}`, lastmod: ahora, freq: 'hourly', prio: '0.8' }))];
    res.type('application/xml').send(sitemapXml(urls));
  });

  app.get('/sitemap-noticias.xml', lim, async (req, res) => {
    try {
      const b = origen(req);
      const xml = await conMemoria('sm-noticias:' + b, 600000, async () => {
        const desde = new Date(Date.now() - 7 * 864e5).toISOString();
        const { data, error } = await supabase.from('noticias').select('id,publicado_en').gte('publicado_en', desde).neq('tipo', 'youtube').not('url', 'ilike', '%news.google.com%')
          .order('publicado_en', { ascending: false }).order('id', { ascending: true }).limit(5000);
        if (error) throw new Error(error.message);
        return sitemapXml((data || []).map(n => ({ loc: `${b}/n/${n.id}`, lastmod: n.publicado_en })));
      });
      res.type('application/xml').send(xml);
    } catch (e) { res.status(500).type('text/plain').send('No disponible'); }
  });

  const listado = async (req, res, filtro, valor, titulo, h1, desc) => {
    try {
      const base = origen(req), canonical = `${base}${req.path}`.replace(/%20/g, '%20');
      const noticias = await conMemoria('sec:' + filtro + ':' + valor, 300000, async () => {
        let q = supabase.from('noticias').select('id,titulo,resumen,img_url,fuente_nombre,ciudad_label,publicado_en').neq('tipo', 'youtube').not('url', 'ilike', '%news.google.com%');
        q = q.eq(filtro, valor).order('publicado_en', { ascending: false }).order('id', { ascending: true }).limit(60);
        const { data, error } = await q; if (error) throw new Error(error.message); return data || [];
      });
      res.set('Cache-Control', 'public, max-age=300').type('html').send(paginaSeccion({ titulo, h1, desc, canonical, base, noticias }));
    } catch (e) { res.status(500).type('text/plain').send('No disponible'); }
  };

  app.get('/ciudad/:ciudad', lim, (req, res) => {
    const c = String(req.params.ciudad).toLowerCase();
    if (!CIUDADES.has(c) || c === 'nacional') return res.status(404).type('text/plain').send('Ciudad no encontrada');
    const L = cityLabel(c);
    listado(req, res, 'ciudad', c, `Noticias de ${L} hoy — EcuaNews`, `Noticias de ${L}`, `Últimas noticias de ${L}, Ecuador: seguridad, política, economía, tránsito y más, de los principales medios, en un solo lugar.`);
  });

  app.get('/categoria/:cat', lim, (req, res) => {
    const c = String(req.params.cat).toLowerCase();
    if (!CATEGORIAS.has(c) || c === 'general') return res.status(404).type('text/plain').send('Categoría no encontrada');
    const L = CAT_LABEL[c];
    listado(req, res, 'categoria', c, `Noticias de ${L} en Ecuador — EcuaNews`, `${L}: últimas noticias`, `Últimas noticias de ${L.toLowerCase()} en Ecuador, reunidas de distintos medios y actualizadas cada 15 minutos.`);
  });
}

module.exports = { registrarRutas, sitemapXml, paginaSeccion };
