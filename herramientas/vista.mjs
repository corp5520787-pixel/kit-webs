#!/usr/bin/env node
// vista.mjs — abre el sitio en tu compu, tal como quedará publicado, para verlo y probarlo antes de publicar.
//
//   ./kit.cmd vista <sitio> [--puerto=4321]
//
// Sirve sitios/<sitio>/salida/ en http://127.0.0.1:<puerto> (con /contacto → contacto.html y la página 404 propia,
// igual que el hosting) y abre el navegador. Se queda abierto hasta que lo detengas.
// Si cambias algo, vuelve a construir: la vista muestra lo nuevo al recargar.
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { platform } from 'node:os';
import { servir } from './lib/servidor.mjs';
import { argumentos, carpetaDelSitio } from './lib/util.mjs';

const { opciones, sueltos } = argumentos();
let carpeta;
try { carpeta = carpetaDelSitio(sueltos[0]); } catch (e) { console.error('❌ ' + e.message); process.exit(2); }
const salida = join(carpeta, 'salida');
if (!existsSync(join(salida, 'index.html'))) { console.error(`❌ Todavía no está construido. Primero: ./kit.cmd construir ${sueltos[0]} --borrador`); process.exit(2); }

let srv;
try { srv = await servir(salida, { puerto: Number(opciones.puerto) || 4321 }); }
catch { srv = await servir(salida, { puerto: 0 }); }   // el 4321 estaba ocupado: cualquier otro libre

console.log(`\n👀 Tu sitio, en tu compu: ${srv.url}/\n   (Se queda abierto hasta que lo detengas. Si cambias algo: construye y recarga la página.)`);
if (!opciones['sin-navegador'] && !process.env.KIT_SIN_NAVEGADOR) {
  const url = srv.url + '/';
  try {
    if (platform() === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    else if (platform() === 'win32') spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true }).unref();
    else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  } catch {}
}
