#!/usr/bin/env node
// ancho.mjs — que NADA se salga por los lados, en 11 anchos de pantalla, con el menú abierto y con las animaciones
// corriendo. Y que ningún botón se parta en dos líneas ni se le corte el texto.
//
//   ./kit.cmd ancho <sitio>            lo construido (salida/), en tu compu
//   ./kit.cmd ancho <sitio> --vivo     lo publicado
//
// Por qué existe: una página se veía perfecta en las capturas y en el iPhone del dueño "se salía del lado derecho al
// bajar". Eran tres cosas que una captura quieta no enseña: una animación que entraba desde un lado, una columna de
// rejilla que crecía y unos controles que a 320 px no cabían. Por eso aquí se recorre la página entera, parada por
// parada, con todo moviéndose, y también con el menú abierto.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './lib/navegador.mjs';
import { servir } from './lib/servidor.mjs';
import { argumentos, carpetaDelSitio, leeJson } from './lib/util.mjs';

export const ANCHOS = [320, 360, 375, 390, 414, 430, 768, 834, 1024, 1280, 1440, 1920];
const esperar = ms => new Promise(r => setTimeout(r, ms));

const MIDE = String.raw`(() => {
  const vw = innerWidth;
  const visible = el => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden') return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const recortado = el => { for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (['hidden', 'clip', 'auto', 'scroll'].includes(o)) { const r = p.getBoundingClientRect(); if (r.right <= vw + 1 && r.left >= -1) return true; } } return false; };
  const nombre = el => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (el.textContent ? ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 24) + '"' : '');
  const salen = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || (r.right <= vw + 1 && r.left >= -1)) continue;
    if (!visible(el) || recortado(el)) continue;
    salen.push(nombre(el) + ' (' + Math.round(r.left) + '→' + Math.round(r.right) + ')');
  }
  // Lo que queda CORTADO por una caja que recorta (overflow hidden/clip): no ensancha la página, pero se ve mocho.
  // Solo cuenta lo que tiene texto o es foto, campo o botón; lo de adorno no. Un recorte a propósito (la franja que se
  // mueve) se marca con data-recorte-ok.
  const cortados = [];
  const tieneTexto = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  for (const el of document.querySelectorAll('body *')) {
    if (!(tieneTexto(el) || el.matches('img, input, select, textarea, button, .boton, video, iframe'))) continue;
    if (el.closest('[data-recorte-ok], [aria-hidden="true"], [data-trampa]') || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1) continue;
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'visible') continue;
      if (o === 'auto' || o === 'scroll') break;
      const pr = p.getBoundingClientRect();
      if (r.right > pr.right + 1 || r.left < pr.left - 1) cortados.push(nombre(el) + ' queda cortado por ' + nombre(p).split(' "')[0] + ' (' + Math.round(r.left) + '→' + Math.round(r.right) + ' en una caja de ' + Math.round(pr.left) + '→' + Math.round(pr.right) + ')');
      break;
    }
  }
  // Botones: el texto en UNA línea y completo.
  const botones = [];
  for (const b of document.querySelectorAll('.boton, button, [role=button]')) {
    if (!visible(b) || !b.textContent.trim()) continue;   // un botón sin texto (el de menú) no se puede partir
    const rango = document.createRange(); rango.selectNodeContents(b);
    const lineas = new Set([...rango.getClientRects()].filter(x => x.width > 2).map(x => Math.round(x.top))).size;
    if (lineas > 1) botones.push(nombre(b) + ' en ' + lineas + ' líneas');
    else if (b.scrollWidth > b.clientWidth + 1) botones.push(nombre(b) + ' con el texto cortado');
  }
  // Lo que se sale de SU caja aunque no se salga de la pantalla (un campo más ancho que su tarjeta, recortado por un
  // bloque de color). Se revisa en lo que más suele pasar: campos, botones, imágenes y tablas.
  const desuCaja = [];
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea, button, .boton, img, table, pre, iframe, video')) {
    if (!visible(el) || el.closest('[data-trampa]')) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed') continue;
    // Se compara contra TODAS las cajas que lo contienen (si el campo y su envoltura se salen juntos, la envoltura no
    // lo nota, pero la tarjeta sí). Una caja con scroll a propósito (overflow auto/scroll) no cuenta.
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const pc = getComputedStyle(p);
      if (pc.overflowX === 'auto' || pc.overflowX === 'scroll') break;
      const pr = p.getBoundingClientRect();
      const limite = pr.right - parseFloat(pc.paddingRight) - parseFloat(pc.borderRightWidth);
      if (r.right > limite + 1.5) { desuCaja.push(nombre(el) + ' se pasa ' + Math.round(r.right - limite) + 'px de ' + nombre(p).split(' "')[0]); break; }
    }
  }
  return { anchoPagina: document.documentElement.scrollWidth, vw, salen: [...new Set(salen)].slice(0, 6), botones: [...new Set(botones)].slice(0, 6), desuCaja: [...new Set(desuCaja)].slice(0, 6), cortados: [...new Set(cortados)].slice(0, 6) };
})()`;

// Con el menú abierto: cada enlace del menú tiene que verse y poder tocarse (que nada lo tape ni lo recorte).
const MENU = String.raw`(() => {
  const menu = document.getElementById('menu') || document.querySelector('nav');
  if (!menu) return [];
  const malos = [];
  // Un menú que se puede recorrer con scroll está bien SOLO si ocupa al menos media pantalla (si no, es una rendija).
  const panel = menu.getBoundingClientRect();
  const recorrible = menu.scrollHeight > menu.clientHeight + 2 && panel.height >= innerHeight * 0.5;
  for (const a of menu.querySelectorAll('a')) {
    const r = a.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const texto = a.textContent.trim().slice(0, 24);
    const dentroDelPanel = y >= panel.top && y <= panel.bottom;
    if (r.height < 1 || y < 0 || y > innerHeight || !dentroDelPanel) {
      if (!recorrible) malos.push('"' + texto + '" no se ve (el menú mide ' + Math.round(panel.height) + 'px de alto)');
      continue;
    }
    const arriba = document.elementFromPoint(x, y);
    if (!arriba || (arriba !== a && !a.contains(arriba))) malos.push('"' + texto + '" está tapado por ' + (arriba ? arriba.tagName.toLowerCase() + (typeof arriba.className === 'string' && arriba.className ? '.' + arriba.className.split(' ')[0] : '') : 'nada'));
  }
  return malos;
})()`;

export async function revisarAnchos(carpeta, { vivo = false, anchos = ANCHOS, carpetaSalida, soloPaginas = null } = {}) {
  const negocio = leeJson(join(carpeta, 'negocio.json'));
  const { paginas } = leeJson(join(carpeta, '.construccion.json'));
  let srv = null, base;
  if (vivo) base = negocio.dominio.replace(/\/$/, '');
  else { srv = await servir(carpetaSalida || join(carpeta, 'salida')); base = srv.url; }
  const { pestana, cerrar } = await abrirNavegador();
  const problemas = [];
  let revisiones = 0;
  try {
    if (vivo) await pestana.bloquea(['*facebook.com*', '*facebook.net*', '*googletagmanager.com*', '*google-analytics.com*']);
    await pestana.menosMovimiento(false);
    for (const pagina of paginas) {
      if (soloPaginas && !soloPaginas.includes(pagina.ruta)) continue;
      for (const ancho of anchos) {
        const movil = ancho < 900;
        await pestana.pantalla({ ancho, alto: movil ? 800 : 900, movil, escala: movil ? 2 : 1 });
        await pestana.ir(base + pagina.ruta, { respiro: 500 });
        // Se baja la página parada por parada, con las animaciones corriendo, y se mide en cada parada.
        const alto = await pestana.evalua('document.documentElement.scrollHeight');
        const paso = Math.round((movil ? 800 : 900) * 0.6);
        for (let y = 0; y <= alto; y += paso) {
          await pestana.evalua(`scrollTo({ top: ${y}, behavior: 'instant' })`);
          await esperar(140);
          const m = await pestana.evalua(MIDE);
          revisiones++;
          const donde = `${pagina.ruta} a ${ancho}px, bajando ${y}px`;
          if (m.anchoPagina > m.vw + 1) problemas.push(`${donde}: la página mide ${m.anchoPagina}px (se arrastra de lado)`);
          for (const s of m.salen) problemas.push(`${donde}: se sale ${s}`);
          for (const b of m.botones) problemas.push(`${donde}: botón ${b}`);
          for (const c of m.desuCaja) problemas.push(`${donde}: ${c}`);
          for (const c of m.cortados) problemas.push(`${donde}: ${c}`);
        }
        // Con el menú abierto (si hay botón de menú visible).
        const hayMenu = await pestana.evalua(`(() => { const b = document.querySelector('[data-menu-boton]'); if (!b || !b.offsetParent) return false; scrollTo({ top: 0, behavior: 'instant' }); b.click(); return true; })()`);
        if (hayMenu) {
          await esperar(450);
          const m = await pestana.evalua(MIDE);
          revisiones++;
          for (const s of m.salen) problemas.push(`${pagina.ruta} a ${ancho}px, menú abierto: se sale ${s}`);
          for (const b of m.botones) problemas.push(`${pagina.ruta} a ${ancho}px, menú abierto: botón ${b}`);
          for (const x of await pestana.evalua(MENU)) problemas.push(`${pagina.ruta} a ${ancho}px, menú abierto: ${x}`);
        }
        // Y con "menos movimiento": ahí las secciones fijas (la vuelta) dejan de serlo y algo absoluto se puede escapar
        // de su caja (26-oct: el cielo de una historia ensanchaba la página a 2275 px solo con esa opción).
        await pestana.menosMovimiento(true);
        await pestana.ir(base + pagina.ruta, { respiro: 300 });
        const quieta = await pestana.evalua('({ ancho: document.documentElement.scrollWidth, vw: innerWidth })');
        revisiones++;
        if (quieta.ancho > quieta.vw + 1) problemas.push(`${pagina.ruta} a ${ancho}px, con "menos movimiento": la página mide ${quieta.ancho}px (se arrastra de lado)`);
        await pestana.menosMovimiento(false);
      }
    }
  } finally {
    await cerrar();
    if (srv) await srv.cerrar();
  }
  return { problemas: [...new Set(problemas)], revisiones };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { opciones, sueltos } = argumentos();
  try {
    const carpeta = carpetaDelSitio(sueltos[0]);
    const r = await revisarAnchos(carpeta, { vivo: Boolean(opciones.vivo) });
    if (!r.problemas.length) {
      console.log(`\n✅ Nada se sale y ningún botón se parte · ${r.revisiones} mediciones en ${ANCHOS.length} anchos (${ANCHOS.join(', ')} px), con el menú abierto, con las animaciones corriendo y con "menos movimiento".`);
      process.exit(0);
    }
    console.log(`\n❌ ${r.problemas.length} problema(s):`);
    for (const p of r.problemas.slice(0, 40)) console.log('   · ' + p);
    if (r.problemas.length > 40) console.log(`   … y ${r.problemas.length - 40} más`);
    process.exit(1);
  } catch (e) {
    console.error('❌ ' + e.message);
    process.exit(2);
  }
}
