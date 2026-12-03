#!/usr/bin/env node
// construir.mjs — genera el sitio listo para publicar, en sitios/<nombre>/salida/.
//
//   ./kit.cmd construir <sitio> [--borrador]
//
//   --borrador   construye aunque queden textos en PENDIENTE (para verlo en tu compu, nunca para publicar)
//
// De dónde sale cada cosa:
//   negocio.json      los datos del negocio (nombre, teléfono, WhatsApp, horarios, colores…). Una sola fuente.
//   paginas/*.html    cada página. Usan {{dato}} para los datos del negocio y <!-- incluir: menu --> para las partes.
//   partes/*.html     lo que se repite: cabeza, menú, pie.
//   estilos/*.css     el diseño.   js/*.js   el movimiento y el formulario.
//   imagenes/         las fotos ORIGINALES. Aquí se optimizan solas.
//   archivos/         descargables (un PDF, un video): se copian tal cual.
//
// La regla de oro: el sitio se GENERA. Nunca se edita a mano lo que está en salida/ ni lo que está en el servidor:
// se pierde en la siguiente construcción.
import { readFileSync, writeFileSync, existsSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { argumentos, carpetaDelSitio, archivosDe, asegura, borraDentroDe, md5, huella, escapaHtml, kb } from './lib/util.mjs';
import { cargaNegocio, datosEstructurados } from './lib/negocio.mjs';
import { abrirTaller } from './lib/imagenes.mjs';
import { alojarFuentes } from './lib/fuentes.mjs';
import { htaccess, nginxConf, dockerfile } from './lib/servidores.mjs';
import { tokensDeColor } from './lib/color.mjs';

const VERSION_CONSTRUCTOR = '1.0.0';
const ANCHOS = [480, 960, 1600];
const LIMITE_CSS_EN_LINEA = 40 * 1024;
const PILA_TEXTO = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const inicio = Date.now();
const { opciones, sueltos } = argumentos();
let carpeta;
try { carpeta = carpetaDelSitio(sueltos[0]); } catch (e) { console.error('❌ ' + e.message); process.exit(2); }
const borrador = Boolean(opciones.borrador);
const SALIDA = join(carpeta, 'salida');
const CACHE = join(carpeta, '.cache');
const errores = [];
const avisos = [];
const salida = new Map();            // ruta en salida/ → Buffer
const pon = (ruta, datos) => salida.set(ruta, Buffer.isBuffer(datos) ? datos : Buffer.from(datos, 'utf8'));

const negocio = cargaNegocio(carpeta);
errores.push(...negocio.errores);
avisos.push(...negocio.avisos);
const { n, v } = negocio;
const dominio = negocio.dominio;
if (errores.length) termina();

// ───────────────────────────────────────────── utilidades de texto
function atributos(etiqueta) {
  const attrs = [];
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const cuerpo = etiqueta.replace(/^<\s*[a-z0-9-]+/i, '').replace(/\/?>$/, '');
  let m;
  while ((m = re.exec(cuerpo))) attrs.push([m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? null]);
  return attrs;
}
const arma = (nombre, attrs) => '<' + nombre + attrs.map(([k, val]) => val === null ? ` ${k}` : ` ${k}="${String(val).replace(/"/g, '&quot;')}"`).join('') + '>';
const obtiene = (attrs, k) => (attrs.find(a => a[0] === k) || [])[1];
const quita = (attrs, ...ks) => attrs.filter(a => !ks.includes(a[0]));
const pon_attr = (attrs, k, val) => { const f = attrs.filter(a => a[0] !== k); f.push([k, val]); return f; };

function valor(ruta, vars) {
  let x = vars;
  for (const p of ruta.split('.')) { if (x == null) return undefined; x = x[p]; }
  return x;
}

function lineaDe(texto, indice) { return texto.slice(0, indice).split('\n').length; }

// ───────────────────────────────────────────── 1. páginas
const PAGINAS = join(carpeta, 'paginas');
const PARTES = join(carpeta, 'partes');
const listaPaginas = archivosDe(PAGINAS).filter(r => r.endsWith('.html'));
if (!listaPaginas.length) { errores.push('No hay páginas en paginas/. Mínimo va paginas/index.html.'); termina(); }
if (!listaPaginas.includes('index.html')) errores.push('Falta paginas/index.html (la página de inicio).');

function urlDe(rel) {
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel.replace(/\.html$/, '');
}

function incluye(texto, origen, profundidad = 0) {
  if (profundidad > 6) { errores.push(`${origen}: demasiados "incluir" anidados (¿una parte se incluye a sí misma?).`); return texto; }
  return texto.replace(/<!--\s*incluir:\s*([a-z0-9_-]+)\s*-->/gi, (_, nombre) => {
    const archivo = join(PARTES, nombre + '.html');
    if (!existsSync(archivo)) { errores.push(`${origen}: pide incluir "${nombre}" pero no existe partes/${nombre}.html.`); return ''; }
    return incluye(readFileSync(archivo, 'utf8'), `partes/${nombre}.html`, profundidad + 1);
  });
}

const paginas = listaPaginas.map(rel => {
  let texto = readFileSync(join(PAGINAS, rel), 'utf8');
  const meta = {};
  const bloque = /^\s*<!--\s*pagina\s*\n([\s\S]*?)-->\s*/i.exec(texto);
  if (bloque) {
    for (const linea of bloque[1].split('\n')) {
      const m = /^\s*([a-z_]+)\s*:\s*(.*?)\s*$/i.exec(linea);
      if (m) meta[m[1].toLowerCase()] = m[2];
    }
    texto = texto.slice(bloque[0].length);
  } else {
    errores.push(`paginas/${rel}: falta el bloque <!-- pagina … --> con titulo y descripcion al principio.`);
  }
  const ruta = urlDe(rel);
  const es404 = rel === '404.html';
  const indexar = !es404 && n.indexar !== false && !/^no$/i.test(meta.indexar || '');
  // El título y la descripción también pueden usar datos del negocio: "Aviso de privacidad · {{nombre}}".
  const rellena = t => String(t || '').replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (todo, k) => {
    const x = valor(k, v);
    if (x === undefined || x === null || typeof x === 'object') { errores.push(`paginas/${rel}: {{${k}}} del bloque pagina no existe en negocio.json`); return todo; }
    return String(x);
  });
  return {
    rel, ruta, es404, indexar,
    titulo: rellena(meta.titulo), descripcion: rellena(meta.descripcion), imagen_social: meta.imagen_social || '',
    texto: incluye(texto, `paginas/${rel}`),
  };
});

// ───────────────────────────────────────────── 2. imágenes, íconos y fuentes
let taller;
const imagenesHechas = new Map();   // rel → { src, srcset, w, h }
let bytesOriginales = 0, bytesOptimizados = 0, imagenesContadas = 0;

const originalesVistos = new Set();
async function imagen(rel, { anchoMax, unaSola = false } = {}) {
  const clave = rel + '|' + (anchoMax || '') + '|' + unaSola;
  if (imagenesHechas.has(clave)) return imagenesHechas.get(clave);
  const original = join(carpeta, rel);
  if (!existsSync(original)) { errores.push(`No existe la imagen ${rel}.`); return null; }
  const ext = extname(rel).toLowerCase();
  const nombreBase = basename(rel, ext).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'imagen';
  const datosOriginales = readFileSync(original);
  if (!originalesVistos.has(rel)) {
    originalesVistos.add(rel);
    bytesOriginales += datosOriginales.length;
    imagenesContadas++;
  }
  let hecho;
  if (ext === '.svg' || ext === '.gif') {
    const ruta = `img/${nombreBase}.${huella(datosOriginales)}${ext}`;
    pon(ruta, datosOriginales);
    bytesOptimizados += datosOriginales.length;
    let w = null, h = null;
    if (ext === '.svg') {
      const svg = datosOriginales.toString('utf8');
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg);
      if (vb) { w = Math.round(Number(vb[1])); h = Math.round(Number(vb[2])); }
    } else {
      const m = await taller.mide(rel); w = m.W; h = m.H;
    }
    hecho = { src: '/' + ruta, srcset: null, w, h };
  } else if (['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(ext)) {
    const anchos = unaSola ? [anchoMax || 1600] : anchoMax ? ANCHOS.filter(a => a <= anchoMax).concat(anchoMax) : ANCHOS;
    const r = await taller.anchos(rel, [...new Set(anchos)]);
    const piezas = r.salidas.map(s => {
      const ruta = `img/${nombreBase}-${s.w}.${huella(s.datos)}.webp`;
      pon(ruta, s.datos);
      bytesOptimizados += s.datos.length;
      return { ...s, ruta };
    });
    const media = unaSola ? piezas.at(-1) : (piezas.find(p => p.w >= 960) || piezas.at(-1));
    hecho = {
      src: '/' + media.ruta,
      srcset: piezas.length > 1 ? piezas.map(p => `/${p.ruta} ${p.w}w`).join(', ') : null,
      w: piezas.at(-1).w, h: piezas.at(-1).h,
    };
    if (r.W < 960 && !anchoMax) avisos.push(`${rel} mide solo ${r.W}px de ancho: en pantallas grandes se va a ver borrosa.`);
  } else {
    errores.push(`${rel}: no sé optimizar imágenes ${ext}. Usa JPG, PNG, WebP, AVIF, SVG o GIF.`);
    return null;
  }
  imagenesHechas.set(clave, hecho);
  return hecho;
}

// Reescribe <img src="imagenes/…"> en una página: WebP en varios anchos, con ancho y alto, perezosa si va abajo.
async function reescribeImagenes(html, origen) {
  const etiquetas = [...html.matchAll(/<img\b[^>]*>/gi)];
  const hayPrioritaria = etiquetas.some(m => /\sdata-prioridad\b/i.test(m[0]));
  let primera = true;
  let resultado = '';
  let ultimo = 0;
  for (const m of etiquetas) {
    let attrs = atributos(m[0]);
    const src = obtiene(attrs, 'src') || '';
    resultado += html.slice(ultimo, m.index);
    ultimo = m.index + m[0].length;
    if (!src.startsWith('imagenes/')) { resultado += m[0]; primera = false; continue; }
    const anchoMax = Number(obtiene(attrs, 'data-ancho-max')) || undefined;
    const hecho = await imagen(src, { anchoMax });
    if (!hecho) { resultado += m[0]; continue; }
    const prioridad = obtiene(attrs, 'data-prioridad') !== undefined || (!hayPrioritaria && primera);
    const inmediata = obtiene(attrs, 'data-inmediata') !== undefined;
    const tamanos = obtiene(attrs, 'data-tamanos') || '100vw';
    attrs = quita(attrs, 'src', 'srcset', 'sizes', 'width', 'height', 'loading', 'decoding', 'fetchpriority',
      'data-prioridad', 'data-inmediata', 'data-tamanos', 'data-ancho-max');
    attrs.unshift(['src', hecho.src]);
    if (hecho.srcset) { attrs.splice(1, 0, ['srcset', hecho.srcset], ['sizes', tamanos]); }
    if (hecho.w && hecho.h) attrs.push(['width', String(hecho.w)], ['height', String(hecho.h)]);
    // La de arriba: de inmediato y con prioridad. Las que se ven al abrir: de inmediato. Las de abajo: perezosas.
    if (prioridad) attrs.push(['fetchpriority', 'high']);
    else if (inmediata) attrs.push(['decoding', 'async']);
    else attrs.push(['loading', 'lazy'], ['decoding', 'async']);
    resultado += arma('img', attrs);
    primera = false;
  }
  resultado += html.slice(ultimo);
  return resultado;
}

// url(imagenes/…) dentro de CSS o de un style="": una sola versión WebP de hasta 1600 px.
async function reescribeFondos(texto) {
  const lista = [...texto.matchAll(/url\(\s*(['"]?)(?:\.\.\/)?(imagenes\/[^'")]+)\1\s*\)/g)];
  for (const m of lista) {
    const hecho = await imagen(m[2], { anchoMax: 1600, unaSola: true });
    if (hecho) texto = texto.split(m[0]).join(`url("${hecho.src}")`);
  }
  return texto;
}

// ───────────────────────────────────────────── 3. arranque del taller
try {
  taller = await abrirTaller(carpeta, join(CACHE, 'imagenes'));
} catch (e) {
  errores.push('No pude abrir el navegador para optimizar las imágenes: ' + e.message);
  termina();
}

try {
  // Íconos: de marca.icono (cuadrado) o, si no hay, del logo.
  const icono = n.marca?.icono || n.marca?.logo;
  let iconosHtml = '';
  if (icono && existsSync(join(carpeta, icono))) {
    const fondo = n.marca?.fondo || '#FFFFFF';
    pon('favicon.ico', icoDePng(await taller.icono(icono, 32)));
    pon('apple-touch-icon.png', await taller.icono(icono, 180, { fondo, margen: 0.12 }));
    pon('icono-192.png', await taller.icono(icono, 192, { fondo, margen: 0.1 }));
    pon('icono-512.png', await taller.icono(icono, 512, { fondo, margen: 0.1 }));
    iconosHtml = '<link rel="icon" href="/favicon.ico" sizes="32x32">\n';
    if (icono.toLowerCase().endsWith('.svg')) {
      pon('icono.svg', readFileSync(join(carpeta, icono)));
      iconosHtml += '<link rel="icon" href="/icono.svg" type="image/svg+xml">\n';
    }
    iconosHtml += '<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/manifest.webmanifest">';
    pon('manifest.webmanifest', JSON.stringify({
      name: n.nombre, short_name: n.nombre_corto || n.nombre.slice(0, 12), start_url: '/', display: 'standalone',
      background_color: fondo, theme_color: n.marca.primario, lang: v.idioma,
      icons: [{ src: '/icono-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icono-512.png', sizes: '512x512', type: 'image/png' }],
    }, null, 2));
  } else {
    errores.push('negocio.json: falta "marca.icono" (o "marca.logo") con una imagen que exista, para el ícono de la pestaña.');
  }

  // Fuentes: Google Fonts, alojadas dentro del sitio.
  const familias = [];
  const ft = n.marca?.fuente_titulos, fx = n.marca?.fuente_texto;
  const pesosTitulos = n.marca?.pesos_titulos || [700, 800];
  const pesosTexto = n.marca?.pesos_texto || [400, 600, 700];
  if (ft && fx && ft === fx) familias.push({ familia: fx, pesos: [...pesosTexto, ...pesosTitulos] });
  else {
    if (fx) familias.push({ familia: fx, pesos: pesosTexto });
    if (ft) familias.push({ familia: ft, pesos: pesosTitulos });
  }
  const fuentes = familias.length ? await alojarFuentes(familias, { carpetaCache: join(CACHE, 'fuentes') }) : { css: '', archivos: [], precargas: [], avisos: [] };
  avisos.push(...fuentes.avisos);
  for (const f of fuentes.archivos) pon(f.ruta, f.datos);
  const pila = f => f ? `'${f}', ${PILA_TEXTO}` : PILA_TEXTO;
  // En el estilo apple la letra de la marca es solo el respaldo (Windows y Android): no se precarga, porque en Mac,
  // iPhone y iPad se usa la de Apple y bajarla sería peso de más.
  const precargas = n.marca?.estilo === 'apple' ? [] : fuentes.precargas;
  const fuentesHtml = precargas.map(r => `<link rel="preload" href="/${r}" as="font" type="font/woff2" crossorigin>`).join('\n') +
    (fuentes.css ? `\n<style>${fuentes.css.trim()}</style>` : '');

  // Los colores y tipografías de la marca salen de negocio.json y GANAN sobre cualquier otro lado.
  // Además se calcula qué color de texto se lee encima de cada color de marca (ver lib/color.mjs).
  const marca = n.marca || {};
  const color = tokensDeColor(marca);
  avisos.push(...color.avisos);
  const legibles = Object.entries(color.tokens).map(([k, val]) => `${k}:${val}`).join(';');
  const tokens = `:root{--primario:${marca.primario};--secundario:${marca.secundario || marca.primario};` +
    `--tinta:${marca.tinta || '#14141A'};--fondo:${marca.fondo || '#FFFFFF'};${legibles};` +
    `--fuente-texto:${pila(fx)};--fuente-titulos:${pila(ft || fx)}}`;

  // Imagen para compartir (WhatsApp, Facebook…), por página o la general de la marca.
  const socialPorPagina = new Map();
  for (const p of paginas) {
    const rel = p.imagen_social || n.marca?.imagen_social;
    if (!rel) continue;
    if (!existsSync(join(carpeta, rel))) { errores.push(`paginas/${p.rel}: la imagen_social "${rel}" no existe.`); continue; }
    if (!socialPorPagina.has(rel)) {
      const datos = await taller.social(rel);
      const ruta = `img/social-${basename(rel, extname(rel)).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${huella(datos)}.jpg`;
      pon(ruta, datos);
      socialPorPagina.set(rel, ruta);
    }
    p.social = socialPorPagina.get(rel);
  }

  // El CSS se publica sin comentarios ni espacios de más (pesa ~30 % menos y la página pinta antes). Solo se quita lo que
// no cambia nada: los comentarios, los saltos y los espacios junto a { } ; — los de adentro de calc() y entre
// selectores se quedan (ahí sí importan).
function compactaCss(css) {
  const partes = [];
  // Los textos entre comillas (url("…"), content: "…") no se tocan.
  const sinTextos = css.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g, m => { partes.push(m); return `\u0000${partes.length - 1}\u0000`; });
  const corto = sinTextos
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
  return corto.replace(/\u0000(\d+)\u0000/g, (_, i) => partes[Number(i)]);
}

// ─────────────────────────────────────────── 4. estilos y js
  const hojas = new Map();       // estilos/x.css → { enLinea, ruta, css }
  const scripts = new Map();     // js/x.js → ruta con huella
  const referenciasCss = new Set();
  for (const p of paginas) for (const m of p.texto.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi)) {
    const href = obtiene(atributos(m[0]), 'href') || '';
    if (href.startsWith('estilos/')) referenciasCss.add(href);
  }
  let totalCss = 0;
  // sitio.css (la base) siempre va primero y las demás hojas (vitrina.css…) después, en el orden en que aparecen: así un
  // bloque de vitrina.css le gana a la base aunque la primera página que se lea solo pida sitio.css.
  const ordenCss = [...referenciasCss].sort((a, b) => (b === 'estilos/sitio.css') - (a === 'estilos/sitio.css'));
  for (const href of ordenCss) {
    const archivo = join(carpeta, href);
    if (!existsSync(archivo)) { errores.push(`Una página pide ${href} y no existe.`); continue; }
    const css = compactaCss(await reescribeFondos(readFileSync(archivo, 'utf8')));
    totalCss += Buffer.byteLength(css);
    hojas.set(href, { css });
  }
  const enLinea = totalCss + tokens.length <= LIMITE_CSS_EN_LINEA;
  for (const [href, hoja] of hojas) {
    hoja.css = hoja.css.trim();
    if (!enLinea) {
      const datos = Buffer.from(hoja.css, 'utf8');
      hoja.ruta = `css/${basename(href, '.css')}.${huella(datos)}.css`;
      pon(hoja.ruta, datos);
    }
  }

  for (const p of paginas) for (const m of p.texto.matchAll(/<script\b[^>]*\ssrc=["'](js\/[^"']+)["'][^>]*>/gi)) {
    const src = m[1];
    if (scripts.has(src)) continue;
    const archivo = join(carpeta, src);
    if (!existsSync(archivo)) { errores.push(`Una página pide ${src} y no existe.`); continue; }
    const datos = readFileSync(archivo);
    const ruta = `js/${basename(src, '.js')}.${huella(datos)}.js`;
    pon(ruta, datos);
    scripts.set(src, ruta);
  }

  // Descargables: tal cual.
  for (const rel of archivosDe(join(carpeta, 'archivos'))) pon('archivos/' + rel, readFileSync(join(carpeta, 'archivos', rel)));

  // ─────────────────────────────────────────── 5. lo que va en la cabeza de cada página
  const iconoAbs = existsSync(join(carpeta, n.marca?.icono || n.marca?.logo || '___')) && dominio !== 'PENDIENTE' ? `${dominio}/icono-512.png` : undefined;
  const configJs = {
    nombre: n.nombre,
    whatsapp: n.whatsapp || null,
    mensaje_whatsapp: n.mensaje_whatsapp || '',
    formulario: { destino: n.formulario?.destino || 'whatsapp', webhook: n.formulario?.webhook || null },
    pixel: Boolean(n.medicion?.pixel_meta),
  };

  function medicionHtml() {
    let h = '';
    const px = n.medicion?.pixel_meta;
    if (px) {
      if (!/^\d{10,20}$/.test(String(px))) errores.push('negocio.json: "medicion.pixel_meta" son solo números (el ID del conjunto de datos de Meta).');
      else h += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${px}');fbq('track','PageView');</script>\n` +
        `<noscript><img height="1" width="1" style="display:none" alt="" src="https://www.facebook.com/tr?id=${px}&ev=PageView&noscript=1"></noscript>\n`;
    }
    const ga = n.medicion?.google_analytics;
    if (ga) {
      if (!/^G-[A-Z0-9]{4,}$/.test(ga)) errores.push('negocio.json: "medicion.google_analytics" se ve como "G-ABC123XYZ".');
      else h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga}"></script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${ga}');</script>\n`;
    }
    return h.trim();
  }
  const medicion = medicionHtml();

  // Search Console (propiedad por prefijo de URL): la etiqueta de verificación va en el <head> de la página de inicio.
  const verificacion = String(n.google?.verificacion || '').trim();
  if (verificacion && !/^[A-Za-z0-9_-]{20,100}$/.test(verificacion)) {
    errores.push('negocio.json: "google.verificacion" es solo el código que da Search Console (lo que va en content="…"), sin la etiqueta ni comillas.');
  }
  const verificacionHtml = verificacion && /^[A-Za-z0-9_-]{20,100}$/.test(verificacion)
    ? `\n<meta name="google-site-verification" content="${escapaHtml(verificacion)}">` : '';

  // ─────────────────────────────────────────── 6. cada página
  const placeholdersRotos = [];
  for (const p of paginas) {
    const url = dominio === 'PENDIENTE' ? 'PENDIENTE' : dominio + p.ruta;
    const socialAbs = p.social ? (dominio === 'PENDIENTE' ? 'PENDIENTE' : `${dominio}/${p.social}`) : '';
    const vars = {
      ...v,
      pagina: {
        titulo: p.titulo, descripcion: p.descripcion || n.descripcion || n.frase || '', url, ruta: p.ruta,
        robots: p.indexar ? 'index, follow' : 'noindex, follow',
      },
    };
    const social = [
      ['og:type', 'website'], ['og:site_name', n.nombre], ['og:title', p.titulo], ['og:description', vars.pagina.descripcion],
      ['og:url', url], ['og:locale', v.locale_social],
      ...(socialAbs ? [['og:image', socialAbs], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:image:alt', p.titulo]] : []),
    ].map(([k, val]) => `<meta property="${k}" content="${escapaHtml(val)}">`).join('\n') + '\n' + [
      ['twitter:card', socialAbs ? 'summary_large_image' : 'summary'], ['twitter:title', p.titulo], ['twitter:description', vars.pagina.descripcion],
      ...(socialAbs ? [['twitter:image', socialAbs]] : []),
    ].map(([k, val]) => `<meta name="${k}" content="${escapaHtml(val)}">`).join('\n') + (p.ruta === '/' ? verificacionHtml : '');
    const schema = p.ruta === '/' && dominio !== 'PENDIENTE'
      ? `<script type="application/ld+json">${JSON.stringify(datosEstructurados(n, v, { imagenSocial: socialAbs || undefined, logo: iconoAbs })).replace(/</g, '\\u003c')}</script>`
      : '';
    let estilos = '';
    if (enLinea) estilos = `<style>${[...hojas.values()].map(h => h.css).join('\n')}\n${tokens}</style>`;
    else estilos = [...hojas.values()].map(h => `<link rel="stylesheet" href="/${h.ruta}">`).join('\n') + `\n<style>${tokens}</style>`;
    const bloques = {
      fuentes: fuentesHtml, iconos: iconosHtml, social, schema, medicion, estilos,
      // La clase js se pone ANTES de pintar (si no, lo que aparece al bajar se ve, se esconde y vuelve a salir).
      // Y si sitio.js no llega en 3 s, se quita: nunca se queda nada escondido para siempre.
      config_js: `<script>document.documentElement.classList.add('js');setTimeout(function(){if(!window.SITIO_LISTO)document.documentElement.classList.remove('js')},3000);window.SITIO=${JSON.stringify(configJs).replace(/</g, '\\u003c')};</script>`,
    };

    let html = p.texto;
    // {{{bloque}}} sin escapar (los arma el kit); {{dato}} escapado (los datos del negocio).
    html = html.replace(/\{\{\{\s*([a-z0-9_.]+)\s*\}\}\}/gi, (todo, k, i) => {
      if (k in bloques) return bloques[k];
      placeholdersRotos.push(`paginas/${p.rel} línea ${lineaDe(html, i)}: {{{${k}}}} no es un bloque que conozca`);
      return todo;
    });
    html = html.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (todo, k, i) => {
      const x = valor(k, vars);
      if (x === undefined || x === null || typeof x === 'object') {
        placeholdersRotos.push(`paginas/${p.rel} línea ${lineaDe(html, i)}: {{${k}}} no existe en negocio.json`);
        return todo;
      }
      return escapaHtml(x);
    });
    // Hojas de estilo: se quitan las etiquetas (ya van en {{{estilos}}}).
    html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']estilos\/[^"']+["'][^>]*>\s*/gi, '')
      .replace(/<link\b[^>]*href=["']estilos\/[^"']+["'][^>]*rel=["']stylesheet["'][^>]*>\s*/gi, '');
    for (const [src, ruta] of scripts) html = html.split(`src="${src}"`).join(`src="/${ruta}"`).split(`src='${src}'`).join(`src="/${ruta}"`);
    html = html.replace(/(href|src)=(["'])archivos\//g, '$1=$2/archivos/');
    // Los comentarios HTML son notas para quien construye: no viajan al sitio publicado.
    html = html.replace(/<!--(?!\[if)[\s\S]*?-->\s*/g, '');
    html = await reescribeFondos(html);
    html = await reescribeImagenes(html, p.rel);
    pon(p.rel, html);
    p.html = html;
  }
  if (placeholdersRotos.length) errores.push(...placeholdersRotos);

  // ─────────────────────────────────────────── 7. archivos para buscadores y servidores
  const indexables = paginas.filter(p => p.indexar);
  const hoy = new Date().toISOString().slice(0, 10);
  if (dominio !== 'PENDIENTE') {
    pon('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      indexables.map(p => `  <url><loc>${dominio}${p.ruta}</loc><lastmod>${hoy}</lastmod></url>`).join('\n') + '\n</urlset>\n');
    pon('robots.txt', n.indexar === false
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\nAllow: /\n\nSitemap: ${dominio}/sitemap.xml\n`);
  } else {
    pon('robots.txt', 'User-agent: *\nDisallow: /\n');
    avisos.push('Sin dominio definido: robots.txt pide que Google NO entre todavía, y no hay sitemap.');
  }
  pon('.htaccess', htaccess(dominio));
  const SERVIDOR = join(carpeta, 'servidor');
  asegura(SERVIDOR);
  writeFileSync(join(SERVIDOR, 'nginx.conf'), nginxConf(dominio));
  writeFileSync(join(SERVIDOR, 'Dockerfile'), dockerfile());
} finally {
  if (taller) await taller.cerrar();
}

if (errores.length) termina();

// ───────────────────────────────────────────── 8. escribir salida/ y el manifiesto
if (existsSync(SALIDA)) borraDentroDe(SALIDA, carpeta);
const manifiesto = {};
let total = 0;
for (const [ruta, datos] of [...salida.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const destino = join(SALIDA, ruta);
  asegura(dirname(destino));
  writeFileSync(destino, datos);
  manifiesto[ruta] = { md5: md5(datos), bytes: datos.length };
  total += datos.length;
}

// PENDIENTE: lo que el negocio todavía no ha dicho. No se inventa; se avisa.
const pendientes = [];
for (const [ruta, datos] of salida) {
  if (!/\.(html|xml|txt|webmanifest|js|css)$/.test(ruta)) continue;
  const texto = datos.toString('utf8');
  for (const m of texto.matchAll(/PENDIENTE/g)) {
    const linea = lineaDe(texto, m.index);
    const trozo = texto.split('\n')[linea - 1].trim().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 90);
    pendientes.push(`${ruta} línea ${linea}: ${trozo}`);
  }
}

writeFileSync(join(carpeta, '.construccion.json'), JSON.stringify({
  constructor: VERSION_CONSTRUCTOR, fecha: new Date().toISOString(), dominio,
  paginas: paginas.map(p => ({ archivo: p.rel, ruta: p.ruta, titulo: p.titulo, descripcion: p.descripcion || n.descripcion || n.frase || '', indexar: p.indexar })),
  pendientes: pendientes.length, archivos: manifiesto,
}, null, 1));

const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
console.log(`\nSitio: ${basename(carpeta)}  (${dominio})`);
console.log(`  páginas:   ${paginas.length}  (${paginas.map(p => p.ruta).join('  ')})`);
console.log(`  imágenes:  ${imagenesContadas} originales (${kb(bytesOriginales)}) → ${kb(bytesOptimizados)} ya optimizadas`);
console.log(`  archivos:  ${salida.size} en salida/ · ${kb(total)} en total · ${segundos} s`);
const inicioHtml = salida.get('index.html');
if (inicioHtml) console.log(`  la página de inicio pesa ${kb(inicioHtml.length)} (HTML con su CSS adentro)`);
for (const a of avisos) console.log('  ⚠️  ' + a);
if (pendientes.length) {
  console.log(`\n${borrador ? '⚠️' : '❌'}  Quedan ${pendientes.length} PENDIENTE (datos que el negocio no ha dado; no se inventan).`);
  // Primero, qué datos de negocio.json faltan: con eso se resuelven casi todos de un jalón.
  const faltan = [];
  const busca = (obj, ruta) => {
    for (const [k, val] of Object.entries(obj || {})) {
      const r = ruta ? `${ruta}.${k}` : k;
      if (val === 'PENDIENTE') faltan.push(r);
      else if (val && typeof val === 'object' && !Array.isArray(val)) busca(val, r);
    }
  };
  busca(n, '');
  if (faltan.length) console.log(`   En negocio.json faltan: ${faltan.join(', ')}`);
  const enPaginas = pendientes.filter(p => !/\.(js|css|webmanifest)\b/.test(p.split(' ')[0]));
  console.log(`   En las páginas (los primeros):`);
  for (const p of enPaginas.slice(0, 10)) console.log('   · ' + p);
  if (enPaginas.length > 10) console.log(`   … y ${enPaginas.length - 10} más`);
  if (!borrador) {
    console.log('\n   Para verlo en tu compu así, construye con --borrador. Para publicar, no puede quedar ninguno.');
    process.exit(1);
  }
}
console.log(`\n✅ Construido en ${join(basename(carpeta), 'salida')}/` + (borrador ? '  (borrador: NO publicar así)' : ''));
process.exit(0);

// ───────────────────────────────────────────── utilidades al final
function termina() {
  if (errores.length) {
    console.log(`\n❌ No se construyó. ${errores.length} cosa${errores.length > 1 ? 's' : ''} por arreglar:`);
    for (const e of errores) console.log('   · ' + e);
    for (const a of avisos) console.log('   ⚠️  ' + a);
    process.exit(2);
  }
}

// Un .ico con un PNG adentro (todos los navegadores lo aceptan así).
function icoDePng(png) {
  const cabeza = Buffer.alloc(6 + 16);
  cabeza.writeUInt16LE(0, 0); cabeza.writeUInt16LE(1, 2); cabeza.writeUInt16LE(1, 4);
  cabeza.writeUInt8(32, 6); cabeza.writeUInt8(32, 7); cabeza.writeUInt8(0, 8); cabeza.writeUInt8(0, 9);
  cabeza.writeUInt16LE(1, 10); cabeza.writeUInt16LE(32, 12);
  cabeza.writeUInt32LE(png.length, 14); cabeza.writeUInt32LE(22, 18);
  return Buffer.concat([cabeza, png]);
}
