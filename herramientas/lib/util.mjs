// util.mjs — piezas chicas que usan todas las herramientas del kit.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join, resolve, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SITIOS = join(KIT, 'sitios');

export const md5 = buf => createHash('md5').update(buf).digest('hex');
export const huella = (buf, n = 8) => createHash('sha256').update(buf).digest('hex').slice(0, n);

export const escapaHtml = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Todos los archivos de una carpeta, con su ruta relativa (siempre con "/", también en Windows).
export function archivosDe(carpeta, { ignora = [] } = {}) {
  const fuera = [];
  if (!existsSync(carpeta)) return fuera;
  const recorre = dir => {
    for (const nombre of readdirSync(dir)) {
      if (nombre === '.DS_Store' || nombre === 'Thumbs.db') continue;
      const ruta = join(dir, nombre);
      const rel = relative(carpeta, ruta).split(sep).join('/');
      if (ignora.some(i => rel === i || rel.startsWith(i + '/'))) continue;
      if (statSync(ruta).isDirectory()) recorre(ruta);
      else fuera.push(rel);
    }
  };
  recorre(carpeta);
  return fuera.sort();
}

export function asegura(carpeta) { mkdirSync(carpeta, { recursive: true }); return carpeta; }

// Borra una carpeta SOLO si está dentro de la que se espera. Un error en una ruta nunca debe borrar de más.
export function borraDentroDe(carpeta, dentroDe) {
  const c = resolve(carpeta), d = resolve(dentroDe);
  if (!c.startsWith(d + sep)) throw new Error(`Me negué a borrar ${c}: no está dentro de ${d}`);
  rmSync(c, { recursive: true, force: true });
}

// Lee un JSON y, si está mal escrito, dice en qué línea (no "Unexpected token" a secas).
export function leeJson(ruta) {
  const texto = readFileSync(ruta, 'utf8');
  try { return JSON.parse(texto); } catch (e) {
    const m = /position (\d+)/.exec(e.message);
    let donde = '';
    if (m) {
      const antes = texto.slice(0, Number(m[1]));
      const linea = antes.split('\n').length;
      donde = ` (línea ${linea}: "${texto.split('\n')[linea - 1].trim().slice(0, 80)}")`;
    }
    throw new Error(`${ruta} no es un JSON válido${donde}. Revisa comas y comillas.`);
  }
}

// Ubica la carpeta de un sitio: por nombre (dentro de sitios/) o por ruta.
export function carpetaDelSitio(nombre) {
  if (!nombre) throw new Error('Falta el nombre del sitio. Ejemplo: ./kit.cmd construir mi-negocio');
  const directo = resolve(nombre);
  if (existsSync(join(directo, 'negocio.json'))) return directo;
  const enSitios = join(SITIOS, nombre);
  if (existsSync(join(enSitios, 'negocio.json'))) return enSitios;
  const hay = existsSync(SITIOS) ? readdirSync(SITIOS).filter(n => existsSync(join(SITIOS, n, 'negocio.json'))) : [];
  throw new Error(`No encontré el sitio "${nombre}". ` + (hay.length ? `Los que hay: ${hay.join(', ')}` : 'Todavía no hay sitios en sitios/.'));
}

export const sello = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export const kb = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;

export function argumentos(argv = process.argv.slice(2)) {
  const opciones = {}, sueltos = [];
  for (const a of argv) {
    if (a.startsWith('--')) {
      const [k, ...v] = a.slice(2).split('=');
      opciones[k] = v.length ? v.join('=') : true;
    } else sueltos.push(a);
  }
  return { opciones, sueltos };
}
