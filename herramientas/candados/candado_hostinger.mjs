#!/usr/bin/env node
// candado_hostinger.mjs — candado técnico (no solo una advertencia) para el conector de Hostinger.
//
// Lo corren Claude Code y Codex ANTES de cada llamada a una herramienta MCP (hook "PreToolUse", el mismo formato en las
// dos), a través de ./kit.cmd candado. Si la operación no está permitida, sale con código 2 y la llamada NO ocurre.
//
// Desde el kit 1.1 el conector es el de Hostinger en línea (mcp.hostinger.com), que expone más de 300 operaciones de
// TODOS sus productos. Por eso el candado es una LISTA DE PERMITIDAS: solo pasa lo que el kit usa para publicar un
// sitio, ponerle dominio y revisarlo. Todo lo demás se bloquea, incluidas las operaciones que Hostinger agregue mañana.
//
// Nunca pasa:
//   1. Lo que cuesta dinero: comprar, renovar, pagar.
//   2. Lo que destruye y no tiene vuelta: borrar sitios, bases de datos, registros DNS; reinstalar o apagar el VPS (ahí
//      vive el n8n del alumno); cambiar nameservers; mandar un dominio a otro proveedor.
//   3. Subir o publicar en un sitio que NO esté dado de alta en el kit (publicar en el sitio equivocado borra lo que haya
//      ahí: es el error más caro que existe).
//   4. Las formas de publicar que el kit no usa (WordPress, apps de Node, Git, crons).
// Si de verdad hace falta algo de esto, lo hace el DUEÑO a mano en hPanel, sabiendo lo que hace.
import { readFileSync, readdirSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GRUPOS = /^(billing|domains|dns|vps|hosting|mail|reach|ecommerce|horizons|agency[-_]hosting|wordpress)_/;
// Codex cambia los guiones de los NOMBRES de herramientas por guiones bajos: se comparan sin distinguir uno de otro.
const n = s => String(s || '').replace(/-/g, '_');

// Lo que el kit SÍ hace con Hostinger (además de ver: ver nunca rompe nada).
const PERMITIDAS = new Set([
  'hosting_websites_create', 'hosting_websites_list-setups', 'hosting_domains_generate-free-subdomain',
  'hosting_domains_create-website-parked', 'hosting_domains_verify-ownership',
  'hosting_files_generate-upload-url', 'hosting_websites_deploy-static-site-archive', 'hosting_deploy-static-website',
  'hosting_cache_clear', 'hosting_cache_clear-website', 'hosting_ssl_install', 'hosting_ssl_toggle-https-redirect',
  'dns_records_update', 'dns_records_validate', 'domains_availability_check',
]);
// (28-oct-2026: Hostinger renombró hosting_cache_clear-website a hosting_cache_clear. Se quedan los dos nombres.)
// Ver: listar y consultar. Ninguna de estas cambia nada.
const ES_LECTURA = /^(hosting|dns|domains|vps)_[a-z_]+?_(list|get)(_[a-z_]+)?$|^(hosting_ssl_status|hosting_files_list_website_and_directories|domains_portfolio_renewal_information|domains_whois_usage)$/;
// Solo en un sitio dado de alta en sitios/<nombre>/publicar.json.
const SOLO_SITIOS_DEL_KIT = new Set(['hosting_files_generate-upload-url', 'hosting_websites_deploy-static-site-archive', 'hosting_deploy-static-website',
  'hosting_cache_clear', 'hosting_cache_clear-website']);
// Para dar un motivo claro (todas están fuera de la lista de permitidas de todos modos).
const MOTIVOS = [
  [/^billing_|purchase|renew/, 'cuesta dinero'],
  [/claim-free/, 'reclamar el dominio gratis lo haces tú en hPanel, con un clic, eligiendo bien el nombre'],
  [/^domains_(move|transfer)_|authorization-code|update-nameservers|disable-lock/, 'mueve el dominio o le quita su protección'],
  [/^domains_whois_|privacy-protection/, 'cambia los datos del dueño del dominio'],
  [/^dns_(records_(delete|reset)|snapshots_restore)$/, 'borra o restaura el DNS (puede tumbar tu correo)'],
  [/^vps_/, 'toca el servidor donde vive tu n8n'],
  [/delete|reset|uninstall|repair|change-password/, 'borra o cambia algo que no tiene vuelta'],
  [/^hosting_(nodejs_|deploy-js-application|import-wordpress-website|deploy-wordpress-|git_)|^wordpress_/, 'es otra forma de publicar que el kit no usa'],
  [/^hosting_(cron-jobs|databases|php)_/, 'el kit no usa tareas programadas, bases de datos ni PHP'],
];

function dominiosDelKit() {
  const dominios = new Set();
  const sitios = join(KIT, 'sitios');
  if (!existsSync(sitios)) return dominios;
  for (const n of readdirSync(sitios)) {
    const p = join(sitios, n, 'publicar.json');
    if (!existsSync(p)) continue;
    try {
      const d = JSON.parse(readFileSync(p, 'utf8'));
      if (d.camino === 'hosting' && d.hosting?.dominio) dominios.add(String(d.hosting.dominio).toLowerCase());
    } catch {}
  }
  return dominios;
}

// Los dominios cuyo DNS puede tocar el kit: los de los sitios dados de alta (publicar.json y el dominio de negocio.json).
function dominiosDNS() {
  const dominios = dominiosDelKit();
  const sitios = join(KIT, 'sitios');
  if (existsSync(sitios)) for (const s of readdirSync(sitios)) {
    const p = join(sitios, s, 'negocio.json');
    if (!existsSync(p)) continue;
    try {
      const d = JSON.parse(readFileSync(p, 'utf8')).dominio;
      if (/^https?:\/\//.test(d || '')) dominios.add(new URL(d).hostname.toLowerCase().replace(/^www\./, ''));
    } catch {}
  }
  return dominios;
}
const zonaDelKit = (zona, dominios) => [...dominios].some(d => d === zona || d.endsWith('.' + zona));

function anota(linea) {
  try {
    mkdirSync(join(KIT, '.registro'), { recursive: true });
    appendFileSync(join(KIT, '.registro', 'candados.log'), `${new Date().toISOString()} ${linea}\n`);
  } catch {}
}

function niega(motivo) {
  anota('BLOQUEADO ' + motivo);
  process.stderr.write(`🔒 Candado del kit: ${motivo}\nNo se hizo nada. Si de verdad hace falta, lo hace el dueño a mano en hPanel.\n`);
  process.exit(2);
}

let entrada = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { entrada += d; });
process.stdin.on('end', () => {
  let datos;
  try { datos = JSON.parse(entrada || '{}'); } catch { niega('no pude leer qué herramienta se iba a usar'); }
  const herramienta = String(datos.tool_name || '');
  const args = datos.tool_input || {};
  // El nombre de la herramienta MCP es mcp__<servidor>__<herramienta> (Codex convierte guiones en guiones bajos).
  const propia = herramienta.split('__').slice(2).join('__');
  if (/^search$/.test(propia)) process.exit(0);   // buscar en el catálogo no hace nada

  // Dos formas de llamar: execute/multi-execute con { operation, params }, o una herramienta por operación.
  let pasos = Array.isArray(args.steps) ? args.steps : (args.operation ? [args] : []);
  if (!pasos.length && GRUPOS.test(propia)) pasos = [{ operation: propia, params: args }];
  const deHostinger = /hostinger/i.test(herramienta) || pasos.some(p => GRUPOS.test(String(p.operation || '')));
  if (!deHostinger) process.exit(0);
  if (!pasos.length) niega(`no reconozco la herramienta "${herramienta}" del conector de Hostinger, así que no la dejo pasar.`);

  const permitidos = dominiosDelKit();
  const deDns = dominiosDNS();
  for (const paso of pasos) {
    const op = String(paso.operation || '');
    if (!op) niega('una de las acciones no dice qué operación es.');
    if (![...PERMITIDAS].some(p => n(p) === n(op)) && !ES_LECTURA.test(n(op))) {
      const motivo = MOTIVOS.find(([re]) => re.test(op) || re.test(n(op)) || re.test(op.replace(/_/g, '-')));
      niega(`la operación "${op}" no está permitida en este kit${motivo ? ` (${motivo[1]})` : ' (el kit no la usa)'}.`);
    }
    if (n(op) === 'dns_records_update') {
      const zona = String(paso.params?.domain || '').toLowerCase();
      if (!zona || !zonaDelKit(zona, deDns)) {
        niega(`solo se cambia el DNS de los dominios de tus sitios del kit; "${zona || '(sin dominio)'}" no es de ninguno` +
          (deDns.size ? ` (los del kit: ${[...deDns].join(', ')}).` : ' (todavía no hay ninguno).'));
      }
      const registros = Array.isArray(paso.params?.zone) ? paso.params.zone : [];
      const delCorreo = registros.filter(r => /^(MX|TXT)$/i.test(String(r.type || '')) || /(^|\.)_(dmarc|domainkey)|_domainkey/i.test(String(r.name || '')));
      if (paso.params?.overwrite === true && delCorreo.length) {
        niega('reemplazar registros MX o TXT puede tumbar el correo (y la verificación de otros servicios). ' +
          'Se agregan sin reemplazar: overwrite tiene que ser false.');
      }
    }
    if ([...SOLO_SITIOS_DEL_KIT].some(p => n(p) === n(op))) {
      const dominio = String(paso.params?.domain || '').toLowerCase();
      if (!dominio || !permitidos.has(dominio)) {
        niega(`solo se sube, se publica y se limpia la caché de un sitio dado de alta en sitios/<nombre>/publicar.json (camino hosting). ` +
          `"${dominio || '(sin dominio)'}" no está${permitidos.size ? `; los dados de alta son: ${[...permitidos].join(', ')}` : ' y todavía no hay ninguno'}.`);
      }
      if (paso.params?.removeArchive === true) niega('removeArchive debe ser false: el paquete se guarda para poder regresar.');
      if (n(op) === n('hosting_websites_deploy-static-site-archive') && paso.params?.archive_path !== 'site.zip') {
        niega('el kit solo despliega el paquete que acaba de subir y revisar: archive_path tiene que ser "site.zip".');
      }
    }
  }
  anota('PERMITIDO ' + pasos.map(p => p.operation).filter(Boolean).join(', '));
  process.exit(0);
});
