#!/usr/bin/env node
// publicar.mjs — publicar con red de seguridad: nada sale sin pasar las revisiones, todo queda guardado para poder
// regresar, y "publicado" se COMPRUEBA contra lo que sirve el dominio, archivo por archivo.
//
//   ./kit.cmd publicar preparar  <sitio>         construye, revisa (todo en verde) y arma el paquete
//   ./kit.cmd publicar subir     <sitio> --url=… --clave=… --clave-rest=… [--id=…]
//                                                  (camino hosting) sube el paquete a Hostinger como site.zip
//   ./kit.cmd publicar comprobar <sitio> [--id=…]  compara lo publicado contra el paquete, byte por byte
//   ./kit.cmd publicar historial <sitio>         las publicaciones, cuál está comprobada y cuál está viva
//   ./kit.cmd publicar regresar  <sitio> [--a=…] dice qué paquete volver a subir para regresar
//
// Lo que pasa entre preparar y comprobar depende del camino, y lo dice "preparar" al terminar:
//   camino hosting   → con el conector de Hostinger: permiso de subida → ./kit.cmd publicar subir → desplegar site.zip
//   camino easypanel → ./kit.cmd easypanel desplegar <sitio>
//
// Reglas que vienen de errores reales:
//   - "Subí el archivo" no es "está publicado". Se compara lo que sirve el dominio contra lo que se mandó.
//   - Un cambio que "no se ve" casi siempre es caché: por eso se pide cada archivo con ?v= y sin caché.
//   - Siempre hay un camino de regreso exacto: el paquete anterior, comprobado, guardado con su huella.
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { connect } from 'node:tls';
import { revisarSitio } from './revisar.mjs';
import { revisarAnchos } from './ancho.mjs';
import { armaZip, leeDelZip } from './lib/zip.mjs';
import { argumentos, carpetaDelSitio, leeJson, archivosDe, md5, sello, kb, KIT } from './lib/util.mjs';

const { opciones, sueltos } = argumentos();
const [orden, nombre] = sueltos;
const AYUDA = 'Uso: ./kit.cmd publicar preparar|subir|comprobar|historial|regresar <sitio>';
if (!orden || !nombre) { console.log(AYUDA); process.exit(2); }

let carpeta;
try { carpeta = carpetaDelSitio(nombre); } catch (e) { console.error('❌ ' + e.message); process.exit(2); }
const PUBLICACIONES = join(carpeta, 'publicaciones');
const destinoArchivo = join(carpeta, 'publicar.json');

function leeDestino() {
  if (!existsSync(destinoArchivo)) {
    console.error('❌ Falta publicar.json en el sitio: todavía no se ha decidido a dónde se publica.\n' +
      '   Usa la skill "publicar" (Claude: /publicar · Codex: $publicar): pregunta el camino y lo deja escrito.');
    process.exit(2);
  }
  const d = leeJson(destinoArchivo);
  // --camino=easypanel publica TAMBIÉN en EasyPanel un sitio cuyo camino principal es el hosting (bloque "easypanel").
  if (opciones.camino) {
    if (!['hosting', 'easypanel'].includes(opciones.camino) || !d[opciones.camino]) { console.error(`❌ publicar.json no tiene el bloque "${opciones.camino}".`); process.exit(2); }
    d.camino = opciones.camino;
  }
  if (!['hosting', 'easypanel'].includes(d.camino)) { console.error('❌ publicar.json: "camino" es "hosting" o "easypanel".'); process.exit(2); }
  if (d.camino === 'hosting' && !d.hosting?.dominio) { console.error('❌ publicar.json: falta "hosting.dominio" (el sitio de Hostinger donde se publica).'); process.exit(2); }
  if (d.camino === 'hosting' && !d.hosting?.usuario) { console.error('❌ publicar.json: falta "hosting.usuario" (el usuario de Hostinger de ese sitio: sale en hosting_websites_list).'); process.exit(2); }
  if (d.camino === 'easypanel' && (!d.easypanel?.proyecto || !d.easypanel?.servicio)) { console.error('❌ publicar.json: faltan "easypanel.proyecto" y "easypanel.servicio".'); process.exit(2); }
  return d;
}

const listaPublicaciones = () => existsSync(PUBLICACIONES)
  ? readdirSync(PUBLICACIONES).filter(n => existsSync(join(PUBLICACIONES, n, 'informe.json'))).sort()
  : [];
const informe = id => leeJson(join(PUBLICACIONES, id, 'informe.json'));
const guardaInforme = (id, datos) => writeFileSync(join(PUBLICACIONES, id, 'informe.json'), JSON.stringify(datos, null, 1));

// ─────────────────────────────────────────── preparar
async function preparar() {
  const destino = leeDestino();
  const negocio = leeJson(join(carpeta, 'negocio.json'));
  console.log(`\n── 1. Construir ${basename(carpeta)} (sin borrador: no puede quedar ningún PENDIENTE)`);
  const c = spawnSync(process.execPath, [join(KIT, 'herramientas', 'construir.mjs'), carpeta], { encoding: 'utf8' });
  process.stdout.write(c.stdout.split('\n').map(l => '   ' + l).join('\n'));
  if (c.status !== 0) { console.error(c.stderr); console.error('\n❌ No se construyó: no se publica.'); process.exit(1); }

  console.log('\n── 2. Revisar (todo tiene que salir en verde)');
  const r = await revisarSitio(carpeta);
  const rojos = r.resultados.filter(x => x.estado === 'mal');
  if (rojos.length) {
    console.error(`❌ ${rojos.length} comprobación(es) en rojo. No se publica:`);
    for (const x of rojos) console.error(`   ✗ ${x.pagina} · ${x.nombre}\n       → ${x.detalle}`);
    process.exit(1);
  }
  console.log(`   ✅ ${r.resultados.length} comprobaciones en verde`);

  console.log('\n── 3. Ancho (12 pantallas, con el menú abierto)');
  const a = await revisarAnchos(carpeta);
  if (a.problemas.length) {
    console.error(`❌ ${a.problemas.length} problema(s) de ancho. No se publica:`);
    for (const p of a.problemas.slice(0, 15)) console.error('   · ' + p);
    process.exit(1);
  }
  console.log(`   ✅ ${a.revisiones} mediciones sin nada que se salga`);

  console.log('\n── 4. Armar el paquete (y guardarlo para poder regresar)');
  const salida = join(carpeta, 'salida');
  const archivos = archivosDe(salida).map(ruta => ({ ruta, datos: readFileSync(join(salida, ruta)) }));
  const manifiesto = Object.fromEntries(archivos.map(f => [f.ruta, { md5: md5(f.datos), bytes: f.datos.length }]));
  let paquete;
  if (destino.camino === 'hosting') {
    paquete = archivos;                                     // index.html en la raíz del zip
  } else {
    const servidor = join(carpeta, 'servidor');
    paquete = [
      { ruta: 'Dockerfile', datos: readFileSync(join(servidor, 'Dockerfile')) },
      { ruta: 'nginx.conf', datos: readFileSync(join(servidor, 'nginx.conf')) },
      ...archivos.filter(f => f.ruta !== '.htaccess').map(f => ({ ruta: 'sitio/' + f.ruta, datos: f.datos })),
    ];
  }
  const id = sello();
  const dir = join(PUBLICACIONES, id);
  mkdirSync(dir, { recursive: true });
  const zip = join(dir, `${basename(carpeta)}_${id}.zip`);
  writeFileSync(zip, armaZip(paquete));
  writeFileSync(join(dir, 'manifiesto.json'), JSON.stringify(manifiesto, null, 1));
  guardaInforme(id, {
    id, camino: destino.camino, dominio: negocio.dominio, zip: basename(zip), archivos: archivos.length,
    preparado: new Date().toISOString(), revision: { comprobaciones: r.resultados.length, ancho: a.revisiones },
    estado: 'preparado',
  });
  console.log(`   ✅ ${zip}\n      ${archivos.length} archivos · ${kb(readFileSync(zip).length)}`);

  console.log('\n── 5. Lo que sigue (lo hace el asistente, con el OK del dueño)');
  if (destino.camino === 'hosting') pasosHosting(destino, id);
  else console.log(`   a) ./kit.cmd easypanel desplegar ${basename(carpeta)} --id=${id}`);
  console.log(`   ${destino.camino === 'hosting' ? 'f' : 'b'}) ./kit.cmd publicar comprobar ${basename(carpeta)} --id=${id}`);
  console.log('\n   Hasta que "comprobar" diga ✅, NO está publicado.');
}

// Los pasos del camino hosting con el conector de Hostinger en línea (mcp.hostinger.com). Así lo documenta Hostinger en
// su propia guía para desplegar sin las operaciones locales: permiso de subida → subir site.zip por TUS → desplegar.
function pasosHosting(destino, id) {
  const { dominio, usuario } = destino.hosting;
  console.log(`   a) Confirmar con el dueño: se va a REEMPLAZAR todo lo que hay en ${dominio}.`);
  console.log('   b) Conector de Hostinger, operación hosting_files_generate-upload-url con:');
  console.log(`        username: ${usuario}    domain: ${dominio}`);
  console.log('      (contesta url, auth_key y rest_auth_key: son de un solo uso, para esta subida)');
  console.log(`   c) ./kit.cmd publicar subir ${basename(carpeta)} --id=${id} --url=<url> --clave=<auth_key> --clave-rest=<rest_auth_key>`);
  console.log('   d) Conector de Hostinger, operación hosting_websites_deploy-static-site-archive con:');
  console.log(`        username: ${usuario}    domain: ${dominio}    archive_path: site.zip`);
  console.log(`   e) Operación hosting_cache_clear con domain: ${dominio} (para que nadie vea la versión vieja).`);
}

// ─────────────────────────────────────────── subir (camino hosting)
// Sube el paquete revisado como site.zip, con el protocolo TUS de Hostinger (crear y luego mandar los bytes).
// Las claves de subida las da hosting_files_generate-upload-url: sirven solo para esto y no se guardan en ningún lado.
async function subir() {
  const destino = leeDestino();
  if (destino.camino !== 'hosting') { console.error('❌ "subir" es del camino hosting. En EasyPanel: ./kit.cmd easypanel desplegar'); process.exit(2); }
  const lista = listaPublicaciones();
  const id = opciones.id || lista.at(-1);
  if (!id || !lista.includes(id)) { console.error('❌ No hay un paquete preparado. Primero: ./kit.cmd publicar preparar ' + basename(carpeta)); process.exit(2); }
  const { url, clave } = opciones, claveRest = opciones['clave-rest'];
  if (!url || !clave || !claveRest) {
    console.error('❌ Faltan --url, --clave y --clave-rest: salen de la operación hosting_files_generate-upload-url del conector de Hostinger.');
    process.exit(2);
  }
  let base;
  try { base = new URL(url); } catch { console.error('❌ --url no es una dirección.'); process.exit(2); }
  const local = ['127.0.0.1', 'localhost'].includes(base.hostname);   // solo para las pruebas del kit
  if (base.protocol !== 'https:' && !local) { console.error('❌ La dirección de subida tiene que ser https.'); process.exit(2); }
  const inf = informe(id);
  const datos = readFileSync(join(PUBLICACIONES, id, inf.zip));
  const destinoUrl = url.replace(/\/$/, '') + '/site.zip?override=true';
  const comunes = { 'X-Auth': String(clave), 'X-Auth-Rest': String(claveRest), 'Tus-Resumable': '1.0.0' };
  console.log(`\n── Subiendo el paquete ${id} a ${destino.hosting.dominio} como site.zip (${kb(datos.length)})`);
  const intenta = async (que, fn) => {
    for (let i = 1; i <= 3; i++) {
      try { return await fn(); } catch (e) {
        if (i === 3) { console.error(`❌ ${que} no respondió (${e.cause?.code || e.message}). No se subió nada nuevo.`); process.exit(1); }
        await new Promise(r => setTimeout(r, 2000 * i));
      }
    }
  };
  const crea = await intenta('Crear la subida', () => fetch(destinoUrl, { method: 'POST', headers: { ...comunes, 'Upload-Length': String(datos.length), 'Upload-Offset': '0' } }));
  if (crea.status !== 201) {
    console.error(`❌ Hostinger no aceptó la subida (respondió ${crea.status}). Las claves de subida duran poco: pide otras con hosting_files_generate-upload-url y vuelve a intentar.`);
    process.exit(1);
  }
  const manda = await intenta('Mandar el paquete', () => fetch(destinoUrl, { method: 'PATCH', headers: { ...comunes, 'Content-Type': 'application/offset+octet-stream', 'Upload-Offset': '0' }, body: datos }));
  const offset = Number(manda.headers.get('upload-offset'));
  if (manda.status !== 204 || offset !== datos.length) {
    console.error(`❌ El paquete no llegó completo (respondió ${manda.status}, llegaron ${offset || 0} de ${datos.length} bytes). Vuelve a intentar.`);
    process.exit(1);
  }
  inf.subido = new Date().toISOString();
  inf.estado = inf.estado === 'comprobado' ? inf.estado : 'subido';
  guardaInforme(id, inf);
  console.log(`   ✅ site.zip subido completo: ${offset} de ${datos.length} bytes.`);
  console.log(`\n   Siguiente: hosting_websites_deploy-static-site-archive (username ${destino.hosting.usuario}, domain ${destino.hosting.dominio}, archive_path site.zip),`);
  console.log(`   luego hosting_cache_clear (domain ${destino.hosting.dominio}), y al final: ./kit.cmd publicar comprobar ${basename(carpeta)} --id=${id}`);
}

// ─────────────────────────────────────────── comprobar
function diasDeCertificado(host) {
  return new Promise(si => {
    const s = connect({ host, port: 443, servername: host, timeout: 10000 }, () => {
      const c = s.getPeerCertificate();
      s.end();
      si(c && c.valid_to ? Math.floor((new Date(c.valid_to) - Date.now()) / 86400000) : null);
    });
    s.on('error', () => si(null));
    s.on('timeout', () => { s.destroy(); si(null); });
  });
}

// El ancho y el alto de un PNG, JPG o GIF, leídos de sus primeros bytes ("1200x630"). null si no es ninguno.
function medidas(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return `${b.readUInt16LE(6)}x${b.readUInt16LE(8)}`;
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff || b[i + 1] === 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`;
      i += m === 0x01 || (m >= 0xd0 && m <= 0xd8) ? 2 : 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

async function comprobar() {
  const lista = listaPublicaciones();
  if (!lista.length) { console.error('❌ No hay publicaciones preparadas. Primero: ./kit.cmd publicar preparar ' + basename(carpeta)); process.exit(2); }
  const id = opciones.id || lista.at(-1);
  if (!lista.includes(id)) { console.error(`❌ No existe la publicación ${id}.`); process.exit(2); }
  const inf = informe(id);
  const manifiesto = leeJson(join(PUBLICACIONES, id, 'manifiesto.json'));
  const negocio = leeJson(join(carpeta, 'negocio.json'));
  // --base=… es solo para pruebas del kit (un servidor local); en la vida real se comprueba el dominio de negocio.json,
  // o la dirección de EasyPanel de publicar.json si el paquete es la copia que vive TAMBIÉN ahí.
  const pub = existsSync(destinoArchivo) ? leeJson(destinoArchivo) : {};
  const copiaEnEasypanel = inf.camino === 'easypanel' && pub.camino !== 'easypanel' ? pub.easypanel?.dominio : null;
  const base = (opciones.base || (copiaEnEasypanel ? `https://${copiaEnEasypanel}` : negocio.dominio) || '').replace(/\/$/, '');
  const deVerdad = !opciones.base;
  if (deVerdad && !/^https:\/\//.test(base)) { console.error('❌ negocio.json no tiene un dominio con https: no hay dónde comprobar.'); process.exit(2); }
  console.log(`\n── Comprobando la publicación ${id} contra ${base}`);
  const malos = [], avisos = [], optimizadas = [];
  const noSeSirven = ['.htaccess'];
  let bien = 0, robotsDeHostinger = false;
  const marca = Date.now();
  const host = new URL(base).host;
  const zip = readFileSync(join(PUBLICACIONES, id, inf.zip));
  for (const [ruta, { md5: esperado }] of Object.entries(manifiesto)) {
    if (noSeSirven.includes(ruta)) continue;
    // Las páginas se piden por su dirección limpia (/gracias, no /gracias.html), como las pide la gente.
    const limpia = ruta === 'index.html' ? '' : ruta.endsWith('/index.html') ? ruta.slice(0, -'index.html'.length) : ruta.replace(/\.html$/, '');
    const camino = ruta.endsWith('.html') ? limpia : ruta;
    const url = `${base}/${camino.split('/').map(encodeURIComponent).join('/')}?v=${marca}`;
    try {
      const r = await fetch(url, { headers: { 'cache-control': 'no-cache', pragma: 'no-cache' } });
      if (!r.ok) { malos.push(`${ruta} → HTTP ${r.status}`); continue; }
      const datos = Buffer.from(await r.arrayBuffer());
      const vivo = md5(datos);
      if (vivo === esperado) { bien++; continue; }
      // La CDN de Hostinger vuelve a comprimir los PNG y JPG (y los da en WebP a quien los acepta): el mismo dibujo con
      // otros bytes. Pasa solo si lo sirve esa CDN y la imagen sigue midiendo lo mismo que la del paquete.
      if (/\.(png|jpe?g|gif)$/i.test(ruta) && /hcdn/i.test(r.headers.get('server') || '')) {
        const original = leeDelZip(zip, inf.camino === 'easypanel' ? 'sitio/' + ruta : ruta);
        if (original && medidas(original) && medidas(original) === medidas(datos)) { optimizadas.push(ruta); continue; }
      }
      // En la dirección de prueba (…hostingersite.com) Hostinger sirve su propio robots.txt, que no deja entrar a Google.
      // Con el dominio propio se sirve el del kit.
      if (ruta === 'robots.txt' && /\.hostingersite\.com$/i.test(host)
        && /user-agent:\s*googlebot\s*\r?\n\s*disallow:\s*\/\s*(\r?\n|$)/i.test(datos.toString('utf8'))) { robotsDeHostinger = true; continue; }
      malos.push(`${ruta} → el servidor tiene OTRA versión (${vivo.slice(0, 8)} en vez de ${esperado.slice(0, 8)})`);
    } catch (e) { malos.push(`${ruta} → no respondió (${e.cause?.code || e.message})`); }
  }
  console.log(`   archivos idénticos byte a byte: ${bien} de ${Object.keys(manifiesto).length - noSeSirven.filter(x => manifiesto[x]).length}`);
  if (optimizadas.length) console.log(`   imágenes que optimizó la CDN de Hostinger (mismo tamaño, menos peso): ${optimizadas.length} · ${optimizadas.join(', ')}`);
  if (robotsDeHostinger) console.log('   robots.txt: en la dirección de prueba Hostinger pone el suyo (Google no entra); con tu dominio se usa el del kit');

  // Lo que se comprueba del servidor (no de los archivos).
  if (deVerdad) try {
    const r = await fetch(`http://${host}/`, { redirect: 'manual' });
    const destino = r.headers.get('location') || '';
    if (![301, 302, 307, 308].includes(r.status) || !destino.startsWith('https://')) malos.push(`http://${host}/ no manda a https (responde ${r.status})`);
  } catch (e) { avisos.push(`no pude probar http:// (${e.cause?.code || e.message})`); }
  if (deVerdad && inf.camino === 'hosting') try {
    const r = await fetch(`${base}/site.zip?v=${marca}`, { method: 'HEAD' });
    if (r.status === 200) malos.push('el paquete site.zip se puede descargar desde el sitio (debe dar 404): vuelve a construir y publicar');
  } catch {}
  try {
    const r = await fetch(`${base}/esta-pagina-no-existe-${marca}`);
    if (r.status !== 404) malos.push(`una página que no existe responde ${r.status} (debe ser 404)`);
  } catch (e) { malos.push('la prueba de 404 no respondió'); }
  try {
    const r = await fetch(`${base}/?v=${marca}`);
    const h = r.headers;
    const faltan = ['x-content-type-options', 'referrer-policy', 'strict-transport-security'].filter(k => !h.get(k));
    if (faltan.length) avisos.push(`encabezados de seguridad que no llegan: ${faltan.join(', ')}`);
    if (!/no-cache|no-store|max-age=0/.test(h.get('cache-control') || '')) avisos.push(`el HTML se guarda en caché (cache-control: ${h.get('cache-control') || 'nada'})`);
  } catch {}
  const conHuella = Object.keys(manifiesto).find(r => /\.[0-9a-f]{8}\.(css|js|webp|jpg|png|svg|woff2)$/.test(r));
  if (conHuella) {
    try {
      const r = await fetch(`${base}/${conHuella}`);
      if (!/immutable|max-age=31536000/.test(r.headers.get('cache-control') || '')) avisos.push(`los archivos con huella no se guardan un año (cache-control: ${r.headers.get('cache-control') || 'nada'})`);
    } catch {}
  }
  const dias = deVerdad ? await diasDeCertificado(host) : 999;
  if (!deVerdad) avisos.push('prueba local (--base): no se revisaron https ni certificado');
  if (dias === null) malos.push(`no pude leer el certificado https de ${host}`);
  else if (dias < 14) malos.push(`el certificado https vence en ${dias} días`);
  else if (deVerdad) console.log(`   certificado https: vigente (${dias} días)`);

  for (const a of avisos) console.log('   ⚠️  ' + a);
  if (malos.length) {
    console.log(`\n❌ NO está publicado como debe (${malos.length}):`);
    for (const m of malos.slice(0, 20)) console.log('   · ' + m);
    if (malos.some(m => m.includes('OTRA versión'))) console.log('\n   Si acabas de subirlo: puede ser caché del hosting. Límpiala (hosting_cache_clear) y vuelve a comprobar.');
    console.log(`   Para regresar a la última versión buena: ./kit.cmd publicar regresar ${basename(carpeta)}`);
    inf.estado = 'fallo_comprobacion';
    inf.comprobado = new Date().toISOString();
    inf.problemas = malos;
    guardaInforme(id, inf);
    process.exit(1);
  }
  inf.estado = 'comprobado';
  inf.comprobado = new Date().toISOString();
  guardaInforme(id, inf);
  writeFileSync(join(PUBLICACIONES, 'viva.json'), JSON.stringify({ id, comprobado: inf.comprobado }, null, 1));
  console.log(`\n✅ PUBLICADO Y COMPROBADO · ${base}\n   Ahora: ./kit.cmd revisar ${basename(carpeta)} --vivo   (las revisiones contra lo publicado)`);
}

// ─────────────────────────────────────────── historial y regresar
function historial() {
  const lista = listaPublicaciones();
  if (!lista.length) { console.log('Todavía no hay publicaciones.'); return; }
  const viva = existsSync(join(PUBLICACIONES, 'viva.json')) ? leeJson(join(PUBLICACIONES, 'viva.json')).id : null;
  console.log('\nPublicaciones (la más nueva al final):');
  for (const id of lista) {
    const i = informe(id);
    console.log(`  ${id === viva ? '▶' : ' '} ${id}  ${i.estado.padEnd(19)} ${i.camino}  ${i.archivos} archivos` + (id === viva ? '   ← la que está viva y comprobada' : ''));
  }
}

function regresar() {
  const lista = listaPublicaciones().filter(id => informe(id).estado === 'comprobado');
  const viva = existsSync(join(PUBLICACIONES, 'viva.json')) ? leeJson(join(PUBLICACIONES, 'viva.json')).id : null;
  let a = opciones.a;
  if (!a) {
    const anteriores = lista.filter(id => id !== viva && (!viva || id < viva));
    a = anteriores.at(-1);
  }
  if (!a || !lista.includes(a)) { console.error('❌ No hay una publicación anterior comprobada a la cual regresar.'); historial(); process.exit(1); }
  const destino = leeDestino();
  const i = informe(a);
  const zip = resolve(join(PUBLICACIONES, a, i.zip));
  console.log(`\nPara regresar a ${a} (comprobada el ${i.comprobado}):`);
  if (destino.camino === 'hosting') pasosHosting(destino, a);
  else console.log(`   a) ./kit.cmd easypanel desplegar ${basename(carpeta)} --id=${a}`);
  console.log(`   ${destino.camino === 'hosting' ? 'f' : 'b'}) ./kit.cmd publicar comprobar ${basename(carpeta)} --id=${a}`);
  console.log(`   (el paquete de regreso: ${zip})`);
}

if (orden === 'preparar') await preparar();
else if (orden === 'subir') await subir();
else if (orden === 'comprobar') await comprobar();
else if (orden === 'historial') historial();
else if (orden === 'regresar') regresar();
else { console.log(AYUDA); process.exit(2); }
