#!/usr/bin/env node
// nuevo.mjs — crea un sitio nuevo en sitios/<nombre>/ a partir de la plantilla.
//
//   ./kit.cmd nuevo <nombre>        por ejemplo: ./kit.cmd nuevo panaderia-lupita
//
// El nombre va en minúsculas, sin acentos ni espacios (con guiones). Si ya existe un sitio con ese nombre, NO lo pisa.
import { cpSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, SITIOS } from './lib/util.mjs';

const nombre = process.argv[2];
if (!nombre || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(nombre)) {
  console.error('❌ Dame un nombre en minúsculas, sin acentos ni espacios. Ejemplo: ./kit.cmd nuevo panaderia-lupita');
  process.exit(2);
}
const destino = join(SITIOS, nombre);
if (existsSync(destino)) { console.error(`❌ Ya existe sitios/${nombre}/. No lo toco. Escoge otro nombre o trabaja sobre ese.`); process.exit(1); }
cpSync(join(KIT, 'plantilla'), destino, { recursive: true });
const hoy = new Date().toISOString().slice(0, 10);
writeFileSync(join(destino, 'progreso.md'), `# Bitácora · ${nombre}\n\n` +
  `## Estado\n- ${hoy}: sitio creado desde la plantilla. Falta el descubrimiento con el dueño (skill nuevo-sitio).\n\n` +
  `## Decisiones del dueño (con su frase y fecha)\n- (ninguna todavía)\n\n` +
  `## Publicaciones\n- (ninguna todavía)\n\n## Pendientes\n- Llenar negocio.json (todo lo que dice PENDIENTE).\n`);
console.log(`✅ Sitio creado en sitios/${nombre}/ (copia de la plantilla).`);
console.log('   Lo que sigue: llenar negocio.json con el dueño y escribir las páginas (skill nuevo-sitio).');
