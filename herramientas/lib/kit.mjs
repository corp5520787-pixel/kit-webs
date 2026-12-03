// kit.mjs — la puerta única a las herramientas del kit. La llaman ./kit.cmd (Mac, Linux y Windows) y ./kit (Mac y
// Linux), ya con el Node propio del kit. Así el alumno nunca instala Node ni escribe "node herramientas/…".
//
//   ./kit.cmd listo                       ¿el kit está preparado? (motor, navegador, versión)
//   ./kit.cmd <herramienta> [argumentos]  corre una herramienta: construir, revisar, ancho, capturar, velocidad, publicar,
//                                          easypanel, poner-llave, vista, nuevo, rompe
//   ./kit.cmd candado                     (lo usan Claude Code y Codex como hook; no es para el dueño)
import { spawnSync } from 'node:child_process';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { buscarNavegador } from './navegador.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HERRAMIENTAS = {
  construir: 'construir.mjs', revisar: 'revisar.mjs', ancho: 'ancho.mjs', capturar: 'capturar.mjs',
  velocidad: 'velocidad.mjs', publicar: 'publicar.mjs', easypanel: 'easypanel.mjs', 'poner-llave': 'poner_llave.mjs',
  vista: 'vista.mjs', nuevo: 'nuevo.mjs', rompe: 'rompe.mjs', candado: 'candados/candado_hostinger.mjs',
};
const [nombre, ...resto] = process.argv.slice(2);

if (!nombre || nombre === 'listo') {
  const version = readFileSync(join(KIT, 'VERSION'), 'utf8').trim();
  const navegador = buscarNavegador();
  console.log(`Kit Sitios Web ${version}`);
  console.log(`  ✅ motor: Node ${process.version} (el propio del kit; no hay que instalar nada)`);
  if (navegador) console.log(`  ✅ navegador: ${navegador}`);
  else console.log('  ❌ falta Google Chrome: instálalo de https://www.google.com/chrome/ y vuelve a escribir "Empecemos".');
  console.log(navegador ? '\n✅ El kit está listo.' : '\n⚠️ Falta solo el navegador.');
  process.exit(navegador ? 0 : 1);
}

const archivo = HERRAMIENTAS[nombre === 'poner_llave' ? 'poner-llave' : nombre];
if (!archivo) {
  console.error(`No conozco la herramienta "${nombre}". Las que hay: listo, ${Object.keys(HERRAMIENTAS).filter(h => h !== 'candado').join(', ')}.`);
  process.exit(nombre === 'candado' ? 2 : 2);
}

// Las herramientas que necesitan npx (Lighthouse) lo encuentran junto al Node del kit, aunque el alumno no tenga Node.
const env = { ...process.env, PATH: dirname(process.execPath) + delimiter + (process.env.PATH || '') };
const r = spawnSync(process.execPath, [join(KIT, 'herramientas', archivo), ...resto], { stdio: 'inherit', env });

if (nombre === 'candado') {
  // El candado falla CERRADO: si no pudo revisar (se cayó, o salió con un código raro), la acción NO pasa.
  if (r.status === 0) process.exit(0);
  if (r.status !== 2) process.stderr.write('Candado del kit: no pude revisar esta acción, así que NO se hizo.\n');
  process.exit(2);
}
process.exit(r.status ?? 1);
