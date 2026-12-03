#!/usr/bin/env node
// revisar.mjs — el verificador con dientes. Abre cada página en Chrome como la ve la gente y comprueba todo.
//
//   ./kit.cmd revisar <sitio>          revisa lo construido (salida/), servido en tu compu
//   ./kit.cmd revisar <sitio> --vivo   revisa lo PUBLICADO (el dominio de negocio.json)
//   ./kit.cmd revisar <sitio> --json   además deja el resultado en revision/revision.json
//
// Sale con código 1 si algo está en rojo. Cada comprobación dice QUÉ encontró, no solo "falló".
//
// Por qué así:
//   - Seis comprobaciones daban 100/100 sin comprobar nada. Por eso este verificador se prueba rompiendo la página a
//     propósito (herramientas/rompe.mjs): cada comprobación tiene su sabotaje y tiene que cazarlo.
//   - Una comprobación preguntaba "¿existe este número?" y el número aparecía DOS veces: cambiar uno pasaba en verde.
//     Aquí los datos del negocio se cuentan TODOS y se comparan contra negocio.json.
//   - Un formulario no dejó escribir a 13 de 22 países durante dos meses. Aquí el teléfono se prueba con 22 países.
//   - El CSS se comprueba en el navegador, no en el archivo: cinco arreglos escritos no hacían nada.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './lib/navegador.mjs';
import { servir } from './lib/servidor.mjs';
import { argumentos, carpetaDelSitio, leeJson, kb } from './lib/util.mjs';

export const TELEFONOS_VALIDOS = [
  '+52 55 1234 5678', '55 1234 5678', '+1 (415) 555-2671', '+34 612 34 56 78', '+57 300 123 4567',
  '+54 9 11 2345-6789', '+56 9 6123 4567', '+51 987 654 321', '+593 99 123 4567', '+502 5123 4567',
  '+503 7123 4567', '+504 9123 4567', '+505 8123 4567', '+506 8312 3456', '+507 6123 4567', '+591 71234567',
  '+595 981 123456', '+598 94 123 456', '+58 412 1234567', '+1 809 555 1234', '+53 5 1234567', '+1 787 555 1234',
];
export const TELEFONOS_INVALIDOS = ['123', 'abc', '55 12', ''];

const esperar = ms => new Promise(r => setTimeout(r, ms));
const soloDigitos = s => String(s || '').replace(/\D/g, '');

// ─────────────────────────────────────────── lo que se mide DENTRO de la página
const HECHOS = String.raw`(async () => {
  const q = s => [...document.querySelectorAll(s)];
  const txt = el => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const meta = n => document.querySelector('meta[name="' + n + '"]')?.getAttribute('content') ?? null;
  const prop = p => document.querySelector('meta[property="' + p + '"]')?.getAttribute('content') ?? null;
  const lienzo = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const color = c => {
    lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = '#000'; lienzo.fillStyle = c;
    lienzo.fillRect(0, 0, 1, 1);
    const d = lienzo.getImageData(0, 0, 1, 1).data;
    // La transparencia: el 4º valor de rgba(), o lo que va después de "/" en las demás notaciones.
    // (Antes se leía el 3º valor de rgb() como transparencia y salían contrastes negativos.)
    const num = x => x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x);
    let alfa = 1;
    const t = String(c).trim();
    const rgb = /^rgba?\(([^)]*)\)$/i.exec(t);
    if (t === 'transparent') alfa = 0;
    else if (rgb) { const p = rgb[1].split(/[\s,\/]+/).filter(Boolean); if (p.length === 4) alfa = num(p[3]); }
    else { const barra = /\/\s*([\d.]+%?)\s*\)$/.exec(t); if (barra) alfa = num(barra[1]); }
    return { r: d[0], g: d[1], b: d[2], a: Math.max(0, Math.min(1, alfa)) };
  };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // Los fondos posibles detrás de un texto. Un degradado da varios (uno por cada color que lo forma) y se toma el peor.
  // Una foto de fondo no se puede medir así: esa se cuenta como "sin medir" y se revisa a ojo en las capturas.
  const COLORES = /(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/gi;
  const encima = (arriba, abajo) => arriba.reduce((b, c) => ({ r: c.r * c.a + b.r * (1 - c.a), g: c.g * c.a + b.g * (1 - c.a), b: c.b * c.a + b.b * (1 - c.a) }), abajo);
  const fondoDe = el => {
    const capas = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      const bi = cs.backgroundImage;
      if (bi && bi !== 'none') {
        if (/url\(/i.test(bi)) return null;
        const paradas = (bi.match(COLORES) || []).map(color).filter(c => c.a > 0);
        if (paradas.length) {
          const blanco = { r: 255, g: 255, b: 255 };
          return paradas.map(p => encima([...capas].reverse(), encima([p], blanco)));
        }
      }
      const c = color(cs.backgroundColor);
      if (c.a > 0) { capas.push(c); if (c.a >= 1) break; }
    }
    return [encima(capas.reverse(), { r: 255, g: 255, b: 255 })];
  };
  const visible = el => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    return true;
  };

  // Contraste: cada elemento con texto propio, visible.
  const malContraste = [];
  let medidos = 0, sinMedir = 0;
  for (const el of q('body *')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'IMG', 'BR', 'OPTION'].includes(el.tagName)) continue;
    const propio = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if (!propio || !visible(el)) continue;
    const cs = getComputedStyle(el);
    // Texto con degradado (background-clip: text): sus colores son los del degradado, y el fondo es el de su papá.
    const conDegradado = (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') && cs.backgroundImage !== 'none';
    const fondos = fondoDe(conDegradado ? el.parentElement : el);
    if (!fondos) { sinMedir++; continue; }
    const letras = conDegradado ? (cs.backgroundImage.match(COLORES) || []).map(color).filter(c => c.a > 0) : [color(cs.color)];
    if (!letras.length) { sinMedir++; continue; }
    const tam = parseFloat(cs.fontSize), peso = Number(cs.fontWeight) || 400;
    const grande = tam >= 24 || (tam >= 18.66 && peso >= 700);
    const minimo = grande ? 3 : 4.5;
    const c = Math.min(...fondos.flatMap(fondo => letras.map(letra => contraste(encima([letra], fondo), fondo))));
    medidos++;
    if (c < minimo) malContraste.push({ texto: propio.replace(/\s+/g, ' ').slice(0, 50), contraste: Math.round(c * 100) / 100, minimo });
  }

  // Tamaño de lo que se toca (WCAG 2.2: mínimo 24×24). Los enlaces dentro de un párrafo están exentos.
  const chicos = [];
  for (const el of q('a[href], button, input:not([type=hidden]), select, textarea, [role=button]')) {
    if (!visible(el) || el.closest('[data-trampa]')) continue;
    const cs = getComputedStyle(el);
    const enTexto = el.tagName === 'A' && cs.display === 'inline' && el.parentElement &&
      txt(el.parentElement).length > txt(el).length + 3;
    if (enTexto) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;   // oculto a la vista a propósito (p. ej. "Saltar al contenido")
    if (r.width < 24 || r.height < 24) chicos.push({ que: el.tagName.toLowerCase() + (txt(el) ? ' "' + txt(el).slice(0, 30) + '"' : ''), ancho: Math.round(r.width), alto: Math.round(r.height) });
  }

  // Formularios: cada campo con su etiqueta.
  const sinEtiqueta = [];
  for (const el of q('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')) {
    if (el.closest('[data-trampa]')) continue;
    const id = el.id;
    const tiene = (id && document.querySelector('label[for="' + CSS.escape(id) + '"]')) || el.closest('label') ||
      el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
    if (!tiene) sinEtiqueta.push(el.name || el.id || el.type);
  }

  // Nombres accesibles de botones y enlaces.
  const sinNombre = [];
  for (const el of q('a[href], button')) {
    const nombre = txt(el) || el.getAttribute('aria-label') || el.getAttribute('title') || el.querySelector('img[alt]:not([alt=""])')?.alt || el.querySelector('svg title')?.textContent;
    if (!nombre && visible(el)) sinNombre.push(el.outerHTML.slice(0, 80));
  }

  const vw = innerWidth;
  const desbordan = [];
  for (const el of q('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1) continue;
    if (r.right > vw + 1 || r.left < -1) {
      let recortado = false;
      for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') { const pr = p.getBoundingClientRect(); if (pr.right <= vw + 1 && pr.left >= -1) { recortado = true; break; } }
      }
      if (!recortado && visible(el)) desbordan.push({ que: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''), izquierda: Math.round(r.left), derecha: Math.round(r.right) });
    }
  }

  const raiz = getComputedStyle(document.documentElement);
  const nav = performance.getEntriesByType('navigation')[0];
  const recursos = performance.getEntriesByType('resource');
  return {
    titulo: document.title, descripcion: meta('description'), viewport: meta('viewport'), robots: meta('robots'),
    lang: document.documentElement.getAttribute('lang'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null,
    verificacionGoogle: document.querySelector('meta[name="google-site-verification"]')?.getAttribute('content') || null,
    icono: document.querySelector('link[rel~="icon"]')?.href || null,
    iconoApple: document.querySelector('link[rel="apple-touch-icon"]')?.href || null,
    h1: q('h1').map(txt), niveles: q('h1,h2,h3,h4,h5,h6').map(h => Number(h.tagName[1])),
    og: { title: prop('og:title'), description: prop('og:description'), url: prop('og:url'), image: prop('og:image') },
    jsonld: q('script[type="application/ld+json"]').map(s => s.textContent),
    textoVisible: document.body.innerText,
    atributos: q('*').flatMap(el => [...el.attributes].map(a => a.value)).join('\n'),
    enlaces: q('a').map(a => ({ href: a.getAttribute('href'), abs: a.href, texto: txt(a).slice(0, 40) })),
    imagenes: q('img').map(i => ({
      src: i.currentSrc || i.src, attrSrc: i.getAttribute('src'), alt: i.getAttribute('alt'),
      w: i.getAttribute('width'), h: i.getAttribute('height'), loading: i.getAttribute('loading'),
      completa: i.complete, natW: i.naturalWidth, natH: i.naturalHeight,
      rendW: Math.round(i.getBoundingClientRect().width), arriba: Math.round(i.getBoundingClientRect().top + scrollY),
      oculta: !visible(i),
    })),
    formularios: q('form').map(f => ({ marcado: f.hasAttribute('data-formulario'), trampa: !!f.querySelector('[data-trampa]'), campos: f.elements.length })),
    validaTelefono: typeof window.SITIO_FORM?.validaTelefono === 'function',
    emojisIcono: q('body *').filter(el => visible(el) && /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test((el.textContent || '').trim()) && el.children.length === 0).map(el => el.textContent.trim()),
    malContraste, medidos, sinMedir, chicos, sinEtiqueta, sinNombre, desbordan,
    anchoPagina: document.documentElement.scrollWidth, anchoVentana: vw,
    primario: raiz.getPropertyValue('--primario').trim(),
    fuenteH1: q('h1')[0] ? getComputedStyle(q('h1')[0]).fontFamily : null,
    fuenteCuerpo: getComputedStyle(document.body).fontFamily,
    fuentesCargadas: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '')),
    pesoInicial: (nav?.encodedBodySize || 0) + recursos.filter(r => r.startTime < 3000).reduce((s, r) => s + (r.encodedBodySize || r.transferSize || 0), 0),
    pedidos: recursos.length + 1,
    bloqueantesAjenos: q('head script[src]').filter(s => !s.async && !s.defer && s.type !== 'module' && new URL(s.src).origin !== location.origin).map(s => s.src),
  };
})()`;

// ─────────────────────────────────────────── las comprobaciones
// Cada una regresa true (bien), un texto (falla: qué encontró) o { aviso } (no detiene, pero se dice).
function comprobaciones(ctx) {
  const { negocio, pagina, base, vivo } = ctx;
  const n = negocio;
  const dominio = (n.dominio || '').replace(/\/$/, '');
  const esInicio = pagina.ruta === '/';
  return [
    ['basico', 'titulo', 'La pestaña tiene título, sin PENDIENTE', h => {
      if (!h.titulo) return 'no hay <title>';
      if (/PENDIENTE/.test(h.titulo)) return `dice "${h.titulo}"`;
      // Google no da un límite oficial: corta por el ancho de la pantalla. Más de ~65 suele verse cortado en el celular.
      if (h.titulo.length > 65) return { aviso: `mide ${h.titulo.length} caracteres: en el celular puede verse cortado` };
      return true;
    }],
    ['basico', 'descripcion', 'Tiene descripción para Google', h => {
      if (!h.descripcion) return 'no hay <meta name="description">';
      if (/PENDIENTE/.test(h.descripcion)) return 'está en PENDIENTE';
      if (!pagina.indexar) return true;   // a una página que no sale en Google no se le mide el largo
      // Google tampoco da un largo oficial; esto es la recomendación del kit para que se lea completa.
      if (h.descripcion.length < 50 || h.descripcion.length > 170) return { aviso: `mide ${h.descripcion.length} caracteres (el kit recomienda 50 a 170)` };
      return true;
    }],
    ['google', 'titulo_unico', 'Su título no se repite en otra página (Google pide uno distinto por página)', h => {
      if (!pagina.indexar) return true;
      const igual = ctx.paginas.filter(p => p.ruta !== pagina.ruta && p.indexar && (p.titulo || '').trim() === (h.titulo || '').trim());
      return igual.length ? `es el mismo título que ${igual.map(p => p.ruta).join(', ')}` : true;
    }],
    ['google', 'descripcion_unica', 'Su descripción no se repite en otra página', h => {
      if (!pagina.indexar) return true;
      const igual = ctx.paginas.filter(p => p.ruta !== pagina.ruta && p.indexar && (p.descripcion || '').trim() === (h.descripcion || '').trim());
      return igual.length ? { aviso: `es la misma descripción que ${igual.map(p => p.ruta).join(', ')} (escribe una propia para cada página)` } : true;
    }],
    ['google', 'verificacion_google', 'Search Console puede verificar el sitio (la etiqueta va en el inicio)', h => {
      const codigo = String(n.google?.verificacion || '').trim();
      if (!esInicio || !codigo) return true;
      return h.verificacionGoogle === codigo || (h.verificacionGoogle ? `la etiqueta dice "${h.verificacionGoogle}" y negocio.json dice "${codigo}"` : 'falta <meta name="google-site-verification"> en el inicio');
    }],
    ['basico', 'viewport', 'Se adapta al celular (meta viewport)', h => /width=device-width/.test(h.viewport || '') || `viewport: ${h.viewport}`],
    ['basico', 'idioma', 'Dice en qué idioma está (lang)', h => Boolean(h.lang) || 'falta lang en <html>'],
    ['basico', 'canonical', 'Dirección oficial (canonical) completa y correcta', h => {
      if (!h.canonical) return 'falta <link rel="canonical">';
      const esperada = dominio + pagina.ruta;
      if (h.canonical !== esperada) return `dice "${h.canonical}" y debería ser "${esperada}"`;
      return true;
    }],
    ['basico', 'un_h1', 'Exactamente un título principal (h1)', h => h.h1.length === 1 && h.h1[0] ? true : `hay ${h.h1.length} h1` + (h.h1.length === 1 ? ' vacío' : '')],
    ['basico', 'encabezados', 'Los subtítulos van en orden (sin saltar de h2 a h4)', h => {
      const saltos = h.niveles.filter((x, i) => i > 0 && x > h.niveles[i - 1] + 1);
      return saltos.length ? { aviso: `${saltos.length} salto(s) de nivel` } : true;
    }],
    ['basico', 'robots', 'Le dice bien a Google si la indexa o no', h => {
      const quiere = pagina.indexar ? 'index' : 'noindex';
      if (!h.robots) return 'falta <meta name="robots">';
      if (pagina.indexar && /noindex/.test(h.robots)) return `esta página debe salir en Google y dice "${h.robots}"`;
      if (!pagina.indexar && !/noindex/.test(h.robots)) return `esta página NO debe salir en Google y dice "${h.robots}"`;
      return h.robots.includes(quiere) || `dice "${h.robots}"`;
    }],
    ['basico', 'iconos', 'Tiene ícono de pestaña y de celular, y cargan', async h => {
      if (!h.icono) return 'falta <link rel="icon">';
      if (!h.iconoApple) return 'falta <link rel="apple-touch-icon">';
      for (const u of [h.icono, h.iconoApple]) { const r = await fetch(u); if (!r.ok) return `${u} → ${r.status}`; }
      return true;
    }],
    ['compartir', 'social', 'Se ve bien al compartirla (título, texto e imagen 1200×630)', async h => {
      for (const k of ['title', 'description', 'url', 'image']) if (!h.og[k]) return `falta og:${k}`;
      if (!/^https:\/\//.test(h.og.image)) return `og:image debe ser una dirección completa con https: "${h.og.image}"`;
      const local = base + new URL(h.og.image).pathname;
      const r = await fetch(vivo ? h.og.image : local);
      if (!r.ok) return `la imagen ${h.og.image} → ${r.status}`;
      const datos = Buffer.from(await r.arrayBuffer());
      const dim = medidasJpeg(datos);
      if (dim && (dim.w !== 1200 || dim.h !== 630)) return `la imagen mide ${dim.w}×${dim.h}`;
      return true;
    }],
    ['google', 'datos_estructurados', 'Google entiende qué es el negocio (schema.org)', h => {
      if (!esInicio) return true;
      if (!h.jsonld.length) return 'la página de inicio no trae datos estructurados';
      let datos;
      try { datos = JSON.parse(h.jsonld[0]); } catch (e) { return 'el JSON-LD está roto: ' + e.message; }
      const grafo = datos['@graph'] || [datos];
      const negocioLd = grafo.find(x => x['@type'] && x['@type'] !== 'WebSite');
      if (!negocioLd) return 'no hay un nodo del negocio';
      if (negocioLd.name !== n.nombre) return `el nombre dice "${negocioLd.name}" y negocio.json dice "${n.nombre}"`;
      if (n.telefono && !soloDigitos(negocioLd.telephone).endsWith(soloDigitos(n.telefono).slice(-8))) return `el teléfono dice "${negocioLd.telephone}"`;
      if (negocioLd.telephone && !String(negocioLd.telephone).startsWith('+')) return `el teléfono va sin código del país ("${negocioLd.telephone}"); Google lo pide con él`;
      // Para un negocio local, Google pide nombre Y dirección.
      const d = n.direccion || {};
      if (/LocalBusiness|Store|Restaurant|Bakery|School|Clinic|Office|Shop|Service/i.test(String(negocioLd['@type'])) && d.calle && !/PENDIENTE/.test(d.calle)) {
        const a = negocioLd.address || {};
        if (!a.streetAddress || !a.addressLocality) return 'a los datos del negocio les falta la dirección (Google la pide para un negocio local)';
      }
      return true;
    }],
    ['google', 'sitemap', 'El mapa del sitio (sitemap.xml) tiene todas las páginas, y solo esas', async () => {
      if (!esInicio) return true;
      const r = await fetch(base + '/sitemap.xml');
      if (!r.ok) return `/sitemap.xml → ${r.status}`;
      const xml = await r.text();
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
      const deben = ctx.paginas.filter(p => p.indexar).map(p => dominio + p.ruta);
      const faltan = deben.filter(u => !locs.includes(u));
      const sobran = locs.filter(u => !deben.includes(u));
      if (faltan.length) return `le faltan: ${faltan.join(', ')}`;
      if (sobran.length) return `le sobran: ${sobran.join(', ')}`;
      return true;
    }],
    ['google', 'robots_txt', 'robots.txt existe y apunta al sitemap', async () => {
      if (!esInicio) return true;
      const r = await fetch(base + '/robots.txt');
      if (!r.ok) return `/robots.txt → ${r.status}`;
      const t = await r.text();
      if (n.indexar === false) return /Disallow:\s*\/\s*$/m.test(t) || 'el sitio no se indexa y robots.txt no lo prohíbe';
      if (/Disallow:\s*\/\s*$/m.test(t)) return 'robots.txt prohíbe la entrada a Google';
      return /Sitemap:\s*https:\/\//.test(t) || 'no dice dónde está el sitemap';
    }],
    ['contenido', 'sin_pendientes', 'No quedó ningún PENDIENTE', h => {
      const enTexto = (h.textoVisible.match(/PENDIENTE/g) || []).length;
      const enAtributos = (h.atributos.match(/PENDIENTE/g) || []).length;
      return enTexto + enAtributos === 0 || `quedan ${enTexto} a la vista y ${enAtributos} en atributos`;
    }],
    ['contenido', 'sin_llaves', 'No quedó ningún {{dato}} sin llenar', () => {
      const m = ctx.fuente.match(/\{\{\{?\s*[a-z0-9_.]+\s*\}?\}\}/gi) || [];
      return m.length === 0 || `quedan: ${[...new Set(m)].join(' ')}`;
    }],
    ['contenido', 'sin_relleno', 'No quedó texto de relleno (lorem ipsum, "texto de ejemplo")', h => {
      const m = /lorem ipsum|texto de ejemplo|tu texto aqu[ií]|xxxx/i.exec(h.textoVisible);
      return !m || `dice "${m[0]}"`;
    }],
    ['contenido', 'enlaces_con_destino', 'Todos los enlaces llevan a algún lado', h => {
      const malos = h.enlaces.filter(a => !a.href || a.href === '#' || /^javascript:/i.test(a.href) || /PENDIENTE/.test(a.href));
      return malos.length === 0 || `sin destino: ${malos.map(a => `"${a.texto || a.href}"`).join(', ')}`;
    }],
    ['contenido', 'enlaces_internos', 'Los enlaces internos abren (sin 404)', async h => {
      const rotos = [];
      const vistos = new Set();
      for (const a of h.enlaces) {
        if (!a.abs || vistos.has(a.abs)) continue;
        vistos.add(a.abs);
        let u;
        try { u = new URL(a.abs); } catch { rotos.push(a.href); continue; }
        if (u.origin !== new URL(ctx.urlPagina).origin) continue;
        if (u.hash && u.pathname === new URL(ctx.urlPagina).pathname) {
          if (!ctx.ids.includes(decodeURIComponent(u.hash.slice(1)))) rotos.push(`${a.href} (no hay ningún id="${u.hash.slice(1)}")`);
          continue;
        }
        const r = await fetch(u.origin + u.pathname, { redirect: 'follow' });
        if (!r.ok) rotos.push(`${a.href} → ${r.status}`);
      }
      return rotos.length === 0 || rotos.join(' · ');
    }],
    ['contenido', 'datos_iguales', 'Teléfono, WhatsApp y correo son los de negocio.json en TODOS lados', h => {
      const malos = [];
      for (const a of h.enlaces) {
        const href = a.href || '';
        if (/^tel:/i.test(href) && n.telefono && soloDigitos(href) !== soloDigitos(n.telefono)) malos.push(`tel: ${href}`);
        if (/wa\.me\/|api\.whatsapp\.com/i.test(href) && n.whatsapp && !href.includes(String(n.whatsapp))) malos.push(`WhatsApp: ${href}`);
        const correos = [n.correo, n.legal?.correo_privacidad].filter(Boolean).map(x => x.toLowerCase());
        if (/^mailto:/i.test(href) && correos.length && !correos.includes(href.replace(/^mailto:/i, '').split('?')[0].toLowerCase())) malos.push(`correo: ${href}`);
      }
      return malos.length === 0 || `no coinciden con negocio.json → ${malos.join(' · ')}`;
    }],
    ['contenido', 'whatsapp_bien', 'Los enlaces de WhatsApp están bien formados', h => {
      const malos = h.enlaces.filter(a => /wa\.me/i.test(a.href || '') && !/^https:\/\/wa\.me\/\d{10,15}(\?text=[^\s]*)?$/.test(a.href));
      return malos.length === 0 || malos.map(a => a.href).join(' · ');
    }],
    ['imagenes', 'alt', 'Todas las imágenes tienen descripción (alt)', h => {
      const sin = h.imagenes.filter(i => i.alt === null);
      return sin.length === 0 || `${sin.length} sin alt: ${sin.map(i => i.attrSrc).slice(0, 3).join(', ')}`;
    }],
    ['imagenes', 'cargan', 'Todas las imágenes cargan', h => {
      const rotas = h.imagenes.filter(i => !i.oculta && (!i.completa || i.natW === 0));
      return rotas.length === 0 || `no cargan: ${rotas.map(i => i.attrSrc).join(', ')}`;
    }],
    ['imagenes', 'ancho_alto', 'Todas llevan ancho y alto (la página no brinca al cargar)', h => {
      const sin = h.imagenes.filter(i => !i.w || !i.h);
      return sin.length === 0 || `${sin.length} sin width/height: ${sin.map(i => i.attrSrc).slice(0, 3).join(', ')}`;
    }],
    ['imagenes', 'propias', 'Ninguna imagen viene de un servidor ajeno', h => {
      const ajenas = h.imagenes.filter(i => /^https?:\/\//.test(i.attrSrc || '') && new URL(i.attrSrc).origin !== new URL(ctx.urlPagina).origin);
      return ajenas.length === 0 || `ajenas: ${ajenas.map(i => i.attrSrc).join(', ')}`;
    }],
    ['imagenes', 'tamano', 'Ninguna imagen es mucho más grande de lo que se muestra', h => {
      // Un SVG es dibujo, no pesa por su tamaño: no se cuenta.
      const grandes = h.imagenes.filter(i => !i.oculta && i.rendW > 0 && i.natW > i.rendW * 2 * 2.5 && !/\.svg(\?|$)/i.test(i.attrSrc || ''));
      return grandes.length === 0 || { aviso: grandes.map(i => `${i.attrSrc} (${i.natW}px para ${i.rendW}px)`).join(', ') };
    }],
    ['imagenes', 'la_primera_no_espera', 'La imagen de arriba carga de inmediato (no perezosa)', h => {
      const arriba = h.imagenes.filter(i => !i.oculta && i.arriba < 700 && i.rendW > 200);
      const perezosas = arriba.filter(i => i.loading === 'lazy');
      return perezosas.length === 0 || `se ve al abrir pero carga perezosa: ${perezosas.map(i => i.attrSrc).join(', ')} ` +
        '(en paginas/, ponle data-inmediata a esa <img>)';
    }],
    ['accesible', 'contraste', 'Todo el texto se lee (contraste suficiente)', h => {
      if (!h.malContraste.length) return true;
      return `${h.malContraste.length} texto(s) con poco contraste: ` +
        h.malContraste.slice(0, 4).map(x => `"${x.texto}" ${x.contraste}:1 (mínimo ${x.minimo})`).join(' · ');
    }],
    ['accesible', 'etiquetas', 'Cada campo del formulario tiene su etiqueta', h => h.sinEtiqueta.length === 0 || `sin etiqueta: ${h.sinEtiqueta.join(', ')}`],
    ['accesible', 'nombres', 'Cada botón y enlace dice qué hace', h => h.sinNombre.length === 0 || `sin nombre: ${h.sinNombre.slice(0, 3).join(' · ')}`],
    ['accesible', 'toque', 'Lo que se toca mide al menos 24×24 en el celular', h => h.chicos.length === 0 || `chicos: ${h.chicos.slice(0, 5).map(c => `${c.que} ${c.ancho}×${c.alto}`).join(' · ')}`],
    ['accesible', 'foco', 'Con el teclado se ve dónde estás (foco visible)', () => ctx.focoInvisible.length === 0 || `sin foco visible: ${ctx.focoInvisible.slice(0, 3).join(' · ')}`],
    ['accesible', 'menos_movimiento', 'Respeta a quien pidió "menos movimiento"', () => ctx.animacionesConReduce.length === 0 || `siguen moviéndose: ${ctx.animacionesConReduce.slice(0, 3).join(' · ')}`],
    ['marca', 'color_de_marca', 'El color principal es el de negocio.json', h => (h.primario || '').toLowerCase() === (n.marca?.primario || '').toLowerCase() || `--primario vale "${h.primario}" y negocio.json dice "${n.marca?.primario}"`],
    ['marca', 'tipografias', 'Las tipografías de la marca están cargadas Y en uso', h => {
      const problemas = [];
      const ft = n.marca?.fuente_titulos || n.marca?.fuente_texto, fx = n.marca?.fuente_texto;
      const primera = f => (f || '').split(',')[0].replace(/["']/g, '').trim();
      // Estilo apple: la letra de Apple va primero (ya viene en Mac, iPhone y iPad) y la de la marca queda de respaldo
      // para Windows y Android. En una Mac la de respaldo no se baja porque no hace falta: eso está bien.
      if (n.marca?.estilo === 'apple') {
        const pilaH1 = h.fuenteH1 || '', pila = h.fuenteCuerpo || '';
        if (!/-apple-system/.test(pilaH1) || !/-apple-system/.test(pila)) problemas.push('el estilo apple no está usando la letra de Apple');
        for (const f of [ft, fx].filter(Boolean)) if (!pilaH1.includes(f) || !pila.includes(f)) problemas.push(`"${f}" no quedó de respaldo para Windows y Android`);
        return problemas.length === 0 || problemas.join(' · ');
      }
      if (ft && h.fuenteH1 && primera(h.fuenteH1) !== ft) problemas.push(`el h1 usa "${primera(h.fuenteH1)}" en vez de "${ft}"`);
      if (fx && primera(h.fuenteCuerpo) !== fx) problemas.push(`el texto usa "${primera(h.fuenteCuerpo)}" en vez de "${fx}"`);
      for (const f of [ft, fx].filter(Boolean)) if (!h.fuentesCargadas.includes(f)) problemas.push(`"${f}" no se cargó`);
      return problemas.length === 0 || problemas.join(' · ');
    }],
    ['funciona', 'sin_errores', 'Sin errores de JavaScript ni archivos que no cargan', () => ctx.erroresJs.length === 0 || ctx.erroresJs.slice(0, 4).join(' · ')],
    ['funciona', 'formulario', 'El formulario acepta teléfonos de 22 países (y rechaza basura)', h => {
      if (!h.formularios.length) return true;
      if (!h.formularios.every(f => f.marcado)) return { aviso: 'hay un formulario que no es el del kit: pruébalo a mano con teléfonos de varios países' };
      if (!h.formularios.every(f => f.trampa)) return 'al formulario le falta la trampa contra robots (campo data-trampa)';
      if (!h.validaTelefono) return 'el formulario no expone SITIO_FORM.validaTelefono';
      if (ctx.telefonosRechazados.length) return `rechaza teléfonos buenos: ${ctx.telefonosRechazados.join(' · ')}`;
      if (ctx.basuraAceptada.length) return `acepta como teléfono: ${ctx.basuraAceptada.map(x => `"${x}"`).join(', ')}`;
      return true;
    }],
    ['funciona', 'sin_desborde', 'En un celular (390 px) nada se sale por la derecha', h => {
      if (h.anchoPagina > h.anchoVentana + 1) return `la página mide ${h.anchoPagina}px en una pantalla de ${h.anchoVentana}px` + (h.desbordan.length ? ': ' + h.desbordan.slice(0, 3).map(d => `${d.que} (${d.izquierda}→${d.derecha})`).join(', ') : '');
      return h.desbordan.length === 0 || `se salen: ${h.desbordan.slice(0, 3).map(d => `${d.que} (${d.izquierda}→${d.derecha})`).join(', ')}`;
    }],
    ['sello', 'sin_cara_de_ia', 'No tiene "cara de IA" (emojis de ícono, frases genéricas)', h => {
      const senales = [];
      if (h.emojisIcono.length) senales.push(`${h.emojisIcono.length} emoji(s) usados como ícono (${[...new Set(h.emojisIcono)].slice(0, 5).join(' ')}): mejor íconos SVG propios`);
      const frases = h.textoVisible.match(/siguiente nivel|a otro nivel|soluciones innovadoras|en el mundo actual|en la era digital|desbloquea|potencia tu|potenciar tu|eleva tu|sin esfuerzo|transforma tu (negocio|vida|empresa)|experiencia (única|inigualable)|calidad excepcional|revoluciona/gi) || [];
      if (frases.length) senales.push(`frases genéricas: "${[...new Set(frases.map(f => f.toLowerCase()))].join('", "')}"`);
      const guiones = (h.textoVisible.match(/—/g) || []).length;
      if (guiones > 3) senales.push(`${guiones} guiones largos (—) en el texto`);
      return senales.length ? { aviso: senales.join(' · ') + ' (biblia, sección 3b)' } : true;
    }],
    ['peso', 'ligera', 'Pesa poco al abrir (menos de 1.5 MB)', h => h.pesoInicial <= 1.5 * 1048576 || `pesa ${kb(h.pesoInicial)} al abrir`],
    ['peso', 'sin_bloqueos', 'Ningún script ajeno detiene la carga', h => h.bloqueantesAjenos.length === 0 || `bloquean: ${h.bloqueantesAjenos.join(', ')}`],
  ];
}

// Ancho y alto de un JPEG (para la imagen de compartir), sin instalar nada.
function medidasJpeg(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xFF) return null;
    const marca = b[i + 1], largo = b.readUInt16BE(i + 2);
    if ((marca >= 0xC0 && marca <= 0xC3) || (marca >= 0xC5 && marca <= 0xC7) || (marca >= 0xC9 && marca <= 0xCB) || (marca >= 0xCD && marca <= 0xCF)) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + largo;
  }
  return null;
}

// ─────────────────────────────────────────── revisar un sitio (lo usan la terminal y rompe.mjs)
export async function revisarSitio(carpeta, { vivo = false, carpetaSalida, soloPaginas = null } = {}) {
  const negocio = leeJson(join(carpeta, 'negocio.json'));
  const construccion = join(carpeta, '.construccion.json');
  if (!existsSync(construccion)) throw new Error('Primero construye el sitio: ./kit.cmd construir ' + basename(carpeta));
  const { paginas } = leeJson(construccion);
  let srv = null;
  let base;
  if (vivo) {
    if (!negocio.dominio || negocio.dominio === 'PENDIENTE') throw new Error('negocio.json no tiene dominio: no hay nada publicado que revisar.');
    base = negocio.dominio.replace(/\/$/, '');
  } else {
    srv = await servir(carpetaSalida || join(carpeta, 'salida'));
    base = srv.url;
  }
  const { pestana, cerrar } = await abrirNavegador();
  const resultados = [];
  try {
    await pestana.manda('Network.enable');
    if (vivo) await pestana.bloquea(['*facebook.com*', '*facebook.net*', '*googletagmanager.com*', '*google-analytics.com*']);
    let erroresJs = [];
    pestana.on('Runtime.exceptionThrown', p => erroresJs.push('error: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n')[0]));
    pestana.on('Runtime.consoleAPICalled', p => { if (p.type === 'error') erroresJs.push('consola: ' + p.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 120)); });
    pestana.on('Network.responseReceived', p => {
      const u = p.response.url;
      if (p.response.status >= 400 && u.startsWith(base) && !u.includes('/__no-existe')) erroresJs.push(`${p.response.status}: ${u.replace(base, '')}`);
    });
    pestana.on('Network.loadingFailed', p => { if (!p.canceled && !/ERR_BLOCKED_BY_CLIENT/.test(p.errorText)) erroresJs.push(`no cargó: ${p.errorText}`); });

    for (const pagina of paginas) {
      if (soloPaginas && !soloPaginas.includes(pagina.ruta)) continue;
      const urlPagina = base + pagina.ruta;
      erroresJs = [];
      // Pasada 1: como celular normal, con movimiento. Se baja toda la página para que carguen las perezosas.
      await pestana.menosMovimiento(false);
      await pestana.pantalla({ ancho: 390, alto: 844, movil: true, escala: 2 });
      await pestana.ir(urlPagina + (vivo ? `?revision=${Date.now()}` : ''), { respiro: 600 });
      await pestana.evalua(`(async () => { const paso = innerHeight / 2; for (let y = 0; y <= document.documentElement.scrollHeight; y += paso) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 120)); } scrollTo({ top: 0, behavior: 'instant' }); await new Promise(r => setTimeout(r, 400)); })()`);
      // Que terminen de bajar las imágenes que ya se pidieron (máximo 6 s), para no confundir "lenta" con "rota".
      await pestana.evalua(`Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); setTimeout(r, 6000); })))`);
      await esperar(300);
      const hechos = await pestana.evalua(HECHOS);
      const ids = await pestana.evalua(`[...document.querySelectorAll('[id]')].map(e => e.id)`);

      // El formulario: 22 países deben pasar y la basura no.
      let telefonosRechazados = [], basuraAceptada = [];
      if (hechos.validaTelefono) {
        const r = await pestana.evalua(`({ buenos: ${JSON.stringify(TELEFONOS_VALIDOS)}.filter(t => !SITIO_FORM.validaTelefono(t)),
          malos: ${JSON.stringify(TELEFONOS_INVALIDOS)}.filter(t => SITIO_FORM.validaTelefono(t)) })`);
        telefonosRechazados = r.buenos; basuraAceptada = r.malos;
      }

      // El foco con teclado: Tab de verdad, y se compara cómo se ve el elemento con foco y sin foco.
      const focoInvisible = [];
      await pestana.evalua('document.activeElement && document.activeElement.blur(); scrollTo(0, 0)');
      for (let i = 0; i < 6; i++) {
        await pestana.manda('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await pestana.manda('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await esperar(60);
        const r = await pestana.evalua(`(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const foto = () => { const c = getComputedStyle(el); return [c.outlineStyle + c.outlineWidth + c.outlineColor, c.boxShadow, c.backgroundColor, c.borderColor, c.textDecorationLine, c.color].join('|'); };
          const con = foto(); el.blur(); const sin = foto(); el.focus();
          return { igual: con === sin, que: el.tagName.toLowerCase() + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + '"' };
        })()`);
        if (r && r.igual) focoInvisible.push(r.que);
      }

      // Pasada 2: con "menos movimiento". Nada debe seguir animándose.
      await pestana.menosMovimiento(true);
      await pestana.ir(urlPagina + (vivo ? `?revision=${Date.now()}` : ''), { respiro: 1500 });
      const animacionesConReduce = await pestana.evalua(`document.getAnimations().filter(a => a.playState === 'running').map(a => (a.animationName || a.transitionProperty || 'animación') + ' en ' + (a.effect?.target?.tagName || '?').toLowerCase() + (a.effect?.target?.className && typeof a.effect.target.className === 'string' ? '.' + a.effect.target.className.split(' ')[0] : ''))`);
      // El contraste se mide con todo ya visible (sin animaciones a medias).
      const hechosQuietos = await pestana.evalua(HECHOS);
      hechos.malContraste = hechosQuietos.malContraste;
      hechos.medidos = hechosQuietos.medidos;

      const fuente = await (await fetch(urlPagina)).text();
      const ctx = { negocio, pagina, base, vivo, paginas, urlPagina, ids, fuente, erroresJs: [...new Set(erroresJs)], telefonosRechazados, basuraAceptada, focoInvisible, animacionesConReduce };
      for (const [grupo, id, nombre, prueba] of comprobaciones(ctx)) {
        let r;
        try { r = await prueba(hechos); } catch (e) { r = 'la comprobación tronó: ' + e.message; }
        const estado = r === true ? 'bien' : (r && typeof r === 'object' && r.aviso) ? 'aviso' : 'mal';
        resultados.push({ pagina: pagina.ruta, grupo, id, nombre, estado, detalle: estado === 'bien' ? '' : (r.aviso || String(r)) });
      }
    }
  } finally {
    await cerrar();
    if (srv) await srv.cerrar();
  }
  return { base, resultados };
}

function imprime({ base, resultados }) {
  const porPagina = new Map();
  for (const r of resultados) { if (!porPagina.has(r.pagina)) porPagina.set(r.pagina, []); porPagina.get(r.pagina).push(r); }
  for (const [pagina, lista] of porPagina) {
    console.log(`\n── ${pagina}  (${base}${pagina})`);
    for (const r of lista) {
      const icono = r.estado === 'bien' ? '✅' : r.estado === 'aviso' ? '⚠️ ' : '❌';
      if (r.estado === 'bien') console.log(`  ${icono} ${r.nombre}`);
      else console.log(`  ${icono} ${r.nombre}\n       → ${r.detalle}`);
    }
  }
  const mal = resultados.filter(r => r.estado === 'mal');
  const avisos = resultados.filter(r => r.estado === 'aviso');
  const bien = resultados.filter(r => r.estado === 'bien');
  console.log('\n' + '─'.repeat(60));
  if (!mal.length) console.log(`TODO EN VERDE · ${bien.length} comprobaciones en ${porPagina.size} página(s)` + (avisos.length ? ` · ${avisos.length} aviso(s)` : ''));
  else {
    console.log(`${mal.length} EN ROJO (de ${resultados.length}):`);
    for (const r of mal) console.log(`  ✗ ${r.pagina} · ${r.nombre}`);
  }
  return mal.length;
}

// ─────────────────────────────────────────── desde la terminal
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { opciones, sueltos } = argumentos();
  try {
    const carpeta = carpetaDelSitio(sueltos[0]);
    const r = await revisarSitio(carpeta, { vivo: Boolean(opciones.vivo) });
    const rojos = imprime(r);
    if (opciones.json) {
      mkdirSync(join(carpeta, 'revision'), { recursive: true });
      writeFileSync(join(carpeta, 'revision', 'revision.json'), JSON.stringify(r, null, 1));
    }
    process.exit(rojos ? 1 : 0);
  } catch (e) {
    console.error('❌ ' + e.message);
    process.exit(2);
  }
}
