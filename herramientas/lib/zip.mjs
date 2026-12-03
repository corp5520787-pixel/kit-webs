// zip.mjs — arma un .zip sin instalar nada (Node trae la compresión y el CRC32).
//
// Hostinger recibe el sitio completo como un zip y lo despliega de un jalón.
// Regla: index.html va en la RAÍZ del zip, no dentro de una carpeta.
import { deflateRawSync, inflateRawSync, crc32 } from 'node:zlib';

// Saca un archivo de un zip armado por armaZip (los tamaños van en cada encabezado local). null si no está.
export function leeDelZip(zip, ruta) {
  for (let i = 0; i + 30 <= zip.length && zip.readUInt32LE(i) === 0x04034b50;) {
    const metodo = zip.readUInt16LE(i + 8), tam = zip.readUInt32LE(i + 18);
    const largo = zip.readUInt16LE(i + 26), extra = zip.readUInt16LE(i + 28);
    const inicio = i + 30 + largo + extra;
    if (zip.toString('utf8', i + 30, i + 30 + largo) === ruta) {
      const cuerpo = zip.subarray(inicio, inicio + tam);
      return metodo === 8 ? inflateRawSync(cuerpo) : cuerpo;
    }
    i = inicio + tam;
  }
  return null;
}

function horaDos(fecha) {
  const t = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2);
  const d = ((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
  return { t, d };
}

// archivos: [{ ruta: 'index.html', datos: Buffer, modo? }]   modo: permisos Unix (por ejemplo 0o755 para un script).
// Los permisos sí importan: en Mac, ./kit.cmd tiene que poder correr después de descomprimir con doble clic.
export function armaZip(archivos, fecha = new Date()) {
  const { t, d } = horaDos(fecha);
  const locales = [];
  const centrales = [];
  let desplazamiento = 0;
  for (const { ruta, datos, modo = 0o644 } of archivos) {
    if (ruta.startsWith('/') || ruta.includes('..') || ruta.includes('\\')) throw new Error(`Ruta inválida para el zip: ${ruta}`);
    const nombre = Buffer.from(ruta, 'utf8');
    const crc = crc32(datos) >>> 0;
    const comprimido = deflateRawSync(datos, { level: 9 });
    const usaDeflate = comprimido.length < datos.length;
    const cuerpo = usaDeflate ? comprimido : datos;
    const metodo = usaDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);            // bit 11: el nombre va en UTF-8
    local.writeUInt16LE(metodo, 8);
    local.writeUInt16LE(t, 10);
    local.writeUInt16LE(d, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(cuerpo.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, cuerpo);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);          // hecho en "Unix", versión 3.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt16LE(t, 12);
    central.writeUInt16LE(d, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(cuerpo.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(((0o100000 | modo) << 16) >>> 0, 38);   // archivo normal con sus permisos (rw-r--r-- o rwxr-xr-x)
    central.writeUInt32LE(desplazamiento, 42);
    centrales.push(central, nombre);

    desplazamiento += local.length + nombre.length + cuerpo.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, directorio, fin]);
}
