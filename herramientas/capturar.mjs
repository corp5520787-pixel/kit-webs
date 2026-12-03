#!/usr/bin/env node
// capturar.mjs — fotos de cada página, en celular y en computadora, para VERLAS antes de entregar.
//
//   ./kit.cmd capturar <sitio>            lo construido (salida/), en tu compu
//   ./kit.cmd capturar <sitio> --vivo     lo publicado
//
// Deja las fotos en sitios/<sitio>/revision/, pantalla por pantalla (como la ve la persona al ir bajando):
//   inicio-celular-01.png, inicio-celular-02.png…   (390 px)
//   inicio-compu-01.png…                            (1440 px)
//   inicio-celular-menu-abierto.png
// Una foto de la página entera sale tan larga que no se alcanza a ver nada; por pantallas sí se ve el detalle.
// El asistente las abre y las MIRA todas: las comprobaciones en verde no ven un botón feo.
//
// Se toman con "menos movimiento" a propósito: así todo lo que aparece al bajar ya está visible en la foto.
import { join } from 'node:path';
import { writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrirNavegador } from './lib/navegador.mjs';
import { servir } from './lib/servidor.mjs';
import { argumentos, carpetaDelSitio, leeJson } from './lib/util.mjs';

const esperar = ms => new Promise(r => setTimeout(r, ms));
// Con las 10 secciones de la biblia, el inicio de un sitio de verdad pasa de 16 pantallas en el celular: si las fotos
// paraban en la 16, el cierre (donde está la acción) nunca se veía. Si aun así no alcanza, se avisa.
const MAXIMO_POR_PAGINA = 24;
const TAMANOS = [
  { nombre: 'celular', ancho: 390, alto: 844, movil: true, escala: 1 },
  { nombre: 'compu', ancho: 1440, alto: 900, movil: false, escala: 1 },
];

export async function capturar(carpeta, { vivo = false } = {}) {
  const negocio = leeJson(join(carpeta, 'negocio.json'));
  const { paginas } = leeJson(join(carpeta, '.construccion.json'));
  const destino = join(carpeta, 'revision');
  mkdirSync(destino, { recursive: true });
  for (const viejo of readdirSync(destino)) if (viejo.endsWith('.png')) rmSync(join(destino, viejo));   // nada de fotos viejas
  let srv = null, base;
  if (vivo) base = negocio.dominio.replace(/\/$/, '');
  else { srv = await servir(join(carpeta, 'salida')); base = srv.url; }
  const { pestana, cerrar } = await abrirNavegador();
  const fotos = [];
  try {
    if (vivo) await pestana.bloquea(['*facebook.com*', '*facebook.net*', '*googletagmanager.com*', '*google-analytics.com*']);
    await pestana.menosMovimiento(true);
    for (const pagina of paginas) {
      const nombre = pagina.ruta === '/' ? 'inicio' : pagina.ruta.replace(/^\/|\/$/g, '').replace(/\//g, '_');
      for (const t of TAMANOS) {
        await pestana.pantalla(t);
        await pestana.ir(base + pagina.ruta, { respiro: 700 });
        await pestana.evalua('document.fonts.ready.then(() => true)');
        const alto = await pestana.evalua('document.documentElement.scrollHeight');
        let n = 0, y = 0;
        for (; y < alto && n < MAXIMO_POR_PAGINA; y += t.alto) {
          await pestana.evalua(`scrollTo({ top: ${y}, behavior: 'instant' })`);
          await esperar(200);
          const archivo = join(destino, `${nombre}-${t.nombre}-${String(++n).padStart(2, '0')}.png`);
          writeFileSync(archivo, await pestana.foto());
          fotos.push(archivo);
        }
        if (y < alto) console.log(`⚠️  ${nombre} en ${t.nombre}: mide ${Math.ceil(alto / t.alto)} pantallas y solo se fotografiaron ${n}. Lo de abajo NO se vio: míralo con ./kit.cmd vista.`);
        if (t.movil && pagina.ruta === '/') {
          await pestana.evalua("scrollTo({ top: 0, behavior: 'instant' })");
          const abrio = await pestana.evalua(`(() => { const b = document.querySelector('[data-menu-boton]'); if (!b || !b.offsetParent) return false; b.click(); return true; })()`);
          if (abrio) {
            await esperar(500);
            const menu = join(destino, `${nombre}-${t.nombre}-menu-abierto.png`);
            writeFileSync(menu, await pestana.foto());
            fotos.push(menu);
          }
        }
      }
    }
  } finally {
    await cerrar();
    if (srv) await srv.cerrar();
  }
  return fotos;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { opciones, sueltos } = argumentos();
  try {
    const carpeta = carpetaDelSitio(sueltos[0]);
    const fotos = await capturar(carpeta, { vivo: Boolean(opciones.vivo) });
    console.log(`\n📸 ${fotos.length} fotos, pantalla por pantalla, en ${join(carpeta, 'revision')}/`);
    console.log('   ' + fotos.map(f => f.split(/[\\/]/).pop()).join('  '));
    console.log('\nÁbrelas y míralas TODAS antes de decir que quedó (celular, compu y el menú abierto).');
  } catch (e) {
    console.error('❌ ' + e.message);
    process.exit(2);
  }
}
