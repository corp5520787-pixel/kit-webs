#!/usr/bin/env node
// easypanel.mjs — la ÚNICA puerta del kit al panel de EasyPanel. Solo toca el proyecto de TU sitio.
//
//   ./kit.cmd easypanel quien                         ¿la llave sirve? ¿qué proyectos del kit hay?
//   ./kit.cmd easypanel preparar  <sitio>             crea el proyecto y el servicio del sitio (si no existen)
//   ./kit.cmd easypanel desplegar <sitio> [--id=…]    sube el paquete (de publicar.mjs preparar) y despliega
//   ./kit.cmd easypanel dominio   <sitio> <host>      conecta un dominio con https (Let's Encrypt)
//   ./kit.cmd easypanel estado    <sitio>             cómo está el servicio y sus dominios
//   Cualquiera con --ensayo: dice qué haría, sin hacerlo.
//
// Por qué una puerta: la llave de EasyPanel ve TODO el servidor, también tu n8n, y puede borrarlo. Esta puerta:
//   - solo trabaja con proyectos que se llamen "sitio-…" y que estén en publicar.json;
//   - se niega con cualquier nombre que suene a otra cosa (n8n, bases de datos…);
//   - NO sabe borrar nada (no tiene esa función);
//   - nunca imprime la llave, y deja bitácora de cada llamada en .registro/easypanel.log.
//
// La API pública de EasyPanel (2.33 o más nueva) está en https://easypanel.io/openapi.json: GET con los datos en la
// dirección y POST con JSON, siempre con "Authorization: Bearer <llave>". El zip se sube como lo sube el propio panel
// (POST /api/upload-code/<proyecto>/<servicio>, campo "archive") y cada despliegue queda como una "acción" (listActions):
// pending → done o error. (Revisado contra la especificación y el panel de EasyPanel el 28-oct-2026.)
//
// El sitio puede vivir solo en EasyPanel (camino "easypanel") o TAMBIÉN ahí, además del hosting: publicar.json con el
// camino "hosting" y un bloque "easypanel". Así se enseña en el curso sin mover el sitio principal.
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { argumentos, carpetaDelSitio, leeJson, KIT } from './lib/util.mjs';

const { opciones, sueltos } = argumentos();
const [orden, nombreSitio, extra] = sueltos;
const ensayo = Boolean(opciones.ensayo);
const PROHIBIDOS = /n8n|postgres|mysql|maria|redis|mongo|evolution|chatwoot|supabase|minio|typebot|dify|flowise|baserow|nocodb|traefik|easypanel/i;
const esperar = ms => new Promise(r => setTimeout(r, ms));

function sale(msg, codigo = 1) { console.error('❌ ' + msg); process.exit(codigo); }

function credenciales() {
  const archivo = join(KIT, '.llaves', 'easypanel.json');
  if (!existsSync(archivo)) sale('Todavía no hay llave de EasyPanel. Ponla con: ./kit.cmd poner-llave easypanel', 2);
  const c = JSON.parse(readFileSync(archivo, 'utf8'));
  if (!/^https:\/\//.test(c.panel) && !opciones['permitir-http']) {
    sale(`Tu panel está en ${c.panel} (sin https): la llave viajaría sin cifrar. Ponle un dominio con https al panel ` +
      '(en EasyPanel: Settings → Panel domain) y vuelve a guardar la llave.', 2);
  }
  return { panel: c.panel.replace(/\/$/, ''), llave: c.llave };
}

function anota(linea) {
  try { mkdirSync(join(KIT, '.registro'), { recursive: true }); appendFileSync(join(KIT, '.registro', 'easypanel.log'), `${new Date().toISOString()} ${linea}\n`); } catch {}
}

// Revisa que un nombre sea de un sitio del kit ANTES de cualquier llamada que escriba.
function candado(proyecto, servicio) {
  if (!/^sitio-[a-z0-9-]+$/.test(proyecto)) sale(`Me niego: el proyecto "${proyecto}" no es de un sitio del kit (deben llamarse "sitio-…").`);
  if (servicio && !/^[a-z0-9-]+$/.test(servicio)) sale(`Me niego: el servicio "${servicio}" tiene un nombre raro.`);
  for (const n of [proyecto, servicio]) if (n && PROHIBIDOS.test(n)) sale(`Me niego: "${n}" suena a algo que NO es un sitio (n8n, base de datos…). Esta puerta no lo toca.`);
}

async function api(metodo, op, cuerpo, { cred, escribe = false } = {}) {
  const url = `${cred.panel}/api/${op}` + (metodo === 'GET' && cuerpo ? '?' + new URLSearchParams(cuerpo) : '');
  if (escribe && ensayo) { console.log(`   (ensayo) ${metodo} ${op} ${cuerpo ? JSON.stringify(cuerpo) : ''}`); anota(`ENSAYO ${metodo} ${op}`); return { ensayo: true }; }
  const r = await fetch(url, {
    method: metodo,
    headers: { authorization: 'Bearer ' + cred.llave, ...(metodo === 'POST' ? { 'content-type': 'application/json' } : {}) },
    body: metodo === 'POST' ? JSON.stringify(cuerpo || {}) : undefined,
  });
  anota(`${metodo} ${op} → ${r.status}`);
  const texto = await r.text();
  let datos = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  if (!r.ok) {
    const detalle = typeof datos === 'object' && datos ? (datos.message || datos.error?.message || JSON.stringify(datos).slice(0, 200)) : String(datos).slice(0, 200);
    throw new Error(`${op} respondió ${r.status}: ${detalle}`);
  }
  // Un 200 que trae "error" adentro también es un error (lección del kit de web apps).
  if (datos && typeof datos === 'object' && datos.error) throw new Error(`${op}: ${datos.error.message || JSON.stringify(datos.error).slice(0, 200)}`);
  return datos;
}

const nombresDeProyectos = lista => (Array.isArray(lista) ? lista : (lista?.projects || [])).map(p => p.name || p.projectName || p).filter(x => typeof x === 'string');

function destinoDelSitio(nombre) {
  const carpeta = carpetaDelSitio(nombre);
  const archivo = join(carpeta, 'publicar.json');
  if (!existsSync(archivo)) sale('Falta publicar.json en el sitio. Usa la skill "publicar" para decidir el camino.', 2);
  const d = leeJson(archivo);
  if (d.camino !== 'easypanel' && !d.easypanel) sale(`Este sitio se publica por el camino "${d.camino}" y su publicar.json no tiene bloque "easypanel".`, 2);
  const { proyecto, servicio } = d.easypanel || {};
  candado(proyecto, servicio);
  return { carpeta, archivo, d, proyecto, servicio };
}

// Los despliegues y construcciones del servicio (las más nuevas primero).
const acciones = (cred, proyecto, servicio) =>
  api('GET', 'listActions', { projectName: proyecto, serviceName: servicio, limit: 10 }, { cred }).then(a => Array.isArray(a) ? a : []);

// La dirección que EasyPanel da sola: <proyecto>-<servicio>.<la dirección de tu panel>, por ejemplo
// sitio-mi-negocio-web.ab12cd.easypanel.host. null si el panel no tiene una.
async function direccionAutomatica(cred, proyecto, servicio) {
  const p = await api('GET', 'getPanelDomain', null, { cred }).catch(() => null);
  return p?.defaultPanelDomain ? `${proyecto}-${servicio}.${p.defaultPanelDomain}` : null;
}

async function quien() {
  const cred = credenciales();
  const lista = nombresDeProyectos(await api('GET', 'listProjects', null, { cred }));
  const delKit = lista.filter(n => /^sitio-/.test(n));
  console.log(`✅ La llave funciona. Tu panel tiene ${lista.length} proyecto(s); del kit: ${delKit.length ? delKit.join(', ') : 'ninguno todavía'}.`);
  console.log('   (Los demás proyectos no se nombran ni se tocan.)');
}

async function preparar() {
  const { archivo, d, proyecto, servicio } = destinoDelSitio(nombreSitio);
  const cred = credenciales();
  const host = await direccionAutomatica(cred, proyecto, servicio);
  const existentes = nombresDeProyectos(await api('GET', 'listProjects', null, { cred }));
  if (!existentes.includes(proyecto)) {
    const puede = await api('GET', 'canCreateProject', null, { cred });
    if (puede === false || puede?.canCreate === false) sale('Tu plan de EasyPanel ya no deja crear más proyectos (el gratis permite 3).');
    await api('POST', 'createProject', { name: proyecto }, { cred, escribe: true });
    if (!ensayo) console.log(`   ✅ proyecto ${proyecto} creado`);
  } else console.log(`   · el proyecto ${proyecto} ya existía`);
  let hayServicio = false;
  try { await api('GET', 'inspectAppService', { projectName: proyecto, serviceName: servicio }, { cred }); hayServicio = true; } catch {}
  if (!hayServicio) {
    await api('POST', 'createAppService', {
      projectName: proyecto, serviceName: servicio,
      source: { type: 'upload' },
      build: { type: 'dockerfile', file: 'Dockerfile' },
      domains: host ? [{ host, https: true, port: 80, path: '/' }] : [],
    }, { cred, escribe: true });
    if (!ensayo) console.log(`   ✅ servicio ${servicio} creado (se construye con el Dockerfile del paquete: nginx sirviendo tu sitio)`);
  } else console.log(`   · el servicio ${servicio} ya existía`);
  // La dirección automática queda escrita en publicar.json: ahí la busca "publicar comprobar".
  if (host && !ensayo && d.easypanel?.dominio !== host) {
    d.easypanel = { ...d.easypanel, dominio: host };
    writeFileSync(archivo, JSON.stringify(d, null, 2) + '\n');
  }
  if (host) console.log(`   Tu sitio en EasyPanel se va a ver en https://${host}`);
  try {
    const ip = await api('GET', 'getServerIp', null, { cred });
    if (ip) console.log(`   La IP de tu servidor (para el DNS): ${typeof ip === 'string' ? ip : ip.ip || JSON.stringify(ip)}`);
  } catch {}
}

async function desplegar() {
  const { carpeta, proyecto, servicio } = destinoDelSitio(nombreSitio);
  const cred = credenciales();
  const pub = join(carpeta, 'publicaciones');
  const id = opciones.id || (existsSync(pub) ? (await import('node:fs')).readdirSync(pub).filter(n => /^\d{8}_\d{6}$/.test(n)).sort().at(-1) : null);
  if (!id) sale('No hay paquete. Primero: ./kit.cmd publicar preparar ' + basename(carpeta), 2);
  const inf = leeJson(join(pub, id, 'informe.json'));
  if (inf.camino !== 'easypanel') sale(`El paquete ${id} se armó para el camino "${inf.camino}". Vuelve a preparar.`, 2);
  const zip = join(pub, id, inf.zip);
  console.log(`── Subiendo ${inf.zip} a ${proyecto}/${servicio}`);
  if (ensayo) console.log(`   (ensayo) POST upload-code/${proyecto}/${servicio} (zip)`);
  else {
    const form = new FormData();
    form.append('archive', new Blob([readFileSync(zip)], { type: 'application/zip' }), inf.zip);
    const r = await fetch(`${cred.panel}/api/upload-code/${proyecto}/${servicio}`, { method: 'POST', headers: { authorization: 'Bearer ' + cred.llave }, body: form });
    anota(`POST upload-code/${proyecto}/${servicio} → ${r.status}`);
    const texto = await r.text();
    if (!r.ok) sale(`Subir el zip respondió ${r.status} (${texto.slice(0, 160)}).`);
    console.log('   ✅ subido');
  }
  console.log('── Desplegando (EasyPanel construye la imagen y la pone en vivo)');
  const antes = ensayo ? new Set() : new Set((await acciones(cred, proyecto, servicio)).map(a => a.id));
  await api('POST', 'deployAppService', { projectName: proyecto, serviceName: servicio, forceRebuild: true }, { cred, escribe: true });
  if (ensayo) return;
  // Cada construcción y despliegue es una acción del panel: pending → done (o error, con su registro).
  let listo = false;
  for (let i = 1; i <= 120 && !listo; i++) {          // hasta 10 minutos
    await esperar(5000);
    const nuevas = (await acciones(cred, proyecto, servicio).catch(() => [])).filter(a => !antes.has(a.id));
    if (!nuevas.length) continue;
    process.stdout.write(`   ${nuevas.map(a => `${a.type || 'acción'}: ${a.status}`).join(' · ')}      \r`);
    const mala = nuevas.find(a => !['pending', 'done'].includes(a.status));
    if (mala) {
      const log = (await api('GET', 'getAction', { id: mala.id }, { cred }).catch(() => null))?.log || '';
      sale(`El despliegue terminó en "${mala.status}". Lo último que dijo EasyPanel:\n${String(log).trim().split('\n').slice(-12).join('\n')}`);
    }
    listo = i >= 3 && nuevas.every(a => a.status === 'done');   // 15 s de margen por si viene otra acción detrás
  }
  if (!listo) sale('El despliegue no terminó en 10 minutos. Revisa la pestaña Deployments del servicio en el panel.');
  console.log(`\n   ✅ desplegado. Ahora comprueba: ./kit.cmd publicar comprobar ${basename(carpeta)} --id=${id}`);
}

async function dominio() {
  const { proyecto, servicio } = destinoDelSitio(nombreSitio);
  const host = String(extra || '').toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) sale('Dime el dominio así: minegocio.com (sin https:// ni /).', 2);
  const cred = credenciales();
  const actuales = await api('GET', 'listDomains', { projectName: proyecto, serviceName: servicio }, { cred }).catch(() => []);
  if (JSON.stringify(actuales).includes(`"${host}"`)) { console.log(`· ${host} ya estaba conectado a ${proyecto}/${servicio}.`); return; }
  await api('POST', 'createDomain', {
    id: randomUUID(), host, https: true, certificateResolver: 'letsencrypt', middlewares: [], path: '/', wildcard: false,
    destinationType: 'service', serviceDestination: { projectName: proyecto, serviceName: servicio, port: 80, protocol: 'http', path: '/' },
  }, { cred, escribe: true });
  console.log(`✅ ${host} conectado con https. El certificado sale solo cuando el DNS ya apunta a tu servidor (puede tardar unos minutos).`);
}

async function estado() {
  const { proyecto, servicio } = destinoDelSitio(nombreSitio);
  const cred = credenciales();
  const s = await api('GET', 'inspectAppService', { projectName: proyecto, serviceName: servicio }, { cred });
  const ultima = (await acciones(cred, proyecto, servicio).catch(() => []))[0];
  const dominios = await api('GET', 'listDomains', { projectName: proyecto, serviceName: servicio }, { cred }).catch(() => null);
  console.log(`Servicio ${proyecto}/${servicio}:`);
  console.log('  ' + JSON.stringify({ ultimaAccion: ultima ? `${ultima.type || ''} ${ultima.status}`.trim() : 'ninguna', fuente: s?.source?.type || s?.service?.source?.type }).slice(0, 300));
  if (dominios) console.log('  dominios: ' + JSON.stringify((Array.isArray(dominios) ? dominios : dominios.domains || []).map(d => d.host)).slice(0, 300));
}

try {
  if (orden === 'quien') await quien();
  else if (!nombreSitio) sale('Falta el nombre del sitio. Ejemplo: ./kit.cmd easypanel preparar mi-negocio', 2);
  else if (orden === 'preparar') await preparar();
  else if (orden === 'desplegar') await desplegar();
  else if (orden === 'dominio') await dominio();
  else if (orden === 'estado') await estado();
  else sale('Órdenes: quien · preparar · desplegar · dominio · estado', 2);
} catch (e) {
  sale(e.message.replace(/Bearer\s+\S+/g, 'Bearer ***'));
}
