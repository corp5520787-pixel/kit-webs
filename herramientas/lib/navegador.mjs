// navegador.mjs — abre Chrome (o Edge) sin ventana y habla con él por el protocolo de DevTools.
//
// Sin dependencias: Node 22 o más nuevo ya trae WebSocket y fetch.
// Usa su propio perfil temporal: no toca el Chrome de nadie, ni sus sesiones, ni sus contraseñas.
//
// Por qué existe: lo que ve la gente se MIDE en un navegador de verdad, no se adivina leyendo el archivo.
// Cinco arreglos de CSS estaban escritos y no hacían nada; solo el navegador lo podía decir.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir, platform, homedir } from 'node:os';
import { join } from 'node:path';

const esperar = ms => new Promise(r => setTimeout(r, ms));

// Ningún Chrome se queda vivo al salir, aunque el programa termine por un error (un solo aviso para todos).
const vivos = new Set();
process.once('exit', () => { for (const p of vivos) { try { p.kill('SIGKILL'); } catch {} } });

// Dónde suele vivir un navegador de la familia Chrome en cada sistema.
// En Windows, Edge viene instalado siempre: si no hay Chrome, se usa Edge.
export function buscarNavegador() {
  const propio = process.env.NAVEGADOR;
  if (propio && existsSync(propio)) return propio;
  const so = platform();
  const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
  const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LOCALAPPDATA'] || join(homedir(), 'AppData', 'Local');
  const candidatos = so === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ] : so === 'win32' ? [
    join(pf, 'Google\\Chrome\\Application\\chrome.exe'),
    join(pf86, 'Google\\Chrome\\Application\\chrome.exe'),
    join(local, 'Google\\Chrome\\Application\\chrome.exe'),
    join(pf86, 'Microsoft\\Edge\\Application\\msedge.exe'),
    join(pf, 'Microsoft\\Edge\\Application\\msedge.exe'),
  ] : [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium',
  ];
  return candidatos.find(c => existsSync(c)) || null;
}

class Pestana {
  constructor(ws) {
    this.ws = ws;
    this.siguiente = 0;
    this.pendientes = new Map();
    this.oyentes = new Map();
    ws.addEventListener('message', ev => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString());
      if (m.id && this.pendientes.has(m.id)) {
        const p = this.pendientes.get(m.id);
        this.pendientes.delete(m.id);
        clearTimeout(p.reloj);
        if (m.error) p.no(new Error(`${p.metodo}: ${m.error.message}`));
        else p.si(m.result);
      } else if (m.method) {
        for (const fn of this.oyentes.get(m.method) || []) fn(m.params);
      }
    });
  }

  manda(metodo, params = {}, limiteMs = 60000) {
    return new Promise((si, no) => {
      const id = ++this.siguiente;
      const reloj = setTimeout(() => {
        this.pendientes.delete(id);
        no(new Error(`${metodo}: el navegador no contestó en ${limiteMs / 1000} s`));
      }, limiteMs);
      this.pendientes.set(id, { si, no, metodo, reloj });
      this.ws.send(JSON.stringify({ id, method: metodo, params }));
    });
  }

  on(evento, fn) {
    if (!this.oyentes.has(evento)) this.oyentes.set(evento, []);
    this.oyentes.get(evento).push(fn);
    return () => this.oyentes.set(evento, this.oyentes.get(evento).filter(f => f !== fn));
  }

  espera(evento, limiteMs = 30000) {
    return new Promise((si, no) => {
      const quita = this.on(evento, p => { clearTimeout(reloj); quita(); si(p); });
      const reloj = setTimeout(() => { quita(); no(new Error(`no llegó ${evento} en ${limiteMs / 1000} s`)); }, limiteMs);
    });
  }

  // Abre una dirección y espera a que termine de cargar (más un respiro para lo que pinta el JavaScript).
  async ir(url, { respiro = 400, limiteMs = 45000 } = {}) {
    const cargo = this.espera('Page.loadEventFired', limiteMs);
    const r = await this.manda('Page.navigate', { url }, limiteMs);
    if (r.errorText) throw new Error(`no se pudo abrir ${url}: ${r.errorText}`);
    await cargo;
    if (respiro) await esperar(respiro);
  }

  // Corre JavaScript dentro de la página y regresa el valor (puede usar await).
  async evalua(expresion, { gesto = false } = {}) {
    const r = await this.manda('Runtime.evaluate', {
      expression: expresion, awaitPromise: true, returnByValue: true, userGesture: gesto,
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('la página tronó: ' + (d.exception?.description || d.text));
    }
    return r.result.value;
  }

  // Tamaño de pantalla. movil=true también hace que el navegador se comporte como celular (toques, viewport).
  async pantalla({ ancho, alto, movil = false, escala = 1 }) {
    await this.manda('Emulation.setDeviceMetricsOverride', {
      width: ancho, height: alto, deviceScaleFactor: escala, mobile: movil,
    });
    await this.manda('Emulation.setTouchEmulationEnabled', movil ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  }

  async menosMovimiento(si) {
    await this.manda('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: si ? 'reduce' : 'no-preference' }],
    });
  }

  // Bloquea direcciones (por ejemplo el píxel de Meta) para que una prueba no ensucie las cifras de nadie.
  async bloquea(patrones) {
    await this.manda('Network.enable');
    await this.manda('Network.setBlockedURLs', { urls: patrones });
  }

  // Foto PNG. completa=true toma la página entera, no solo lo que cabe en la pantalla.
  async foto({ completa = false } = {}) {
    let params = { format: 'png' };
    if (completa) {
      const m = await this.manda('Page.getLayoutMetrics');
      const c = m.cssContentSize || m.contentSize;
      params = { ...params, captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: Math.ceil(c.width), height: Math.min(Math.ceil(c.height), 16000), scale: 1 } };
    }
    const r = await this.manda('Page.captureScreenshot', params, 120000);
    return Buffer.from(r.data, 'base64');
  }
}

// Abre el navegador. Regresa { pestana, cerrar }. Siempre llama cerrar(): si no, queda un Chrome vivo.
export async function abrirNavegador({ argumentosExtra = [] } = {}) {
  const ejecutable = buscarNavegador();
  if (!ejecutable) {
    throw new Error('No encontré Google Chrome ni Microsoft Edge en esta computadora. ' +
      'Instala Chrome (https://www.google.com/chrome/) o pon su ruta en la variable NAVEGADOR.');
  }
  const perfil = mkdtempSync(join(tmpdir(), 'kit-sitios-'));
  const proceso = spawn(ejecutable, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${perfil}`, ...argumentosExtra, 'about:blank',
  ], { stdio: 'ignore' });

  let cerrado = false;
  const cerrar = async () => {
    if (cerrado) return;
    cerrado = true;
    try { proceso.kill(); } catch {}
    await esperar(300);
    try { proceso.kill('SIGKILL'); } catch {}
    // En Windows el perfil queda tomado unos instantes después de cerrar: se reintenta.
    for (let i = 0; i < 10; i++) {
      try { rmSync(perfil, { recursive: true, force: true }); break; } catch { await esperar(300); }
    }
  };
  vivos.add(proceso);
  proceso.once('exit', () => vivos.delete(proceso));

  // El puerto lo escoge Chrome (0 = uno libre) y lo deja escrito en su perfil: dos herramientas a la vez no chocan.
  let puerto = 0;
  let destino = null;
  for (let i = 0; i < 150 && !destino; i++) {
    try {
      if (!puerto) puerto = Number(readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0;
      if (puerto) {
        const lista = await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json();
        destino = lista.find(t => t.type === 'page');
      }
    } catch {}
    if (!destino) await esperar(200);
  }
  if (!destino) { await cerrar(); throw new Error('El navegador no arrancó en 30 s.'); }

  const ws = new WebSocket(destino.webSocketDebuggerUrl);
  await new Promise((si, no) => { ws.addEventListener('open', si, { once: true }); ws.addEventListener('error', no, { once: true }); });
  const pestana = new Pestana(ws);
  await pestana.manda('Page.enable');
  await pestana.manda('Runtime.enable');
  const cerrarTodo = async () => { try { ws.close(); } catch {} await cerrar(); };
  return { pestana, cerrar: cerrarTodo };
}
