// servidor.mjs — sirve una carpeta en http://127.0.0.1:<puerto>, como la serviría el hosting.
//
// Sirve para ver el sitio en tu compu antes de publicarlo y para revisarlo con el navegador.
// Imita lo importante del hosting: /contacto → contacto.html, carpetas → index.html, y la página 404 propia.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';

export const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf',
};

async function existe(ruta) {
  try { return (await stat(ruta)).isFile(); } catch { return false; }
}

export function servir(carpeta, { puerto = 0, silencio = true } = {}) {
  const raiz = normalize(carpeta);
  const servidor = createServer(async (pide, responde) => {
    try {
      let ruta = decodeURIComponent(new URL(pide.url, 'http://x').pathname);
      let archivo = normalize(join(raiz, ruta));
      if (archivo !== raiz && !archivo.startsWith(raiz + sep)) { responde.writeHead(403).end('no'); return; }
      const candidatos = ruta.endsWith('/')
        ? [join(archivo, 'index.html')]
        : [archivo, archivo + '.html', join(archivo, 'index.html')];
      let encontrado = null;
      for (const c of candidatos) if (await existe(c)) { encontrado = c; break; }
      let codigo = 200;
      if (!encontrado) {
        codigo = 404;
        encontrado = (await existe(join(raiz, '404.html'))) ? join(raiz, '404.html') : null;
      }
      if (!encontrado) { responde.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No existe'); return; }
      const cuerpo = await readFile(encontrado);
      responde.writeHead(codigo, {
        'content-type': TIPOS[extname(encontrado).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      responde.end(pide.method === 'HEAD' ? undefined : cuerpo);
      if (!silencio) console.log(codigo, ruta);
    } catch (e) {
      responde.writeHead(500).end(String(e.message));
    }
  });
  return new Promise((si, no) => {
    servidor.once('error', no);
    servidor.listen(puerto, '127.0.0.1', () => {
      const { port } = servidor.address();
      si({ url: `http://127.0.0.1:${port}`, cerrar: () => new Promise(r => servidor.close(() => r())) });
    });
  });
}
