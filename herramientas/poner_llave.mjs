#!/usr/bin/env node
// poner_llave.mjs — guarda una llave (la de EasyPanel) SIN que pase por el chat.
//
//   ./kit.cmd poner-llave easypanel            abre una página EN TU COMPU para pegar la llave
//   ./kit.cmd poner-llave revisar easypanel    dice si la llave guardada funciona (sin enseñarla)
//
// Por qué: una llave que se pega en un chat ya no es secreta (queda escrita en la conversación). La de EasyPanel además
// ve TODO tu servidor, incluido tu n8n. Por eso se pega en una página que solo existe en tu computadora
// (127.0.0.1), se guarda en .llaves/ (que nunca se sube ni se comparte) y el asistente nunca la ve.
//
// La página se cierra sola al guardar o a los 10 minutos.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform } from 'node:os';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LLAVES = join(KIT, '.llaves');
const PUERTA = join(LLAVES, '.puerta.json');
const archivoDe = tipo => join(LLAVES, `${tipo}.json`);
const esperar = ms => new Promise(r => setTimeout(r, ms));

const TIPOS = {
  easypanel: {
    titulo: 'Tu llave de EasyPanel',
    pasos: 'En tu panel de EasyPanel: <b>Settings → Server → Users</b>, en tu usuario da clic en <b>Generate API Key</b> y cópiala.',
    campos: [
      { nombre: 'panel', etiqueta: 'La dirección de tu panel (la que abres en el navegador, con https)', tipo: 'url', ejemplo: 'https://ab12cd.easypanel.host' },
      { nombre: 'llave', etiqueta: 'La llave (API key)', tipo: 'password', ejemplo: '' },
    ],
    async prueba({ panel, llave }) {
      const r = await fetch(panel.replace(/\/$/, '') + '/api/listProjects', { headers: { authorization: 'Bearer ' + llave } });
      if (r.status === 401 || r.status === 403) return { bien: false, texto: 'El panel no aceptó la llave (¿la copiaste completa?).' };
      if (r.status === 404) return { bien: false, texto: 'Ese panel no tiene la API pública: actualiza EasyPanel (versión 2.33 o más nueva).' };
      if (!r.ok) return { bien: false, texto: `El panel respondió ${r.status}.` };
      const datos = await r.json().catch(() => null);
      const n = Array.isArray(datos) ? datos.length : Array.isArray(datos?.projects) ? datos.projects.length : null;
      return { bien: true, texto: `Funciona. Tu panel tiene ${n ?? 'algunos'} proyecto(s).` };
    },
  },
};

function abreNavegador(url) {
  if (process.env.KIT_SIN_NAVEGADOR) return;   // para las pruebas automáticas
  try {
    const so = platform();
    if (so === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    else if (so === 'win32') spawn('cmd', ['/c', 'start', '""', url], { stdio: 'ignore', detached: true }).unref();
    else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  } catch {}
}

const pagina = (tipo, ficha, mensaje = '') => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${ficha.titulo}</title>
<style>body{font:17px/1.5 system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;color:#15131F}
h1{font-size:1.6rem}label{display:block;font-weight:700;margin:18px 0 6px}input{width:100%;font:inherit;padding:12px;border:1.5px solid #ccc;border-radius:10px;box-sizing:border-box}
button{margin-top:22px;font:700 1rem system-ui;padding:14px 22px;border:0;border-radius:999px;background:#4F2FE8;color:#fff;cursor:pointer}
.nota{background:#F4F2FF;padding:14px 16px;border-radius:12px}.mal{color:#B4232A;font-weight:700}.bien{color:#147D3F;font-weight:700}</style></head>
<body><h1>🔒 ${ficha.titulo}</h1><p class="nota">${ficha.pasos}<br>Esta página solo existe en tu computadora. Lo que pegues aquí NO pasa por el chat.</p>
${mensaje}<form method="post">${ficha.campos.map(c => `<label for="${c.nombre}">${c.etiqueta}</label><input id="${c.nombre}" name="${c.nombre}" type="${c.tipo}" ${c.ejemplo ? `placeholder="${c.ejemplo}"` : ''} autocomplete="off" required>`).join('')}
<button type="submit">Guardar</button></form></body></html>`;

async function servir(tipo) {
  const ficha = TIPOS[tipo];
  const ruta = '/' + randomBytes(16).toString('hex') + '/';
  let terminar;
  const listo = new Promise(r => { terminar = r; });
  const servidor = createServer(async (pide, responde) => {
    const host = pide.headers.host || '';
    if (!/^127\.0\.0\.1:\d+$/.test(host) || !pide.url.startsWith(ruta)) { responde.writeHead(404).end(); return; }
    if (pide.method === 'GET') { responde.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pagina(tipo, ficha)); return; }
    if (pide.method !== 'POST') { responde.writeHead(405).end(); return; }
    let cuerpo = '';
    for await (const trozo of pide) { cuerpo += trozo; if (cuerpo.length > 20000) break; }
    const datos = Object.fromEntries(new URLSearchParams(cuerpo));
    const faltan = ficha.campos.filter(c => !String(datos[c.nombre] || '').trim());
    const html = m => { responde.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pagina(tipo, ficha, m)); };
    if (faltan.length) return html(`<p class="mal">Falta: ${faltan.map(c => c.etiqueta).join(', ')}.</p>`);
    const limpio = Object.fromEntries(ficha.campos.map(c => [c.nombre, String(datos[c.nombre]).trim()]));
    if (limpio.panel && !/^https?:\/\/[^\s/]+/i.test(limpio.panel)) return html('<p class="mal">La dirección del panel empieza con https://</p>');
    let prueba;
    try { prueba = await ficha.prueba(limpio); } catch (e) { prueba = { bien: false, texto: 'No pude conectar con el panel (' + (e.cause?.code || e.message) + ').' }; }
    if (!prueba.bien) return html(`<p class="mal">No se guardó: ${prueba.texto}</p>`);
    mkdirSync(LLAVES, { recursive: true });
    const archivo = archivoDe(tipo);
    writeFileSync(archivo, JSON.stringify({ ...limpio, guardada: new Date().toISOString() }, null, 1), { mode: 0o600 });
    try { chmodSync(archivo, 0o600); } catch {}
    responde.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end(`<!doctype html><meta charset="utf-8"><body style="font:18px system-ui;max-width:560px;margin:60px auto;padding:0 20px"><h1>✅ Guardada</h1><p>${prueba.texto}</p><p>Ya puedes cerrar esta pestaña y regresar al chat.</p>`);
    terminar();
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${servidor.address().port}${ruta}`;
  mkdirSync(LLAVES, { recursive: true });
  writeFileSync(PUERTA, JSON.stringify({ url, tipo }), { mode: 0o600 });
  const reloj = setTimeout(() => terminar(), 10 * 60 * 1000);
  await listo;
  clearTimeout(reloj);
  try { rmSync(PUERTA); } catch {}
  setTimeout(() => process.exit(0), 300);
}

async function abrir(tipo) {
  if (!TIPOS[tipo]) { console.error(`No conozco la llave "${tipo}". Las que hay: ${Object.keys(TIPOS).join(', ')}`); process.exit(2); }
  try { rmSync(PUERTA); } catch {}
  // El servidor corre aparte (así esta orden termina enseguida y el chat no se queda esperando).
  spawn(process.execPath, [fileURLToPath(import.meta.url), '--servir', tipo], { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 50 && !existsSync(PUERTA); i++) await esperar(100);
  if (!existsSync(PUERTA)) { console.error('❌ No pude abrir la página.'); process.exit(1); }
  const { url } = JSON.parse(readFileSync(PUERTA, 'utf8'));
  abreNavegador(url);
  console.log(`\n🔒 Abre esta página en tu navegador (si no se abrió sola) y pega ahí tu llave:\n\n   ${url}\n`);
  console.log('   Solo existe en tu computadora y se cierra sola al guardar (o en 10 minutos).');
  console.log(`   Cuando digas "listo", el asistente comprueba con: ./kit.cmd poner-llave revisar ${tipo}`);
}

async function revisar(tipo) {
  const archivo = archivoDe(tipo);
  if (!existsSync(archivo)) { console.log(`❌ Todavía no hay llave de ${tipo}. Ponla con: ./kit.cmd poner-llave ${tipo}`); process.exit(1); }
  const datos = JSON.parse(readFileSync(archivo, 'utf8'));
  let r;
  try { r = await TIPOS[tipo].prueba(datos); } catch (e) { r = { bien: false, texto: 'no pude conectar (' + (e.cause?.code || e.message) + ')' }; }
  console.log(r.bien ? `✅ Llave de ${tipo}: ${r.texto}` : `❌ La llave de ${tipo} no funciona: ${r.texto}`);
  process.exit(r.bien ? 0 : 1);
}

const args = process.argv.slice(2);
if (args[0] === '--servir') await servir(args[1]);
else if (args[0] === 'revisar') await revisar(args[1]);
else if (args[0]) await abrir(args[0]);
else { console.log('Uso: ./kit.cmd poner-llave easypanel   |   ./kit.cmd poner-llave revisar easypanel'); process.exit(2); }
