// imagenes.mjs — optimiza las imágenes del sitio usando el propio Chrome (sin instalar nada).
//
// Cada foto sale en WebP y en varios anchos (para que un celular no baje la foto de una compu),
// con su ancho y alto escritos (para que la página no brinque al cargar).
//
// Por qué: una página lenta pierde gente antes de que vea nada. Y una cicatriz: cuando las fotos
// venían de un servidor ajeno, servían los originales gigantes aunque se pidiera una más chica.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { abrirNavegador } from './navegador.mjs';
import { servir } from './servidor.mjs';
import { md5, asegura } from './util.mjs';

const VERSION_CACHE = 'v1';

const CODIGO_PAGINA = `
window.__b64 = blob => new Promise((si, no) => {
  const r = new FileReader();
  r.onload = () => si(String(r.result).split(',')[1]);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
window.__abre = async url => {
  const blob = await (await fetch(url)).blob();
  if (blob.type === 'image/svg+xml' || url.toLowerCase().endsWith('.svg')) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
    return { fuente: img, W: w, H: h, esSvg: true };
  }
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  return { fuente: bmp, W: bmp.width, H: bmp.height, blob, esSvg: false };
};
window.__dibuja = async (a, w, h, recorte, fondo, margen) => {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (fondo) { ctx.fillStyle = fondo; ctx.fillRect(0, 0, w, h); }
  if (recorte) {
    ctx.drawImage(a.fuente, recorte.x, recorte.y, recorte.w, recorte.h, 0, 0, w, h);
  } else if (margen != null) {
    const caja = Math.round(Math.min(w, h) * (1 - 2 * margen));
    const k = Math.min(caja / a.W, caja / a.H);
    const dw = Math.round(a.W * k), dh = Math.round(a.H * k);
    ctx.drawImage(a.fuente, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
  } else if (!a.esSvg && a.blob) {
    const bmp = await createImageBitmap(a.blob, { imageOrientation: 'from-image', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    ctx.drawImage(bmp, 0, 0);
  } else {
    ctx.drawImage(a.fuente, 0, 0, w, h);
  }
  return c;
};
window.__anchos = async (url, anchos, calidad) => {
  const a = await __abre(url);
  const fuera = [];
  for (const w of anchos) {
    const h = Math.round(a.H * w / a.W);
    const c = await __dibuja(a, w, h);
    fuera.push({ w, h, b64: await __b64(await c.convertToBlob({ type: 'image/webp', quality: calidad })) });
  }
  return { W: a.W, H: a.H, fuera };
};
window.__mide = async url => { const a = await __abre(url); return { W: a.W, H: a.H }; };
window.__social = async (url, w, h, calidad) => {
  const a = await __abre(url);
  const k = Math.max(w / a.W, h / a.H);
  const rw = w / k, rh = h / k;
  const recorte = { x: (a.W - rw) / 2, y: (a.H - rh) / 2, w: rw, h: rh };
  const c = await __dibuja(a, w, h, recorte);
  return __b64(await c.convertToBlob({ type: 'image/jpeg', quality: calidad }));
};
window.__icono = async (url, lado, fondo, margen) => {
  const a = await __abre(url);
  const c = await __dibuja(a, lado, lado, null, fondo, margen);
  return __b64(await c.convertToBlob({ type: 'image/png' }));
};
`;

// Abre un "taller" de imágenes sobre la carpeta del sitio. Al terminar, llama cerrar().
export async function abrirTaller(carpetaSitio, carpetaCache) {
  asegura(carpetaCache);
  const srv = await servir(carpetaSitio);
  let nav;
  try {
    nav = await abrirNavegador();
    await nav.pestana.ir(srv.url + '/__taller_de_imagenes__', { respiro: 0 });
    await nav.pestana.evalua(CODIGO_PAGINA);
  } catch (e) {
    if (nav) await nav.cerrar();
    await srv.cerrar();
    throw e;
  }
  const { pestana } = nav;
  const url = rel => srv.url + '/' + rel.split('/').map(encodeURIComponent).join('/');
  const llave = (rel, extra) => md5(Buffer.concat([readFileSync(join(carpetaSitio, rel)), Buffer.from(VERSION_CACHE + JSON.stringify(extra))]));

  return {
    // Mide una imagen (ancho y alto naturales).
    async mide(rel) {
      return pestana.evalua(`__mide(${JSON.stringify(url(rel))})`);
    },

    // Varios anchos en WebP. Regresa { W, H, salidas: [{ w, h, datos }] }.
    async anchos(rel, anchosPedidos, calidad = 0.82) {
      const clave = llave(rel, { anchosPedidos, calidad });
      const meta = join(carpetaCache, clave + '.json');
      if (existsSync(meta)) {
        const m = JSON.parse(readFileSync(meta, 'utf8'));
        const salidas = m.salidas.map(s => ({ ...s, datos: readFileSync(join(carpetaCache, `${clave}-${s.w}.webp`)) }));
        if (salidas.every(s => s.datos.length)) return { W: m.W, H: m.H, salidas };
      }
      const { W, H } = await this.mide(rel);
      let lista = [...new Set(anchosPedidos.filter(w => w < W))];
      if (!lista.length || Math.max(...lista) < W * 0.9) lista.push(Math.min(W, Math.max(...anchosPedidos)));
      lista = [...new Set(lista)].sort((a, b) => a - b);
      const r = await pestana.evalua(`__anchos(${JSON.stringify(url(rel))}, ${JSON.stringify(lista)}, ${calidad})`);
      const salidas = r.fuera.map(s => ({ w: s.w, h: s.h, datos: Buffer.from(s.b64, 'base64') }));
      for (const s of salidas) writeFileSync(join(carpetaCache, `${clave}-${s.w}.webp`), s.datos);
      writeFileSync(meta, JSON.stringify({ W: r.W, H: r.H, salidas: salidas.map(({ w, h }) => ({ w, h })) }));
      return { W: r.W, H: r.H, salidas };
    },

    // Imagen para cuando se comparte el enlace (WhatsApp, Facebook): 1200×630 en JPEG, recortada al centro.
    async social(rel, ancho = 1200, alto = 630) {
      const clave = llave(rel, { social: [ancho, alto] });
      const archivo = join(carpetaCache, clave + '-social.jpg');
      if (existsSync(archivo)) return readFileSync(archivo);
      const datos = Buffer.from(await pestana.evalua(`__social(${JSON.stringify(url(rel))}, ${ancho}, ${alto}, 0.86)`), 'base64');
      writeFileSync(archivo, datos);
      return datos;
    },

    // Ícono cuadrado en PNG (pestaña del navegador, pantalla de inicio del celular).
    async icono(rel, lado, { fondo = null, margen = 0 } = {}) {
      const clave = llave(rel, { icono: lado, fondo, margen });
      const archivo = join(carpetaCache, `${clave}-icono-${lado}.png`);
      if (existsSync(archivo)) return readFileSync(archivo);
      const datos = Buffer.from(await pestana.evalua(
        `__icono(${JSON.stringify(url(rel))}, ${lado}, ${JSON.stringify(fondo)}, ${margen})`), 'base64');
      asegura(dirname(archivo));
      writeFileSync(archivo, datos);
      return datos;
    },

    async cerrar() { await nav.cerrar(); await srv.cerrar(); },
  };
}
