#!/usr/bin/env node
// rompe.mjs — la prueba del verificador: rompe el sitio A PROPÓSITO, una cosa a la vez, y exige que la comprobación
// que dice cazar ESO se ponga en rojo. No basta con que "algo" falle: tiene que fallar la que corresponde.
//
//   ./kit.cmd rompe [sitio]     (por defecto, el ejemplo: ejemplo/academia-puente)
//
// Por qué: seis comprobaciones daban 100/100 sin comprobar nada. Se descubrió rompiendo lo que decían cazar.
// Un verificador que solo sabe decir "todo en verde" no prueba nada.
//
// Si le agregas una comprobación al verificador, agrégale aquí su sabotaje. Si no, no sabes si sirve.
import { mkdtempSync, cpSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { revisarSitio } from './revisar.mjs';
import { revisarAnchos } from './ancho.mjs';
import { argumentos, carpetaDelSitio, KIT } from './lib/util.mjs';

const INDEX = 'index.html';
const antes = (texto, ancla, extra) => { if (!texto.includes(ancla)) throw new Error(`no encontré "${ancla}" para romper`); return texto.replace(ancla, extra + ancla); };
const cambia = (texto, viejo, nuevo) => { if (!texto.includes(viejo)) throw new Error(`no encontré "${String(viejo).slice(0, 50)}" para romper`); return texto.replace(viejo, nuevo); };
const cambiaRe = (texto, re, nuevo) => { if (!re.test(texto)) throw new Error(`no encontré ${re} para romper`); return texto.replace(re, nuevo); };
const estilo = css => t => antes(t, '</head>', `<style>${css}</style>`);

// [comprobación que DEBE ponerse en rojo, qué rompo, archivo, cómo]
const SABOTAJES = [
  ['titulo', 'dejo la pestaña sin título', INDEX, t => cambiaRe(t, /<title>[^<]*<\/title>/, '<title></title>')],
  ['descripcion', 'borro la descripción para Google', INDEX, t => cambiaRe(t, /<meta name="description"[^>]*>/, '')],
  ['viewport', 'quito el meta viewport', INDEX, t => cambiaRe(t, /<meta name="viewport"[^>]*>/, '')],
  ['idioma', 'quito el idioma', INDEX, t => cambiaRe(t, /<html lang="[^"]*"/, '<html')],
  ['canonical', 'dejo la dirección oficial a medias', INDEX, t => cambiaRe(t, /<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="/">')],
  ['un_h1', 'meto un segundo h1', INDEX, t => cambia(t, '<main id="contenido">', '<main id="contenido"><h1>Otro título</h1>')],
  ['robots', 'le digo a Google que no indexe el inicio', INDEX, t => cambia(t, 'content="index, follow"', 'content="noindex, follow"')],
  ['iconos', 'quito el ícono del celular', INDEX, t => cambiaRe(t, /<link rel="apple-touch-icon"[^>]*>/, '')],
  ['social', 'quito la imagen para compartir', INDEX, t => cambiaRe(t, /<meta property="og:image" [^>]*>/, '')],
  ['datos_estructurados', 'rompo el JSON-LD', INDEX, t => cambia(t, '"@context"', '"@context')],
  ['datos_estructurados', 'le quito la dirección a los datos del negocio', INDEX, t => cambiaRe(t, /"address":\{[^}]*\},/, '')],
  ['datos_estructurados', 'dejo el teléfono sin código del país', INDEX, t => cambiaRe(t, /"telephone":"\+52/, '"telephone":"')],
  ['titulo_unico', 'le pongo al inicio el mismo título que al aviso de privacidad', INDEX, t => cambiaRe(t, /<title>[^<]*<\/title>/, '<title>Aviso de privacidad · Academia Puente</title>')],
  ['verificacion_google', 'quito la etiqueta de Search Console', INDEX, t => cambiaRe(t, /<meta name="google-site-verification"[^>]*>/, '')],
  ['sitemap', 'quito una página del sitemap', 'sitemap.xml', t => cambiaRe(t, /\s*<url><loc>[^<]*aviso-de-privacidad<\/loc>.*?<\/url>/, '')],
  ['robots_txt', 'quito el sitemap de robots.txt', 'robots.txt', t => cambiaRe(t, /Sitemap:.*\n/, '')],
  ['sin_pendientes', 'dejo un PENDIENTE', INDEX, t => cambia(t, '</main>', '<p>PENDIENTE · el precio</p></main>')],
  ['sin_llaves', 'dejo un {{dato}} sin llenar', INDEX, t => cambia(t, '</main>', '<p>Llámanos al {{telefono}}</p></main>')],
  ['sin_relleno', 'dejo texto de relleno', INDEX, t => cambia(t, '</main>', '<p>Lorem ipsum dolor sit amet</p></main>')],
  ['enlaces_con_destino', 'dejo un enlace sin destino', INDEX, t => cambia(t, 'href="#planes"', 'href="#"')],
  ['enlaces_internos', 'enlazo a una página que no existe', INDEX, t => cambia(t, '</main>', '<p><a href="/no-existe">ver más</a></p></main>')],
  ['enlaces_internos', 'enlazo a una sección que no existe', INDEX, t => cambia(t, 'href="#planes"', 'href="#precios-viejos"')],
  ['datos_iguales', 'cambio el teléfono en UN solo lugar (la cicatriz de la CLABE)', INDEX, t => cambiaRe(t, /href="tel:\+?\d+"/, 'href="tel:+525599999999"')],
  ['datos_iguales', 'cambio el correo en un lugar', INDEX, t => cambiaRe(t, /href="mailto:hola@[^"]+"/, 'href="mailto:viejo@otro.example"')],
  ['whatsapp_bien', 'meto un enlace de WhatsApp mal formado', INDEX, t => cambia(t, '</main>', '<p><a href="https://wa.me/55-1234-5678">WhatsApp</a></p></main>')],
  ['alt', 'quito la descripción de la foto principal', INDEX, t => cambiaRe(t, /(<img [^>]*?) alt="Dos alumnos[^"]*"/, '$1')],
  ['cargan', 'apunto una imagen a un archivo que no existe', INDEX, t => cambia(t, '</main>', '<img src="/img/no-existe.webp" alt="x" width="10" height="10"></main>')],
  ['ancho_alto', 'quito ancho y alto a una imagen', INDEX, t => cambiaRe(t, /(<img src="\/img\/portada[^>]*?) width="\d+" height="\d+"/, '$1')],
  ['propias', 'pongo una imagen de un servidor ajeno', INDEX, t => cambia(t, '</main>', '<img src="https://example.com/foto.jpg" alt="x" width="10" height="10"></main>')],
  ['la_primera_no_espera', 'hago perezosa la foto de arriba', INDEX, t => cambia(t, 'fetchpriority="high"', 'loading="lazy"')],
  ['contraste', 'pongo texto gris claro sobre blanco', INDEX, estilo('.bajada{color:#d4d4d8!important}')],
  ['etiquetas', 'le quito la etiqueta a un campo', INDEX, t => cambiaRe(t, /<label for="f-nombre">[^<]*<\/label>/, '')],
  ['nombres', 'meto un botón que no dice nada', INDEX, t => cambia(t, '</main>', '<a href="/" style="display:inline-block;width:40px;height:40px"></a></main>')],
  ['toque', 'hago diminutos los enlaces del pie', INDEX, estilo('.pie a{min-height:0!important;font-size:9px!important;line-height:1!important}')],
  ['foco', 'quito el contorno del foco', INDEX, estilo('*:focus,*:focus-visible{outline:none!important}')],
  ['menos_movimiento', 'animo algo aunque pidan menos movimiento', INDEX, estilo('@media (prefers-reduced-motion: reduce){.portada h1{animation:latido 1s infinite!important}}@keyframes latido{50%{opacity:.6}}')],
  ['color_de_marca', 'cambio el color principal a mano', INDEX, t => cambiaRe(t, /--primario:#[0-9A-Fa-f]{6}/, '--primario:#00AA00')],
  ['tipografias', 'cambio la tipografía de los títulos a mano', INDEX, estilo('h1{font-family:Georgia,serif!important}')],
  ['sin_errores', 'meto un error de JavaScript', INDEX, t => cambia(t, '</body>', "<script>throw new Error('sabotaje')</script></body>")],
  ['formulario', 'hago la validación del teléfono solo para México (la cicatriz de los 13 países)', 'js/sitio.*.js',
    t => cambia(t, 'return digitos.length >= 8 && digitos.length <= 15;', "return /^(52)?\\d{10}$/.test(digitos);")],
  ['formulario', 'quito la trampa contra robots', INDEX, t => cambiaRe(t, / data-trampa/, '')],
  ['sin_desborde', 'meto algo más ancho que el celular', INDEX, t => cambia(t, '</main>', '<div style="width:1200px;height:8px"></div></main>')],
  ['ligera', 'hago la página pesadísima', INDEX, t => cambia(t, '</body>', `<!-- ${'x'.repeat(1700000)} --></body>`)],
  ['sin_bloqueos', 'pongo un script ajeno que detiene la carga', INDEX, t => cambia(t, '</head>', '<script src="https://example.invalid/x.js"></script></head>')],
];

// Los que solo AVISAN (el juicio final es de quien mira): tienen que dar aviso, no rojo y no verde.
const SABOTAJES_AVISO = [
  ['sin_cara_de_ia', 'meto una frase genérica de IA', INDEX, t => cambia(t, '</main>', '<p>Lleva tu negocio al siguiente nivel con soluciones innovadoras.</p></main>')],
  ['sin_cara_de_ia', 'pongo emojis como íconos', INDEX, t => cambia(t, '</main>', '<div><span class="icono">🚀</span><span class="icono">✨</span></div></main>')],
  ['descripcion_unica', 'le pongo al inicio la misma descripción que al aviso de privacidad', INDEX, t => cambiaRe(t, /<meta name="description" content="[^"]*">/, '<meta name="description" content="Cómo Academia Puente cuida y usa los datos personales que nos compartes, y cómo ejercer tus derechos.">')],
  ['descripcion', 'dejo la descripción del inicio muy corta', INDEX, t => cambiaRe(t, /<meta name="description" content="[^"]*">/, '<meta name="description" content="Clases de inglés.">')],
];

// Los de ancho.mjs: [qué debe aparecer en el problema, qué rompo, archivo, cómo]
const SABOTAJES_ANCHO = [
  ['cortado', 'un título que no se parte', INDEX, estilo('.portada h1{white-space:nowrap}')],
  ['se pasa', 'un campo más ancho que su tarjeta', INDEX, estilo('.formulario,.campo{display:block}.campo select{width:520px!important}')],
  ['menú abierto', 'la barra vuelve a encerrar al menú (backdrop-filter)', INDEX, estilo('.barra{backdrop-filter:blur(2px)}')],
  ['líneas', 'un botón que se parte en dos líneas', INDEX, estilo('.boton{white-space:normal!important}.portada .boton-principal{max-width:150px}')],
  ['cortado', 'una animación que entra de lado', INDEX, estilo('.portada-visual,.js .portada-visual.visible{transform:translateX(260px)!important}')],
  ['menos movimiento', 'algo que se escapa de su caja solo con "menos movimiento" (la cicatriz del cielo de la historia)', INDEX,
    t => antes(cambia(t, '</body>', '<div class="sabotaje-mm"></div></body>'), '</head>',
      '<style>@media (prefers-reduced-motion: reduce){.sabotaje-mm{position:absolute;top:0;left:0;width:2400px;height:2px}}</style>')],
];

function preparaCopia(salida) {
  const tmp = mkdtempSync(join(tmpdir(), 'rompe-'));
  cpSync(salida, tmp, { recursive: true });
  return tmp;
}

function aplica(tmp, archivo, fn) {
  let ruta = join(tmp, archivo);
  if (archivo.includes('*')) {
    const [dir, patron] = archivo.split('/');
    const re = new RegExp('^' + patron.replace(/\./g, '\\.').replace('*', '[^/]+') + '$');
    const hallado = readdirSync(join(tmp, dir)).find(n => re.test(n));
    if (!hallado) throw new Error(`no encontré ${archivo}`);
    ruta = join(tmp, dir, hallado);
  }
  writeFileSync(ruta, fn(readFileSync(ruta, 'utf8')));
}

const { sueltos } = argumentos();
const carpeta = carpetaDelSitio(sueltos[0] || join(KIT, 'ejemplo', 'academia-puente'));
const salida = join(carpeta, 'salida');
const inicio = Date.now();

console.log('\n1) El sitio bueno tiene que pasar TODO (si no, la prueba no tiene sentido)…');
const base = await revisarSitio(carpeta, { soloPaginas: ['/'] });
const rojosBase = base.resultados.filter(r => r.estado === 'mal');
if (rojosBase.length) {
  console.log('❌ El sitio bueno ya trae rojos: ' + rojosBase.map(r => r.id).join(', ') + '. Arréglalo antes de probar sabotajes.');
  process.exit(1);
}
console.log('   ✅ en verde');

console.log(`\n2) Ahora lo rompo ${SABOTAJES.length} veces, una por una, y cada una la tiene que cazar SU comprobación:\n`);
const fallas = [];
for (const [id, que, archivo, fn] of SABOTAJES) {
  const tmp = preparaCopia(salida);
  try {
    aplica(tmp, archivo, fn);
    const r = await revisarSitio(carpeta, { carpetaSalida: tmp, soloPaginas: ['/'] });
    const suya = r.resultados.find(x => x.id === id);
    if (suya && suya.estado === 'mal') console.log(`  ✅ ${que} → "${id}" lo caza`);
    else { console.log(`  ❌ ${que} → "${id}" NO lo cazó (${suya ? suya.estado : 'no corrió'})`); fallas.push(`${id}: ${que}`); }
  } catch (e) {
    console.log(`  ❌ ${que} → el sabotaje no se pudo aplicar: ${e.message}`);
    fallas.push(`${id}: ${que} (sabotaje inaplicable)`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(`\n2b) Los que solo avisan (${SABOTAJES_AVISO.length}):\n`);
for (const [id, que, archivo, fn] of SABOTAJES_AVISO) {
  const tmp = preparaCopia(salida);
  try {
    aplica(tmp, archivo, fn);
    const r = await revisarSitio(carpeta, { carpetaSalida: tmp, soloPaginas: ['/'] });
    const suya = r.resultados.find(x => x.id === id);
    if (suya && suya.estado === 'aviso') console.log(`  ✅ ${que} → "${id}" avisa`);
    else { console.log(`  ❌ ${que} → "${id}" NO avisó (${suya ? suya.estado : 'no corrió'})`); fallas.push(`${id}: ${que}`); }
  } catch (e) {
    console.log(`  ❌ ${que} → el sabotaje no se pudo aplicar: ${e.message}`);
    fallas.push(`${id}: ${que} (sabotaje inaplicable)`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(`\n3) Y los de ancho.mjs (${SABOTAJES_ANCHO.length}), a 320 y 390 px:\n`);
for (const [debe, que, archivo, fn] of SABOTAJES_ANCHO) {
  const tmp = preparaCopia(salida);
  try {
    aplica(tmp, archivo, fn);
    const r = await revisarAnchos(carpeta, { carpetaSalida: tmp, soloPaginas: ['/'], anchos: [320, 390] });
    if (r.problemas.some(p => p.includes(debe))) console.log(`  ✅ ${que} → lo caza`);
    else { console.log(`  ❌ ${que} → NO lo cazó`); fallas.push(`ancho: ${que}`); }
  } catch (e) {
    console.log(`  ❌ ${que} → el sabotaje no se pudo aplicar: ${e.message}`);
    fallas.push(`ancho: ${que} (sabotaje inaplicable)`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const total = SABOTAJES.length + SABOTAJES_AVISO.length + SABOTAJES_ANCHO.length;
console.log('\n' + '─'.repeat(60));
if (fallas.length) {
  console.log(`Se le pasaron ${fallas.length} de ${total}:`);
  for (const f of fallas) console.log('  ✗ ' + f);
  console.log('\nEl hueco está en el VERIFICADOR, no en el sitio. Arréglalo y vuelve a correr esto.');
  process.exit(1);
}
console.log(`Los verificadores cazaron los ${total} sabotajes, cada uno con su comprobación. Sirven. (${Math.round((Date.now() - inicio) / 1000)} s)`);
