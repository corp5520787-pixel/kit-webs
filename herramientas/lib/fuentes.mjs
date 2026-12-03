// fuentes.mjs — baja las tipografías de Google Fonts y las deja DENTRO del sitio.
//
// Por qué: servirlas desde tu propio dominio carga más rápido (una conexión menos) y no le avisa a un
// tercero de cada visita. Solo se bajan los alfabetos que usa el español (latin y latin-ext).
// Si no hay internet al construir, el sitio sale con las tipografías del sistema y lo avisa.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { asegura, huella } from './util.mjs';

const NAVEGADOR_MODERNO = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const ALFABETOS = ['latin', 'latin-ext'];

const nombreArchivo = familia => familia.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function bajar(url, comoTexto) {
  const r = await fetch(url, { headers: { 'user-agent': NAVEGADOR_MODERNO } });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`);
  return comoTexto ? r.text() : Buffer.from(await r.arrayBuffer());
}

// familias: [{ familia: 'Inter', pesos: [400, 700] }]
// Regresa { css, archivos: [{ ruta, datos }], precargas: [ruta], avisos: [] }
export async function alojarFuentes(familias, { carpetaCache, base = '/' }) {
  asegura(carpetaCache);
  const avisos = [];
  const archivos = [];
  const precargas = [];
  let css = '';
  for (const { familia, pesos } of familias) {
    const pesosOrdenados = [...new Set(pesos)].sort((a, b) => a - b);
    const consulta = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(familia).replace(/%20/g, '+')}` +
      `:wght@${pesosOrdenados.join(';')}&display=swap`;
    const claveCss = join(carpetaCache, `css-${huella(Buffer.from(consulta), 12)}.css`);
    let hoja;
    try {
      hoja = existsSync(claveCss) ? readFileSync(claveCss, 'utf8') : await bajar(consulta, true);
      if (!existsSync(claveCss)) writeFileSync(claveCss, hoja);
    } catch (e) {
      avisos.push(`No pude bajar la tipografía "${familia}" (${e.message}). Sale con la del sistema.`);
      continue;
    }
    // Cada bloque viene precedido de un comentario con su alfabeto: /* latin */ @font-face {...}
    const bloques = [...hoja.matchAll(/\/\*\s*([a-z-]+)\s*\*\/\s*(@font-face\s*{[^}]+})/g)];
    if (!bloques.length) { avisos.push(`Google Fonts no regresó "${familia}". ¿Está bien escrito el nombre?`); continue; }
    let archivosDeLaFamilia = 0;
    for (const [, alfabeto, bloque] of bloques) {
      if (!ALFABETOS.includes(alfabeto)) continue;
      // La dirección a veces termina en .woff2 y a veces es "…/l/font?kit=…" (Google cambia según la familia).
      // Lo que manda es el format('woff2') que va junto.
      const m = /url\((https:[^)]+)\)\s*format\(['"]woff2['"]\)/.exec(bloque);
      if (!m) continue;
      const claveFuente = join(carpetaCache, `f-${huella(Buffer.from(m[1]), 16)}.woff2`);
      let datos;
      try {
        datos = existsSync(claveFuente) ? readFileSync(claveFuente) : await bajar(m[1], false);
        if (!existsSync(claveFuente)) writeFileSync(claveFuente, datos);
      } catch (e) {
        avisos.push(`No pude bajar un archivo de "${familia}" (${e.message}).`);
        continue;
      }
      const ruta = `fuentes/${nombreArchivo(familia)}-${alfabeto}.${huella(datos)}.woff2`;
      if (!archivos.some(a => a.ruta === ruta)) archivos.push({ ruta, datos });
      css += bloque.replace(m[1], base + ruta) + '\n';
      archivosDeLaFamilia++;
      if (alfabeto === 'latin' && !precargas.includes(ruta)) precargas.push(ruta);
    }
    // Nunca en silencio: si una familia no dejó ningún archivo, se dice (antes se saltaba callada y salía otra letra).
    if (!archivosDeLaFamilia) avisos.push(`La tipografía "${familia}" no dejó ningún archivo (Google cambió algo). Sale con la del sistema; revisa fuentes.mjs.`);
  }
  return { css: compacta(css), archivos, precargas: precargas.slice(0, 2), avisos };
}

// Google manda un bloque por cada peso aunque todos apunten al MISMO archivo (fuentes variables).
// Se juntan en uno solo con el rango de pesos ("font-weight: 400 700"): menos CSS, mismo resultado.
function compacta(css) {
  const grupos = new Map();
  for (const [, cuerpo] of css.matchAll(/@font-face\s*{([^}]+)}/g)) {
    const prop = k => (new RegExp(`${k}\\s*:\\s*([^;]+);`).exec(cuerpo) || [])[1]?.trim();
    const clave = [prop('font-family'), prop('font-style'), prop('src'), prop('unicode-range')].join('|');
    if (!grupos.has(clave)) grupos.set(clave, { familia: prop('font-family'), estilo: prop('font-style') || 'normal',
      src: prop('src'), rango: prop('unicode-range'), pesos: [] });
    grupos.get(clave).pesos.push(Number(prop('font-weight')) || 400);
  }
  return [...grupos.values()].map(g => {
    const min = Math.min(...g.pesos), max = Math.max(...g.pesos);
    const peso = min === max ? `${min}` : `${min} ${max}`;
    return `@font-face{font-family:${g.familia};font-style:${g.estilo};font-weight:${peso};font-display:swap;` +
      `src:${g.src};unicode-range:${g.rango}}`;
  }).join('\n');
}
